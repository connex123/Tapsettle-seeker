import { describe, expect, it } from 'vitest'

import { demoPayableTokens } from '../src/demo/fixtures'
import { summarize, trustBand, withLivePrices } from '../src/features/wallet/portfolio'
import type { MarketAsset } from '../src/lib/api'
import { formatCompactUsd, formatPct, formatPrice } from '../src/lib/format'

describe('wallet portfolio', () => {
  it('summarizes value, PnL and spendable profit from payable tokens', () => {
    const p = demoPayableTokens(10, 150, 0.009)
    const s = summarize(p)
    const all = [...p.buckets.profit, ...p.buckets.ready]
    expect(s.totalUsd).toBeCloseTo(all.reduce((a, t) => a + t.valueUsd, 0))
    expect(s.tokens.length).toBe(all.length)
    expect(s.shielded).toEqual(p.buckets.blocked)
    expect(s.spendableProfitUsd).toBeGreaterThan(0)
    for (let i = 1; i < s.tokens.length; i++)
      expect(s.tokens[i - 1]!.valueUsd).toBeGreaterThanOrEqual(s.tokens[i]!.valueUsd)
  })

  it('reports null PnL when CoinGecko has none', () => {
    const p = demoPayableTokens(10, 150, 0.009)
    for (const t of [...p.buckets.profit, ...p.buckets.ready]) t.pnlUsd = null
    p.buckets.profit = []
    const s = summarize(p)
    expect(s.pnlUsd).toBeNull()
    expect(s.pnlPct).toBeNull()
    expect(s.spendableProfitUsd).toBe(0)
  })

  it('overlays live ticks on market rows only when the tick is valid', () => {
    const a: MarketAsset = {
      key: 'SOL',
      mint: 'So11111111111111111111111111111111111111112',
      coingeckoId: 'solana',
      name: 'Solana',
      symbol: 'SOL',
      imageUrl: null,
      priceUsd: 60,
      change24hPct: 1,
      marketCapUsd: null,
      volume24hUsd: null,
      sparkline7d: [],
    }
    const live = withLivePrices([a], { [a.mint]: { mint: a.mint, usd: 61.5, change24hPct: null, ts: 1, source: 'ws' } })
    expect(live[0]).toMatchObject({ priceUsd: 61.5, change24hPct: 1 })
    expect(
      withLivePrices([a], { [a.mint]: { mint: a.mint, usd: 0, change24hPct: 2, ts: 1, source: 'ws' } })[0]!.priceUsd,
    ).toBe(60)
  })

  it('bands GeckoTerminal trust scores', () => {
    expect(trustBand(91)).toBe('high')
    expect(trustBand(55)).toBe('mid')
    expect(trustBand(12)).toBe('low')
    expect(trustBand(null)).toBe('unknown')
  })
})

describe('market formatting', () => {
  it('formats prices with precision that fits the magnitude', () => {
    expect(formatPrice(60.004)).toBe('$60.00')
    expect(formatPrice(0.9998)).toBe('$0.9998')
    expect(formatPrice(0.00887516)).toBe('$0.008875')
  })
  it('formats compact USD and signed percentages', () => {
    expect(formatCompactUsd(1_234)).toBe('$1.23K')
    expect(formatCompactUsd(32_500_000_000)).toBe('$32.5B')
    expect(formatCompactUsd(950)).toBe('$950')
    expect(formatPct(3.214)).toBe('+3.21%')
    expect(formatPct(-4.5)).toBe('−4.50%')
  })
})
