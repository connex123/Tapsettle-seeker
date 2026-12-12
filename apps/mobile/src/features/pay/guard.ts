import type { IntentView } from '@/lib/api'

import type { PaymentRequest } from './uri'

export type GuardIssue =
  /** The QR pays a different wallet than the merchant's payment request: sticker swap. */
  | 'recipient_mismatch'
  | 'token_mismatch'
  | 'amount_mismatch'
  | 'reference_mismatch'
  | 'request_not_open'
  /** A payment for this request was sent and is confirming: paying again would pay twice. */
  | 'request_confirming'
  | 'request_expired'
  /** This phone is in Demo mode but the request is real: a demo can't pay it. */
  | 'real_request_in_demo'
  /** Demo mode can't pay a non-TapSettle Solana Pay code. */
  | 'external_in_demo'
  /** The request is on another network than this phone: the wallet would sign for the wrong one. */
  | 'network_mismatch'

export type GuardResult = {
  /** Block payment entirely. */
  blocked: boolean
  issues: GuardIssue[]
  /** No TapSettle request behind this QR (any Solana Pay code): show the payee prominently. */
  external: boolean
}

/**
 * A3 QR-swap / fake-sticker protection. A TapSettle QR names its payment request; the backend's
 * copy of that request (created by the merchant's phone) must agree with what the QR says.
 * A tampered sticker that keeps the request id but swaps the address is blocked.
 */
export function checkAgainstIntent(req: PaymentRequest, intent: IntentView | null, now = Date.now()): GuardResult {
  if (!req.tapsettle) return { blocked: false, issues: [], external: true }
  const issues: GuardIssue[] = []
  if (!intent) return { blocked: true, issues: ['request_not_open'], external: false }
  if (intent.merchant.address !== req.recipient) issues.push('recipient_mismatch')
  if (intent.settlementMint !== req.mint) issues.push('token_mismatch')
  // A re-priced request may differ slightly from an older QR; the backend amount is authoritative,
  // but a QR asking for MORE than the request is a red flag.
  if (req.amountAtomic > (BigInt(intent.tokenAmountAtomic) * 102n) / 100n) issues.push('amount_mismatch')
  if (!req.references.includes(intent.reference)) issues.push('reference_mismatch')
  if (intent.status === 'expired' || now > intent.expiresAt) issues.push('request_expired')
  else if (intent.status === 'pending') issues.push('request_confirming')
  else if (intent.status !== 'open') issues.push('request_not_open')
  return { blocked: issues.length > 0, issues, external: false }
}

export const GUARD_MESSAGES: Record<GuardIssue, string> = {
  recipient_mismatch:
    'This code sends money to a different wallet than the merchant’s request. It may be a fake sticker — do not pay.',
  token_mismatch: 'This code asks for a different token than the merchant’s request.',
  amount_mismatch: 'This code asks for more than the merchant’s request.',
  reference_mismatch: 'This code doesn’t match the merchant’s request.',
  request_not_open: 'This payment request is already paid or no longer valid. Ask the merchant for a new code.',
  request_expired: 'This payment request expired. Ask the merchant for a new code.',
  request_confirming:
    'A payment for this request was just sent and is confirming. Don’t pay again: the merchant’s screen updates when it lands.',
  real_request_in_demo:
    'This is a real payment request, and this phone is in Demo mode. Turn Demo mode off in Profile and connect your wallet to pay it.',
  external_in_demo:
    'Demo mode only pays TapSettle demo requests. Turn Demo mode off in Profile to pay this code with your wallet.',
  network_mismatch:
    'This request is on a different Solana network than TapSettle is set to. Switch networks to pay it.',
}

/** Issues that mean "wrong mode on this phone", not "suspicious code". */
export const MODE_ISSUES: GuardIssue[] = ['real_request_in_demo', 'external_in_demo', 'network_mismatch']

/**
 * The payment request, not the phone, decides demo vs real. A demo request is always paid as a
 * demo (whatever this phone's setting); a phone in Demo mode must never "pay" a real request,
 * which would show the payer a success while the merchant receives nothing.
 */
export function paymentMode(
  phoneDemo: boolean,
  intent: IntentView | null,
  external: boolean,
): { demo: boolean; issue: GuardIssue | null } {
  if (intent) return { demo: intent.demo === true, issue: phoneDemo && !intent.demo ? 'real_request_in_demo' : null }
  if (external && phoneDemo) return { demo: true, issue: 'external_in_demo' }
  return { demo: phoneDemo, issue: null }
}

/** Fold a mode issue into the QR guard's result. */
export function withModeIssue(guard: GuardResult, ...issues: (GuardIssue | null)[]): GuardResult {
  const add = issues.filter((i): i is GuardIssue => i !== null)
  return add.length ? { ...guard, blocked: true, issues: [...guard.issues, ...add] } : guard
}

/**
 * A real payment is signed for the network this phone is set to. A request on the other network
 * would be signed with the wrong blockhash and fail in the wallet, so it is blocked up front.
 * Demo requests never send anything, so they are exempt.
 */
export function networkIssue(demo: boolean, requestCluster: string, phoneCluster: string): GuardIssue | null {
  return !demo && requestCluster !== phoneCluster ? 'network_mismatch' : null
}
