import type { MarketAsset, PayableToken, PayableTokens, PriceTick } from '@/lib/api'

export type PortfolioSummary = {
  totalUsd: number
  /** Sum of CoinGecko unrealized PnL across tokens that report it. */
  pnlUsd: number | null
  /** PnL as a share of cost basis (value − pnl). */
  pnlPct: number | null
  /** Unrealized gains on tokens in the "profit" bucket: what TapSettle can spend first. */
  spendableProfitUsd: number
  tokens: PayableToken[]
  shielded: PayableToken[]
  dustCount: number
}

/** Everything the Wallet tab shows, derived from the payable-tokens response. */
export function summarize(p: PayableTokens): PortfolioSummary {
  const tokens = [...p.buckets.profit, ...p.buckets.ready].sort((a, b) => b.valueUsd - a.valueUsd)
  const totalUsd = tokens.reduce((s, t) => s + t.valueUsd, 0)
  const withPnl = tokens.filter((t) => t.pnlUsd !== null)
  const pnlUsd = withPnl.length ? withPnl.reduce((s, t) => s + (t.pnlUsd ?? 0), 0) : null
  const basis = withPnl.reduce((s, t) => s + t.valueUsd - (t.pnlUsd ?? 0), 0)
  const pnlPct = pnlUsd !== null && basis > 0 ? (pnlUsd / basis) * 100 : null
  const spendableProfitUsd = p.buckets.profit.reduce((s, t) => s + Math.max(0, t.pnlUsd ?? 0), 0)
  return { totalUsd, pnlUsd, pnlPct, spendableProfitUsd, tokens, shielded: p.buckets.blocked, dustCount: p.dustCount }
}

/** Overlay live WebSocket ticks on the REST market rows (the stream is fresher). */
export function withLivePrices(assets: MarketAsset[], ticks: Record<string, PriceTick>): MarketAsset[] {
  return assets.map((a) => {
    const t = ticks[a.mint]
    if (!t || !(t.usd > 0)) return a
    return { ...a, priceUsd: t.usd, change24hPct: t.change24hPct ?? a.change24hPct }
  })
}

/** Plain-English reason a token is kept out of payments. */
export const SHIELD_REASON: Record<NonNullable<PayableToken['blockReason']>, string> = {
  impostor: 'Impersonates a well-known token',
  honeypot: 'Flagged as a honeypot (can’t be sold)',
  illiquid: 'Too little liquidity to swap safely',
  low_trust: 'Low GeckoTerminal trust score',
  unverified: 'Not indexed with safety data',
}

/** Colour band for a GeckoTerminal score (0–100). */
export function trustBand(score: number | null): 'high' | 'mid' | 'low' | 'unknown' {
  if (score === null) return 'unknown'
  return score >= 70 ? 'high' : score >= 40 ? 'mid' : 'low'
}
