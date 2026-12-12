import { getBase58Decoder } from '@solana/kit'
import type { SeekerRequest } from '@solana-mobile/seeker-connect-react-native'

import { ApiError, type Api, type IntentView, type QuoteLock } from '@/lib/api'

import { firstSignature, inspectJupiterTransaction, toBase64 } from './tx'

/** The slice of SeekerConnect the payment flow needs (injectable for tests). */
export type WalletPort = { transact: (requests: SeekerRequest[]) => Promise<Uint8Array[][]> }

export type PayOutcome = {
  status: IntentView['status']
  signature: string
  reclaimSignatures: string[]
  intent: IntentView | null
  /** Backend could not see the tx yet; the merchant screen will still flip when it lands. */
  confirming: boolean
  /**
   * The payment was sent but TapSettle couldn't confirm it settled the request. Shown to the payer
   * as-is; the app never offers to pay again once a payment was sent.
   */
  problem: string | null
}

const UNCONFIRMED =
  'Your payment was sent, but TapSettle couldn’t confirm it yet. The merchant’s screen updates when it lands. Don’t pay again.'

/** The backend refused the claim on the merits (not a connection problem): the money still moved. */
const refusedAfterSending = (e: unknown) => e instanceof ApiError && e.status >= 400 && e.status < 500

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
  if (sigs.length !== p.reclaimTxs.length + 1)
    throw new Error('Your wallet didn’t sign every step. Check your wallet’s activity before trying again.')
  const signature = asSig(sigs[sigs.length - 1]!)
  const reclaimSignatures = sigs.slice(0, -1).map(asSig)
  // From here the money has moved: report what happened, never throw (a throw invites a retry).
  try {
    const intent = await p.api.claim(p.intentId, signature)
    return {
      status: intent.status,
      signature,
      reclaimSignatures,
      intent,
      confirming: intent.status !== 'paid',
      problem: null,
    }
  } catch (e) {
    return {
      status: 'pending',
      signature,
      reclaimSignatures,
      intent: null,
      confirming: true,
      problem: refusedAfterSending(e)
        ? `Your payment was sent, but it didn’t settle this request: ${(e as Error).message}. Show the merchant the receipt.`
        : UNCONFIRMED,
    }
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
  let res: Awaited<ReturnType<Api['executeQuote']>>
  try {
    res = await p.api.executeQuote({
      intentId: p.intentId,
      requestId: p.quote.requestId,
      signedTransaction: toBase64(signed),
    })
  } catch (e) {
    // Refused (4xx): the swap never ran. Anything else (offline, timeout, 5xx): it may have.
    if (refusedAfterSending(e)) throw e
    return {
      status: 'pending',
      signature: firstSignature(signed),
      reclaimSignatures,
      intent: null,
      confirming: true,
      problem: UNCONFIRMED,
    }
  }
  const signature = res.signature ?? firstSignature(signed)
  const settledElsewhere = !res.verified && res.reason !== null && res.reason !== 'not_found'
  return {
    status: res.status,
    signature,
    reclaimSignatures,
    intent: res,
    confirming: res.status !== 'paid',
    problem: settledElsewhere
      ? 'Your swap ran, but TapSettle couldn’t match it to this request. Show the merchant the receipt.'
      : null,
  }
}
