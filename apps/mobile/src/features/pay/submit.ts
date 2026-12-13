import { getBase58Decoder, getTransactionDecoder } from '@solana/kit'

import { toBase64 } from './tx'

/**
 * Sending transactions the wallet signed but did not submit.
 *
 * Phantom and other wallets on ordinary Android phones can stall indefinitely when asked to sign
 * *and send* (notably on devnet, where they submit through their own RPC). So on that path the
 * wallet only signs, and TapSettle submits to the network itself, in order, waiting for each to
 * confirm when asked to.
 */

export type ChainPort = {
  /** Submit a base64 wire transaction; resolves with its signature or rejects. */
  send: (wireBase64: string) => Promise<string>
  /** 'confirmed' / 'failed' once known, null while still unknown. */
  status: (signature: string) => Promise<'confirmed' | 'failed' | null>
  sleep: (ms: number) => Promise<void>
}

/** The fee payer's signature (the transaction id) as raw 64 bytes. */
export function signatureBytes(wire: Uint8Array): Uint8Array {
  const tx = getTransactionDecoder().decode(wire)
  const sig = Object.values(tx.signatures)[0]
  if (!sig) throw new Error('Your wallet returned an unsigned transaction. Nothing was sent.')
  return new Uint8Array(sig)
}

/** An error from the network before the transaction landed: nothing was sent. */
export class NotSentError extends Error {}

/** The RPC answered with a refusal (preflight, expired blockhash…), so the transaction never landed. */
const isRefusal = (e: unknown) => {
  const ctx = (e as { context?: { __code?: number } })?.context
  const m = e instanceof Error ? e.message : ''
  return ctx?.__code !== undefined || /simulat|blockhash|insufficient|preflight|custom program error/i.test(m)
}

function refusalMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : ''
  if (/blockhash/i.test(m)) return 'The payment took too long to approve and expired. Nothing was sent. Try again.'
  if (/insufficient/i.test(m)) return 'Not enough balance to cover this payment and its fee. Nothing was sent.'
  return 'The network refused the transaction, so nothing was sent. Check your balance and try again.'
}

async function waitConfirmed(chain: ChainPort, signature: string, timeoutMs: number) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const s = await chain.status(signature).catch(() => null)
    if (s === 'confirmed') return
    if (s === 'failed') throw new NotSentError('A clean-up step failed on-chain, so the payment was not sent.')
    await chain.sleep(1_000)
  }
  throw new NotSentError('The network is slow to confirm. Nothing more was sent; try again in a minute.')
}

/**
 * Submit signed transactions in order. Returns each signature (64 raw bytes) once it was handed to
 * the network. A refusal before anything landed throws NotSentError; a connection error on the
 * *last* transaction still returns its signature, because it may have landed and the backend checks.
 */
export async function submitSigned(
  chain: ChainPort,
  signed: Uint8Array[],
  opts: { waitBetween: boolean; confirmTimeoutMs?: number },
): Promise<Uint8Array[]> {
  const out: Uint8Array[] = []
  for (let k = 0; k < signed.length; k++) {
    const wire = signed[k]!
    const sig = signatureBytes(wire)
    const last = k === signed.length - 1
    try {
      await chain.send(toBase64(wire))
    } catch (e) {
      if (isRefusal(e)) throw new NotSentError(refusalMessage(e))
      // Connection trouble: an earlier step can't be confirmed, so stop; the last may have landed.
      if (!last) throw new NotSentError('Lost connection while sending. Nothing was paid; try again.')
    }
    out.push(sig)
    if (!last && opts.waitBetween) {
      await waitConfirmed(chain, getBase58Decoder().decode(sig), opts.confirmTimeoutMs ?? 60_000)
    }
  }
  return out
}
