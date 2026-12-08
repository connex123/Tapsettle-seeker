/**
 * Exact, integer-only money math. Floats are only used for upstream prices, which are
 * converted once to a fixed-point bigint with PRICE_SCALE precision.
 */
export const PRICE_SCALE_DIGITS = 12
const PRICE_SCALE = 10n ** BigInt(PRICE_SCALE_DIGITS)

/** "12.5" -> 12_500_000_000_000n at 12 decimals. Throws on malformed input. */
export function decimalToScaled(value: string, digits: number): bigint {
  if (!/^\d+(\.\d+)?$/.test(value)) throw new Error(`Not a plain decimal: ${value}`)
  const [int, frac = ''] = value.split('.')
  if (frac.length > digits) throw new Error(`Too many decimals in ${value}`)
  return BigInt(int!) * 10n ** BigInt(digits) + BigInt(frac.padEnd(digits, '0') || '0')
}

/** Converts a positive float price to fixed point. Uses toFixed on the float's own digits. */
export function priceToScaled(price: number): bigint {
  if (!Number.isFinite(price) || price <= 0) throw new Error(`Invalid price: ${price}`)
  const s = price.toFixed(PRICE_SCALE_DIGITS)
  const scaled = decimalToScaled(s, PRICE_SCALE_DIGITS)
  if (scaled === 0n) throw new Error(`Price too small to represent: ${price}`)
  return scaled
}

const ceilDiv = (a: bigint, b: bigint) => (a + b - 1n) / b

/**
 * Atomic token amount the merchant must receive for a fiat bill.
 * `tokenPriceInFiat` = price of 1 whole token in the bill's fiat.
 * Rounds UP so the merchant is never under-paid by rounding.
 */
export function fiatToTokenAtomic(fiatAmount: string, tokenPriceInFiat: number, tokenDecimals: number): bigint {
  const fiat = decimalToScaled(fiatAmount, PRICE_SCALE_DIGITS)
  if (fiat <= 0n) throw new Error('Amount must be positive')
  const price = priceToScaled(tokenPriceInFiat)
  return ceilDiv(fiat * 10n ** BigInt(tokenDecimals), price)
}

/** 15000000n, 6 -> "15" ; 1500001n, 6 -> "1.500001". Never uses exponent notation. */
export function atomicToDecimal(atomic: bigint, decimals: number): string {
  const neg = atomic < 0n
  const abs = neg ? -atomic : atomic
  const base = 10n ** BigInt(decimals)
  const int = abs / base
  const frac = (abs % base).toString().padStart(decimals, '0').replace(/0+$/, '')
  return `${neg ? '-' : ''}${int}${frac ? `.${frac}` : ''}`
}

/** Price of 1 token in fiat, from its USD price and the fiat-per-USD rate. */
export function tokenPriceInFiat(tokenUsd: number, fiatPerUsd: number): number {
  if (!(tokenUsd > 0) || !(fiatPerUsd > 0)) throw new Error('Invalid price inputs')
  return tokenUsd * fiatPerUsd
}

// ---------- Exact-output emulation for Jupiter (ExactIn only) ----------

export type ExactOutPlan = {
  /** Input amount (atomic) to request next. */
  amountIn: bigint
}

/**
 * First guess of input needed to receive `targetOut`, from spot prices plus slippage and a
 * safety margin (bps). Rounds up.
 */
export function initialAmountIn(params: {
  targetOut: bigint
  outDecimals: number
  inDecimals: number
  inPriceUsd: number
  outPriceUsd: number
  slippageBps: number
  marginBps?: number
}): bigint {
  const { targetOut, outDecimals, inDecimals, inPriceUsd, outPriceUsd, slippageBps } = params
  const margin = BigInt(params.marginBps ?? 20)
  const outP = priceToScaled(outPriceUsd)
  const inP = priceToScaled(inPriceUsd)
  // valueUsdScaled = targetOut * outP / 10^outDecimals ; amountIn = value * 10^inDecimals / inP
  const numerator = targetOut * outP * 10n ** BigInt(inDecimals) * (10_000n + BigInt(slippageBps) + margin)
  const denominator = inP * 10n ** BigInt(outDecimals) * 10_000n
  return ceilDiv(numerator, denominator)
}

/**
 * Given a quote for `amountIn` whose guaranteed minimum output is `minOut`, the next input to
 * try so that minOut >= targetOut. Scales proportionally plus `bumpBps` (default 10 bps).
 * Returns null when the current quote already satisfies the target.
 */
export function nextAmountIn(amountIn: bigint, minOut: bigint, targetOut: bigint, bumpBps = 10): bigint | null {
  if (minOut >= targetOut) return null
  if (minOut <= 0n) throw new Error('Quote returned zero output')
  return ceilDiv(amountIn * targetOut * (10_000n + BigInt(bumpBps)), minOut * 10_000n)
}

/**
 * Input that should land the guaranteed output on `targetOut` plus `bumpBps`, scaling
 * proportionally from an observed quote. Works in both directions (up when short, down when
 * overshooting).
 */
export function proportionalAmountIn(amountIn: bigint, minOut: bigint, targetOut: bigint, bumpBps = 10): bigint {
  if (minOut <= 0n) throw new Error('Quote returned zero output')
  return ceilDiv(amountIn * targetOut * (10_000n + BigInt(bumpBps)), minOut * 10_000n)
}

/** Overshoot of the guaranteed output over the target, in bps (for the "price buffer" label). */
export function overshootBps(minOut: bigint, targetOut: bigint): number {
  if (targetOut <= 0n) return 0
  return Number(((minOut - targetOut) * 10_000n) / targetOut)
}
