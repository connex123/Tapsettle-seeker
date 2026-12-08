import type { IntentView } from '@/lib/api'

import type { PaymentRequest } from './uri'

export type GuardIssue =
  /** The QR pays a different wallet than the merchant's payment request: sticker swap. */
  | 'recipient_mismatch'
  | 'token_mismatch'
  | 'amount_mismatch'
  | 'reference_mismatch'
  | 'request_not_open'
  | 'request_expired'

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
}
