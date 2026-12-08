import { describe, expect, it } from 'vitest'

import {
  atomicToDecimal,
  decimalToScaled,
  fiatToTokenAtomic,
  initialAmountIn,
  nextAmountIn,
  overshootBps,
  priceToScaled,
} from '../src/services/quoteMath.js'

describe('fiat -> token amounts', () => {
  it('₦15,000 at 1367.23 NGN/USDC -> 10.971088 USDC, rounded up', () => {
    const atomic = fiatToTokenAtomic('15000', 1367.23, 6)
    // 15000 / 1367.23 = 10.97108752... -> ceil at 6dp
    expect(atomic).toBe(10_971_088n)
    expect(atomicToDecimal(atomic, 6)).toBe('10.971088')
  })

  it('$12.00 at exactly $1 -> exactly 12 USDC (no rounding drift)', () => {
    expect(fiatToTokenAtomic('12.00', 1, 6)).toBe(12_000_000n)
  })

  it('handles tiny-priced tokens like SKR without float error', () => {
    // $1 at $0.00878845/SKR = 113.78570737... (checked with exact decimal arithmetic) -> ceil
    const atomic = fiatToTokenAtomic('1', 0.00878845, 6)
    expect(atomicToDecimal(atomic, 6)).toBe('113.785708')
  })

  it('never undercharges: amount * price >= fiat', () => {
    for (const [fiat, price] of [['0.01', 3.333], ['999.99', 0.7], ['15000', 1367.23], ['14.50', 0.9213]] as const) {
      const atomic = fiatToTokenAtomic(fiat, price, 6)
      expect((Number(atomic) / 1e6) * price).toBeGreaterThanOrEqual(Number(fiat) - 1e-9)
    }
  })

  it('rejects malformed or non-positive input', () => {
    expect(() => fiatToTokenAtomic('1e3', 1, 6)).toThrow()
    expect(() => fiatToTokenAtomic('0', 1, 6)).toThrow()
    expect(() => fiatToTokenAtomic('5', 0, 6)).toThrow()
    expect(() => decimalToScaled('1.1234567890123', 12)).toThrow()
    expect(() => priceToScaled(Number.NaN)).toThrow()
  })

  it('formats atomic amounts without exponent notation', () => {
    expect(atomicToDecimal(1n, 9)).toBe('0.000000001')
    expect(atomicToDecimal(15_000_000n, 6)).toBe('15')
    expect(atomicToDecimal(0n, 6)).toBe('0')
  })
})

describe('exact-output emulation for ExactIn swaps', () => {
  const target = 10_000_000n // 10 USDC

  it('initial input covers target value + slippage + margin', () => {
    // SOL at $59, USDC at $1, 50 bps slippage + 20 bps margin
    const amountIn = initialAmountIn({ targetOut: target, outDecimals: 6, inDecimals: 9, inPriceUsd: 59, outPriceUsd: 1, slippageBps: 50 })
    const valueUsd = (Number(amountIn) / 1e9) * 59
    expect(valueUsd).toBeGreaterThanOrEqual(10 * 1.007 - 1e-9)
    expect(valueUsd).toBeLessThan(10 * 1.008)
  })

  it('stops when the guaranteed minimum already covers the target', () => {
    expect(nextAmountIn(170_000_000n, 10_000_001n, target)).toBeNull()
    expect(nextAmountIn(170_000_000n, target, target)).toBeNull()
  })

  it('scales input up proportionally when short, and converges in one step for a linear quote', () => {
    const quote = (inAmt: bigint) => (inAmt * 9_900_000n) / 170_000_000n // fixed effective rate
    let amountIn = 170_000_000n
    let minOut = quote(amountIn)
    const next = nextAmountIn(amountIn, minOut, target)!
    expect(next).toBeGreaterThan(amountIn)
    amountIn = next
    minOut = quote(amountIn)
    expect(minOut).toBeGreaterThanOrEqual(target)
    expect(overshootBps(minOut, target)).toBeLessThanOrEqual(15)
  })

  it('refuses a zero-output quote', () => {
    expect(() => nextAmountIn(1n, 0n, target)).toThrow()
  })
})
