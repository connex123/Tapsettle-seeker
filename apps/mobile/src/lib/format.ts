import type { FiatCode } from './constants'

export function formatFiat(amount: number | string, fiat: FiatCode, opts: { compact?: boolean } = {}): string {
  const n = typeof amount === 'string' ? Number(amount) : amount
  try {
    return new Intl.NumberFormat('en', {
      style: 'currency',
      currency: fiat,
      currencyDisplay: 'narrowSymbol',
      maximumFractionDigits: opts.compact || Math.abs(n) >= 1000 ? (n % 1 === 0 ? 0 : 2) : 2,
      minimumFractionDigits: n % 1 === 0 && opts.compact ? 0 : Math.abs(n) >= 1000 && n % 1 === 0 ? 0 : 2,
    }).format(n)
  } catch {
    return `${n.toFixed(2)} ${fiat}`
  }
}

export const formatUsd = (n: number) => formatFiat(n, 'USD')

export function formatToken(amount: number | string, symbol: string, maxDecimals = 6): string {
  const n = typeof amount === 'string' ? Number(amount) : amount
  const digits = n >= 1000 ? 2 : n >= 1 ? 4 : maxDecimals
  return `${new Intl.NumberFormat('en', { maximumFractionDigits: digits }).format(n)} ${symbol}`
}

export const LAMPORTS_PER_SOL = 1_000_000_000

export const lamportsToSol = (l: bigint | number) => Number(l) / LAMPORTS_PER_SOL

export function formatSol(l: bigint | number): string {
  const sol = lamportsToSol(l)
  return `${new Intl.NumberFormat('en', { maximumFractionDigits: sol < 0.01 ? 6 : 4 }).format(sol)} SOL`
}

export const shortAddress = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`

export function explorerTx(signature: string, cluster: 'mainnet' | 'devnet') {
  return `https://solscan.io/tx/${signature}${cluster === 'devnet' ? '?cluster=devnet' : ''}`
}

export function dayLabel(ts: number, now = Date.now()): string {
  const d = new Date(ts)
  const today = new Date(now)
  const y = new Date(now - 86_400_000)
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString()
  if (same(d, today)) return 'Today'
  if (same(d, y)) return 'Yesterday'
  return d.toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' })
}

export function timeLabel(ts: number): string {
  return new Date(ts).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })
}

/** Appends a keypad key to a decimal amount string (max 2 decimals, 9 integer digits). */
export function keypadInput(current: string, key: string): string {
  if (key === 'back') return current.length <= 1 ? '0' : current.slice(0, -1)
  if (key === '.') return current.includes('.') ? current : `${current}.`
  if (!/^\d$/.test(key)) return current
  const [whole = '0', frac] = current.split('.')
  if (frac !== undefined) return frac.length >= 2 ? current : `${current}${key}`
  if (whole === '0') return key
  return whole.length >= 9 ? current : `${current}${key}`
}

export const FIAT_FLAGS: Record<FiatCode, string> = {
  USD: '🇺🇸',
  EUR: '🇪🇺',
  GBP: '🇬🇧',
  NGN: '🇳🇬',
  PHP: '🇵🇭',
  BRL: '🇧🇷',
  CAD: '🇨🇦',
  AUD: '🇦🇺',
}

/** A token's unit price: cents for big prices, more precision for micro-caps. */
export function formatPrice(amount: number, fiat: FiatCode = 'USD'): string {
  const a = Math.abs(amount)
  const digits = a >= 1 ? 2 : a >= 0.01 ? 4 : a >= 0.0001 ? 6 : 8
  const opts = { minimumFractionDigits: Math.min(2, digits), maximumFractionDigits: digits }
  if (fiat === 'USD') return `$${new Intl.NumberFormat('en', opts).format(amount)}`
  try {
    return new Intl.NumberFormat('en', {
      ...opts,
      style: 'currency',
      currency: fiat,
      currencyDisplay: 'narrowSymbol',
    }).format(amount)
  } catch {
    return `${new Intl.NumberFormat('en', opts).format(amount)} ${fiat}`
  }
}

/** $1.2K / $3.4M / $5.6B. */
export function formatCompactUsd(usd: number): string {
  const a = Math.abs(usd)
  const [div, suf] =
    a >= 1e12 ? [1e12, 'T'] : a >= 1e9 ? [1e9, 'B'] : a >= 1e6 ? [1e6, 'M'] : a >= 1e3 ? [1e3, 'K'] : [1, '']
  const v = usd / div
  const digits = Math.abs(v) >= 100 || div === 1 ? 0 : Math.abs(v) >= 10 ? 1 : 2
  return `$${v.toFixed(digits)}${suf}`
}

/** +3.21% / −4.50%. */
export function formatPct(p: number, digits = 2): string {
  return `${p >= 0 ? '+' : '−'}${Math.abs(p).toFixed(digits)}%`
}
