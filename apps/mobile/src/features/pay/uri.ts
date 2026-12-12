import { isAddress } from '@solana/kit'

import { SETTLEMENT_DECIMALS, SKR_MINT, SUPPORTED_FIATS, USDC_MINT, type FiatCode } from '@/lib/constants'

export const DEVNET_USDC_MINT = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU'

const SETTLEMENT_BY_MINT: Record<string, { asset: 'USDC' | 'SKR'; decimals: number; cluster: 'mainnet' | 'devnet' }> = {
  [USDC_MINT]: { asset: 'USDC', decimals: SETTLEMENT_DECIMALS.USDC, cluster: 'mainnet' },
  [SKR_MINT]: { asset: 'SKR', decimals: SETTLEMENT_DECIMALS.SKR, cluster: 'mainnet' },
  [DEVNET_USDC_MINT]: { asset: 'USDC', decimals: 6, cluster: 'devnet' },
}

export type PaymentRequest = {
  recipient: string
  /** Decimal UI amount exactly as written, e.g. "10.971088". */
  amount: string
  amountAtomic: bigint
  mint: string
  asset: 'USDC' | 'SKR'
  decimals: number
  cluster: 'mainnet' | 'devnet'
  references: string[]
  label: string | null
  message: string | null
  memo: string | null
  /** Present when the QR was made by TapSettle (memo tapsettle:<FIAT>:<amount>:<intentId>). */
  tapsettle: { fiat: FiatCode; fiatAmount: string; intentId: string } | null
}

export class UriError extends Error {
  constructor(
    readonly code:
      | 'not_solana_pay'
      | 'transaction_request'
      | 'bad_recipient'
      | 'missing_amount'
      | 'bad_amount'
      | 'unsupported_token'
      | 'bad_reference',
    message: string,
  ) {
    super(message)
  }
}

const AMOUNT_RE = /^(0|[1-9]\d{0,15})(\.\d+)?$/

function toAtomic(amount: string, decimals: number): bigint {
  const [whole, frac = ''] = amount.split('.')
  if (frac.length > decimals) throw new UriError('bad_amount', `More than ${decimals} decimal places`)
  return BigInt(whole!) * 10n ** BigInt(decimals) + BigInt(frac.padEnd(decimals, '0') || '0')
}

/**
 * Strict Solana Pay transfer-request parser. Only USDC/SKR settlement requests with an explicit
 * amount are accepted. Interactive "transaction request" URIs (solana:https://...) are refused:
 * they let a remote server hand the wallet an arbitrary transaction.
 */
export function parsePaymentUri(raw: string): PaymentRequest {
  const text = raw.trim()
  if (!/^solana:/i.test(text)) throw new UriError('not_solana_pay', 'Not a Solana Pay code')
  const body = text.slice('solana:'.length)
  if (/^https?(:|%3A)/i.test(body))
    throw new UriError(
      'transaction_request',
      'This code asks your wallet to run a transaction from a website. TapSettle only pays plain payment requests.',
    )
  const [recipientPart = '', query = ''] = body.split('?', 2)
  const recipient = decodeURIComponent(recipientPart)
  if (!isAddress(recipient)) throw new UriError('bad_recipient', 'Invalid recipient address')

  const params = new URLSearchParams(query.replace(/\+/g, '%2B'))
  const amount = params.get('amount')
  if (!amount) throw new UriError('missing_amount', 'Code has no amount')
  if (!AMOUNT_RE.test(amount)) throw new UriError('bad_amount', 'Invalid amount')

  const mint = params.get('spl-token')
  const settlement = mint ? SETTLEMENT_BY_MINT[mint] : undefined
  if (!mint || !settlement) throw new UriError('unsupported_token', 'TapSettle accepts USDC or SKR requests')

  const amountAtomic = toAtomic(amount, settlement.decimals)
  if (amountAtomic <= 0n) throw new UriError('bad_amount', 'Amount must be above zero')

  const references = params.getAll('reference')
  if (references.some((r) => !isAddress(r))) throw new UriError('bad_reference', 'Invalid reference key')

  const memo = params.get('memo')
  return {
    recipient,
    amount,
    amountAtomic,
    mint,
    asset: settlement.asset,
    decimals: settlement.decimals,
    cluster: settlement.cluster,
    references,
    label: params.get('label'),
    message: params.get('message'),
    memo,
    tapsettle: parseTapsettleMemo(memo),
  }
}

function parseTapsettleMemo(memo: string | null): PaymentRequest['tapsettle'] {
  const m = memo?.match(/^tapsettle:([A-Z]{3}):(\d+(?:\.\d+)?):([1-9A-HJ-NP-Za-km-z]{8,32})$/)
  if (!m || !(SUPPORTED_FIATS as readonly string[]).includes(m[1]!)) return null
  return { fiat: m[1] as FiatCode, fiatAmount: m[2]!, intentId: m[3]! }
}
