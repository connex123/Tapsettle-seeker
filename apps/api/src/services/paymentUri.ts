import type { FiatCode } from '../constants.js'

/** Display string for a fiat amount, e.g. ₦15,000 or €14.50. */
export function formatFiat(fiat: FiatCode, amount: string): string {
  const n = Number(amount)
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency: fiat, currencyDisplay: 'narrowSymbol', maximumFractionDigits: 2, minimumFractionDigits: n % 1 === 0 ? 0 : 2 }).format(n)
  } catch {
    return `${amount} ${fiat}`
  }
}

/**
 * Solana Pay transfer-request URI (interoperable with any Solana Pay wallet):
 * solana:<merchant>?amount=<ui>&spl-token=<mint>&reference=<ref>&label=<label>&message=<msg>&memo=tapsettle:<FIAT>:<amount>:<intentId>
 */
export function encodePaymentUri(p: {
  merchant: string
  amount: string
  splToken: string
  reference: string
  label: string
  message: string
  fiat: FiatCode
  fiatAmount: string
  intentId: string
}): string {
  const q = new URLSearchParams()
  q.set('amount', p.amount)
  q.set('spl-token', p.splToken)
  q.set('reference', p.reference)
  q.set('label', p.label)
  q.set('message', p.message)
  q.set('memo', `tapsettle:${p.fiat}:${p.fiatAmount}:${p.intentId}`)
  // URLSearchParams encodes spaces as '+'; Solana Pay expects percent-encoding.
  return `solana:${p.merchant}?${q.toString().replace(/\+/g, '%20')}`
}
