import { getBase58Decoder } from '@solana/kit'
import type { SeekerRequest } from '@solana-mobile/seeker-connect-react-native'

import type { Api, IntentView, QuoteLock } from '@/lib/api'

import { firstSignature, inspectJupiterTransaction, toBase64 } from './tx'

/** The slice of SeekerConnect the payment flow needs (injectable for tests). */
export type WalletPort = { transact: (requests: SeekerRequest[]) => Promise<Uint8Array[][]> }

export type PayOutcome = {
  status: IntentView['status']
  signature: string
  reclaimSignatures: string[]
  intent: IntentView
  /** Backend could not see the tx yet; the merchant screen will still flip when it lands. */
  confirming: boolean
}

/** signAndSend returns raw 64-byte signatures. */
const asSig = (bytes: Uint8Array) => getBase58Decoder().decode(bytes)

/**
 * Path A (+C): one wallet launch signs and sends the reclaim transactions (if any) and then the
 * direct transfer, each waiting for the previous to confirm. Then the backend verifies on-chain.
 */
export async function payDirect(p: {
  api: Api
  wallet: WalletPort
  intentId: string
  reclaimTxs: Uint8Array[]
  paymentTx: Uint8Array
}): Promise<PayOutcome> {
  const [sigs = []] = await p.wallet.transact([
    {
      method: 'signAndSendTransactions',
      payloads: [...p.reclaimTxs, p.paymentTx],
      options: { commitment: 'confirmed', waitForCommitmentToSendNextTransaction: true },
    },
  ])
  if (sigs.length !== p.reclaimTxs.length + 1) throw new Error('Your wallet didn’t sign every step. Check your wallet’s activity before trying again.')
  const signature = asSig(sigs[sigs.length - 1]!)
  const intent = await p.api.claim(p.intentId, signature)
  return {
    status: intent.status,
    signature,
    reclaimSignatures: sigs.slice(0, -1).map(asSig),
    intent,
    confirming: intent.status !== 'paid',
  }
}

/**
 * Path B (+C): in one wallet launch, send the reclaim transactions (when the swap is not gasless
 * they must land first, since they fund the fee) and sign the Jupiter swap; then the backend
 * submits it via Jupiter /execute and verifies the merchant was paid.
 */
export async function paySwap(p: {
  api: Api
  wallet: WalletPort
  intentId: string
  taker: string
  quote: QuoteLock
  reclaimTxs: Uint8Array[]
  waitForReclaim?: (signatures: string[]) => Promise<void>
}): Promise<PayOutcome> {
  const { bytes } = inspectJupiterTransaction(p.quote.transaction, p.taker)
  const requests: SeekerRequest[] = []
  if (p.reclaimTxs.length) {
    requests.push({
      method: 'signAndSendTransactions',
      payloads: p.reclaimTxs,
      options: { commitment: 'confirmed', waitForCommitmentToSendNextTransaction: true },
    })
  }
  requests.push({ method: 'signTransactions', payloads: [bytes] })
  const results = await p.wallet.transact(requests)
  const reclaimSignatures = p.reclaimTxs.length ? (results[0] ?? []).map(asSig) : []
  const signed = results[results.length - 1]?.[0]
  if (!signed) throw new Error('Your wallet didn’t sign the swap. Nothing was sent.')
  if (reclaimSignatures.length && p.waitForReclaim) await p.waitForReclaim(reclaimSignatures)
  const res = await p.api.executeQuote({
    intentId: p.intentId,
    requestId: p.quote.requestId,
    signedTransaction: toBase64(signed),
  })
  return {
    status: res.status,
    signature: res.signature ?? firstSignature(signed),
    reclaimSignatures,
    intent: res,
    confirming: res.status !== 'paid',
  }
}
