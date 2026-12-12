import { NATIVE_SOL_ID, PROTECTED_SYMBOLS, SKR_MINT, USDC_MINT, WSOL_MINT } from '../constants.js'
import type { Holding, PnlStat, TokenInfo } from './coingeckoRest.js'

/** Thresholds from the master brief §6.2. */
export const PICKER = {
  minValueUsd: 0.5,
  minReserveUsd: 25_000,
  deepReserveUsd: 250_000,
  minGtScore: 50,
  profitPct: 3,
  /** Native SOL always left for fees. */
  gasReserveSol: 0.005,
  /** Swap buffer when checking if a token covers the bill on its own. */
  swapBufferPct: 1,
} as const

export type Bucket = 'profit' | 'ready' | 'blocked'
export type BlockReason = 'impostor' | 'honeypot' | 'illiquid' | 'low_trust' | 'unverified' | 'unpriced'
export type Liquidity = 'deep' | 'ok' | 'thin'

export type PayableToken = {
  mint: string
  symbol: string
  name: string
  decimals: number
  imageUrl: string | null
  balance: number
  /** Value the payer can actually spend (SOL keeps a gas reserve). */
  spendableUsd: number
  valueUsd: number
  priceUsd: number
  isCore: boolean
  /** True when this token IS the merchant's settlement asset (direct transfer, no swap). */
  isSettlementAsset: boolean
  liquidity: Liquidity
  gtScore: number | null
  pnlPct: number | null
  pnlUsd: number | null
  /** Share of the holding's value that is unrealized profit (0..1); used for "you spent profit" receipts. */
  profitRatio: number | null
  coversTarget: boolean
  bucket: Bucket
  blockReason: BlockReason | null
  /** Short beginner copy, e.g. "Up +31.4% · Pay from profits · Deep liquidity". */
  headline: string
}

const CORE = new Set([USDC_MINT, SKR_MINT, NATIVE_SOL_ID, WSOL_MINT])
const PROTECTED_MINTS = new Set(Object.values(PROTECTED_SYMBOLS).flat())

export function isImpostor(h: Pick<Holding, 'symbol' | 'mint'>): boolean {
  const sym = (h.symbol ?? '').trim().toUpperCase()
  const legit = PROTECTED_SYMBOLS[sym]
  return !!legit && !legit.includes(h.mint)
}

export function liquidityOf(reserveUsd: number | null): Liquidity {
  if (reserveUsd === null || reserveUsd < PICKER.minReserveUsd) return 'thin'
  return reserveUsd >= PICKER.deepReserveUsd ? 'deep' : 'ok'
}

/** Unrealized PnL % from average buy price (null when there is no cost basis). */
export function pnlPercent(priceUsd: number | null, avgBuyUsd: number | null): number | null {
  if (!priceUsd || !avgBuyUsd || avgBuyUsd <= 0) return null
  return (priceUsd / avgBuyUsd - 1) * 100
}

export type ClassifyInput = {
  holding: Holding
  pnl: PnlStat | undefined
  info: TokenInfo | null | undefined
  targetUsd: number | null
  settlementMint: string
  /** Smallest value listed. The checkout picker hides dust; the whole-wallet view lists everything priced. */
  minValueUsd?: number
}

export function classifyHolding({
  holding: h,
  pnl,
  info,
  targetUsd,
  settlementMint,
  minValueUsd = PICKER.minValueUsd,
}: ClassifyInput): PayableToken | null {
  const price = h.priceUsd
  const value = h.valueUsd
  const isCore = CORE.has(h.mint)
  const decimals = h.decimals ?? (h.isNativeSol ? 9 : 0)
  const balance = h.balance ?? 0

  // Below the threshold (or unpriced): not shown; the Shortfall engine looks at dust on-chain.
  if (value === null || price === null || value <= 0 || value < minValueUsd) return null

  const pnlPctV = pnlPercent(price, pnl?.averageBuyPriceUsd ?? null)
  const pnlUsd = pnl?.unrealizedPnlUsd ?? (pnlPctV !== null && pnl?.averageBuyPriceUsd ? (price - pnl.averageBuyPriceUsd) * balance : null)
  const profitRatio = pnlUsd !== null && value > 0 && pnlUsd > 0 ? Math.min(1, pnlUsd / value) : pnlUsd !== null ? 0 : null

  const spendableUsd = h.isNativeSol ? Math.max(0, (balance - PICKER.gasReserveSol) * price) : value
  const isSettlementAsset = h.mint === settlementMint
  const bufferMul = isSettlementAsset ? 1 : 1 - PICKER.swapBufferPct / 100
  const coversTarget = targetUsd !== null ? spendableUsd * bufferMul >= targetUsd : false
  const liquidity = isCore ? 'deep' : liquidityOf(h.totalReserveUsd)
  const gtScore = info?.gtScore ?? null

  let blockReason: BlockReason | null = null
  if (isImpostor(h)) blockReason = 'impostor'
  else if (!isCore) {
    if (info?.isHoneypot) blockReason = 'honeypot'
    else if (liquidity === 'thin') blockReason = 'illiquid'
    else if (!info) blockReason = 'unverified'
    else if (gtScore === null || gtScore < PICKER.minGtScore) blockReason = 'low_trust'
  }

  const bucket: Bucket = blockReason ? 'blocked' : pnlPctV !== null && pnlPctV > PICKER.profitPct ? 'profit' : 'ready'
  const symbol = h.symbol ?? info?.symbol ?? 'Unknown'

  return {
    mint: h.mint,
    symbol,
    name: h.name ?? info?.name ?? symbol,
    decimals,
    imageUrl: info?.imageUrl ?? null,
    balance,
    spendableUsd,
    valueUsd: value,
    priceUsd: price,
    isCore,
    isSettlementAsset,
    liquidity,
    gtScore,
    pnlPct: pnlPctV,
    pnlUsd,
    profitRatio,
    coversTarget,
    bucket,
    blockReason,
    headline: headline(bucket, blockReason, pnlPctV, liquidity, isSettlementAsset),
  }
}

function headline(bucket: Bucket, reason: BlockReason | null, pnlPctV: number | null, liq: Liquidity, direct: boolean): string {
  if (bucket === 'blocked') {
    return {
      impostor: 'Looks like a fake copy of a known token',
      honeypot: 'Flagged as a honeypot — can’t be sold',
      illiquid: 'Too little liquidity to swap safely',
      low_trust: 'Low safety score',
      unverified: 'Not recognised by CoinGecko',
      unpriced: 'No price available',
    }[reason!]
  }
  const liqWord = liq === 'deep' ? 'Deep liquidity' : 'Good liquidity'
  if (bucket === 'profit') return `Up +${pnlPctV!.toFixed(1)}% · Pay from profits · ${liqWord}`
  return direct ? 'Pays directly · No swap needed' : `Ready to pay · ${liqWord}`
}

const CORE_ORDER = [USDC_MINT, SKR_MINT, NATIVE_SOL_ID]

export function sortBuckets(tokens: PayableToken[]) {
  const profit = tokens.filter((t) => t.bucket === 'profit').sort((a, b) => (b.pnlUsd ?? 0) - (a.pnlUsd ?? 0))
  const ready = tokens
    .filter((t) => t.bucket === 'ready')
    .sort((a, b) => {
      if (a.isSettlementAsset !== b.isSettlementAsset) return a.isSettlementAsset ? -1 : 1
      const ia = CORE_ORDER.indexOf(a.mint)
      const ib = CORE_ORDER.indexOf(b.mint)
      if (ia !== ib) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
      return b.valueUsd - a.valueUsd
    })
  const blocked = tokens.filter((t) => t.bucket === 'blocked').sort((a, b) => b.valueUsd - a.valueUsd)
  return { profit, ready, blocked }
}

// ---------------- Burn Safety Oracle (brief §6.3 step 4) ----------------

export const BURN = {
  maxBalanceUsd: 0.1,
  maxShareOfRent: 0.5,
  deadPoolReserveUsd: 5_000,
  deadGtScore: 35,
} as const

export type BurnVerdict = 'SAFE_TO_BURN' | 'UNINDEXED_MANUAL_ONLY' | 'PROTECTED_DO_NOT_BURN'

export type BurnInput = {
  mint: string
  uiAmount: number
  recoverableRentUsd: number
  symbol: string | null
  /** undefined = CoinGecko does not know the mint; null = known but unpriced. */
  priceUsd: number | null | undefined
  info: TokenInfo | null
  topPoolReserveUsd: number | null
}

export type BurnResult = { mint: string; verdict: BurnVerdict; reason: string; balanceUsd: number | null; symbol: string | null }

export function classifyBurn(i: BurnInput): BurnResult {
  const symbol = i.symbol ?? i.info?.symbol ?? null
  const balanceUsd = typeof i.priceUsd === 'number' ? i.priceUsd * i.uiAmount : i.priceUsd === null ? 0 : null
  const out = (verdict: BurnVerdict, reason: string): BurnResult => ({ mint: i.mint, verdict, reason, balanceUsd, symbol })

  // Core / protected mints are never burnable. (A fake copy of USDC at another mint is not protected.)
  if (CORE.has(i.mint) || PROTECTED_MINTS.has(i.mint)) return out('PROTECTED_DO_NOT_BURN', 'Core asset')
  const recognized = i.info !== null || i.priceUsd !== undefined
  if (!recognized) return out('UNINDEXED_MANUAL_ONLY', 'Unindexed token — verify manually before burning')
  if (balanceUsd !== null && balanceUsd >= BURN.maxBalanceUsd) return out('PROTECTED_DO_NOT_BURN', 'Worth $0.10 or more')
  if (i.topPoolReserveUsd !== null && i.topPoolReserveUsd >= BURN.deadPoolReserveUsd) {
    return out('PROTECTED_DO_NOT_BURN', 'Still has a live market')
  }
  const worthLessThanRent = (balanceUsd ?? 0) < i.recoverableRentUsd * BURN.maxShareOfRent
  const dead = (i.topPoolReserveUsd ?? 0) < BURN.deadPoolReserveUsd || (i.info?.gtScore ?? 0) < BURN.deadGtScore
  if (worthLessThanRent && dead) return out('SAFE_TO_BURN', 'Dead token worth less than the rent it locks')
  return out('PROTECTED_DO_NOT_BURN', 'Not clearly worthless')
}
