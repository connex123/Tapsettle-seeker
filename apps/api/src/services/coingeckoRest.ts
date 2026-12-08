import { z } from 'zod'

import { NATIVE_SOL_ID, SUPPORTED_FIATS, type FiatCode } from '../constants.js'
import { TtlCache } from './cache.js'
import { coingeckoProHeaders, coingeckoProUrl } from './coingeckoEndpoint.js'

/** Server cache TTLs from the master brief §5. */
export const TTL = {
  balances: 30_000,
  pnl: 60_000,
  tokenInfo: 5 * 60_000,
  topPools: 60_000,
  tokenPrice: 15_000,
  fx: 30_000,
  markets: 60_000,
} as const

export class UpstreamError extends Error {
  constructor(
    readonly status: number,
    readonly endpoint: string,
    message: string,
  ) {
    super(message)
    this.name = 'UpstreamError'
  }
}

export class QuotaGuardError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'QuotaGuardError'
  }
}

// ---------- Response schemas (only the fields we use; unknown fields ignored) ----------

const numStr = z.union([z.string(), z.number()]).nullable().optional()
const toNum = (v: string | number | null | undefined): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

const BalanceSchema = z.object({
  network: z.string(),
  address: z.string(),
  token_type: z.string(),
  name: z.string().nullable().optional(),
  symbol: z.string().nullable().optional(),
  decimals: z.number().nullable().optional(),
  coingecko_coin_id: z.string().nullable().optional(),
  balance_raw: z.string(),
  balance: z.string().nullable().optional(),
  price_usd: numStr,
  value_usd: numStr,
  h24_price_change_percentage: numStr,
  total_reserve_in_usd: numStr,
})
const BalancesResponse = z.object({
  data: z.object({ attributes: z.object({ balances: z.array(BalanceSchema) }) }),
})

const PnlTokenSchema = z.object({
  network: z.string(),
  address: z.string(),
  symbol: z.string().nullable().optional(),
  decimals: z.number().nullable().optional(),
  realized_pnl_usd: numStr,
  unrealized_pnl_usd: numStr,
  average_buy_price_usd: numStr,
  total_buy_token_amount: numStr,
  total_sell_token_amount: numStr,
})
const PnlResponse = z.object({
  data: z.object({ attributes: z.object({ token_stats: z.array(PnlTokenSchema).default([]) }) }),
})

const TokenInfoResponse = z.object({
  data: z.object({
    attributes: z.object({
      address: z.string(),
      name: z.string().nullable().optional(),
      symbol: z.string().nullable().optional(),
      decimals: z.number().nullable().optional(),
      image_url: z.string().nullable().optional(),
      coingecko_coin_id: z.string().nullable().optional(),
      gt_score: z.number().nullable().optional(),
      gt_verified: z.boolean().nullable().optional(),
      is_honeypot: z.union([z.string(), z.boolean()]).nullable().optional(),
      mint_authority: z.string().nullable().optional(),
      freeze_authority: z.string().nullable().optional(),
      holders: z.object({ count: z.number().nullable().optional() }).nullable().optional(),
    }),
  }),
})

const TokenWithPoolsResponse = z.object({
  data: z.object({
    attributes: z.object({
      address: z.string(),
      price_usd: numStr,
      total_reserve_in_usd: numStr,
      coingecko_coin_id: z.string().nullable().optional(),
    }),
  }),
  included: z
    .array(z.object({ type: z.string().optional(), attributes: z.object({ name: z.string().optional(), reserve_in_usd: numStr }) }))
    .optional()
    .default([]),
})

const OnchainPriceResponse = z.object({
  data: z.object({ attributes: z.object({ token_prices: z.record(z.string(), numStr) }) }),
})

const CoinMarketsResponse = z.array(
  z.object({
    id: z.string(),
    symbol: z.string(),
    name: z.string(),
    image: z.string().nullable().optional(),
    current_price: z.number().nullable(),
    market_cap: z.number().nullable().optional(),
    total_volume: z.number().nullable().optional(),
    price_change_percentage_24h: z.number().nullable().optional(),
    sparkline_in_7d: z.object({ price: z.array(z.number().nullable()) }).nullable().optional(),
  }),
)

const SimplePriceResponse = z.record(z.string(), z.record(z.string(), z.number()))

// ---------- Normalized domain types ----------

export type Holding = {
  /** Mint address, or NATIVE_SOL_ID for native SOL. */
  mint: string
  isNativeSol: boolean
  tokenType: string
  name: string | null
  symbol: string | null
  decimals: number | null
  coingeckoId: string | null
  balanceRaw: string
  balance: number | null
  priceUsd: number | null
  valueUsd: number | null
  change24hPct: number | null
  totalReserveUsd: number | null
}

export type PnlStat = {
  mint: string
  unrealizedPnlUsd: number | null
  realizedPnlUsd: number | null
  averageBuyPriceUsd: number | null
}

export type TokenInfo = {
  mint: string
  name: string | null
  symbol: string | null
  decimals: number | null
  imageUrl: string | null
  coingeckoId: string | null
  gtScore: number | null
  gtVerified: boolean
  isHoneypot: boolean
  hasMintAuthority: boolean | null
  hasFreezeAuthority: boolean | null
  holdersCount: number | null
}

export type TokenPools = {
  mint: string
  priceUsd: number | null
  totalReserveUsd: number | null
  topPoolReserveUsd: number | null
  topPools: { name: string; reserveUsd: number | null }[]
  coingeckoId: string | null
}

export type CoinMarket = {
  id: string
  symbol: string
  name: string
  imageUrl: string | null
  priceUsd: number | null
  marketCapUsd: number | null
  volume24hUsd: number | null
  change24hPct: number | null
  /** Last 7 days of USD prices (hourly upstream), downsampled. */
  sparkline7d: number[]
}

/** Evenly downsample a series to at most `n` points, keeping the last one. */
export function downsample(values: number[], n: number): number[] {
  if (values.length <= n) return values
  const out: number[] = []
  const step = (values.length - 1) / (n - 1)
  for (let i = 0; i < n; i++) out.push(values[Math.round(i * step)]!)
  return out
}

export type FxRates = {
  /** Price of 1 USDC in each fiat (e.g. NGN: 1367.23). */
  usdc: Record<FiatCode, number>
  /** Price of 1 SOL in each fiat. */
  sol: Record<FiatCode, number>
  asOf: number
}

/** Authority fields come back as 'yes' / 'no' / null. */
function authority(v: string | null | undefined): boolean | null {
  if (v === null || v === undefined) return null
  return v.toLowerCase() === 'yes'
}

// ---------- Client ----------

export type CoinGeckoClientOptions = {
  apiKey: string | null
  cache?: TtlCache
  fetch?: typeof fetch
  now?: () => number
  /** Hard ceiling on upstream calls per rolling hour (shared-key protection). */
  maxCallsPerHour?: number
  timeoutMs?: number
}

export class CoinGeckoRest {
  readonly cache: TtlCache
  private readonly fetchImpl: typeof fetch
  private readonly now: () => number
  private readonly maxCallsPerHour: number
  private readonly timeoutMs: number
  private callTimes: number[] = []
  private totalCalls = 0
  private rateLimitedUntil = 0

  constructor(private readonly opts: CoinGeckoClientOptions) {
    this.now = opts.now ?? Date.now
    this.cache = opts.cache ?? new TtlCache(this.now)
    this.fetchImpl = opts.fetch ?? fetch
    this.maxCallsPerHour = opts.maxCallsPerHour ?? 1_500
    this.timeoutMs = opts.timeoutMs ?? 10_000
  }

  usage() {
    this.pruneCalls()
    return { callsLastHour: this.callTimes.length, totalCalls: this.totalCalls, maxCallsPerHour: this.maxCallsPerHour }
  }

  /** Raw GET against the Pro API. Returns null on 404 when `allow404`. */
  async get<T>(endpoint: string, path: string, query: Record<string, string>, schema: z.ZodType<T>, allow404 = false): Promise<T | null> {
    if (!this.opts.apiKey) throw new UpstreamError(503, endpoint, 'CoinGecko API key is not configured')
    const now = this.now()
    if (now < this.rateLimitedUntil) throw new QuotaGuardError('CoinGecko rate limited; backing off')
    this.pruneCalls()
    if (this.callTimes.length >= this.maxCallsPerHour) throw new QuotaGuardError('Hourly CoinGecko call budget reached')
    this.callTimes.push(now)
    this.totalCalls++

    const res = await this.fetchImpl(coingeckoProUrl(path, query), {
      headers: coingeckoProHeaders(this.opts.apiKey),
      signal: AbortSignal.timeout(this.timeoutMs),
    })
    if (res.status === 404 && allow404) return null
    if (res.status === 429) {
      const retryAfter = Number(res.headers.get('retry-after')) || 30
      this.rateLimitedUntil = this.now() + retryAfter * 1000
      throw new UpstreamError(429, endpoint, 'CoinGecko rate limit hit')
    }
    if (!res.ok) throw new UpstreamError(res.status, endpoint, `CoinGecko ${endpoint} failed with ${res.status}`)
    const json: unknown = await res.json()
    const parsed = schema.safeParse(json)
    if (!parsed.success) throw new UpstreamError(502, endpoint, `Unexpected CoinGecko ${endpoint} response shape`)
    return parsed.data
  }

  /** All Solana holdings (one page of up to 100, sorted by value desc). */
  walletBalances(wallet: string): Promise<Holding[]> {
    return this.cache.getOrLoad(`bal:${wallet}`, { ttlMs: TTL.balances }, async () => {
      const r = await this.get('balances', `/onchain/wallets/${wallet}/balances`, { networks: 'solana', per_page: '100' }, BalancesResponse)
      return r!.data.attributes.balances
        .filter((b) => b.network === 'solana')
        .map((b): Holding => {
          const decimals = b.decimals ?? null
          let balance = toNum(b.balance)
          if (balance === null && decimals !== null) balance = Number(b.balance_raw) / 10 ** decimals
          return {
            mint: b.address,
            isNativeSol: b.token_type === 'native' || b.address === NATIVE_SOL_ID,
            tokenType: b.token_type,
            name: b.name ?? null,
            symbol: b.symbol ?? null,
            decimals,
            coingeckoId: b.coingecko_coin_id ?? null,
            balanceRaw: b.balance_raw,
            balance,
            priceUsd: toNum(b.price_usd),
            valueUsd: toNum(b.value_usd),
            change24hPct: toNum(b.h24_price_change_percentage),
            totalReserveUsd: toNum(b.total_reserve_in_usd),
          }
        })
    })
  }

  /** Per-token PnL keyed by mint (SOL is reported under the wSOL mint). */
  walletPnl(wallet: string): Promise<Map<string, PnlStat>> {
    return this.cache.getOrLoad(`pnl:${wallet}`, { ttlMs: TTL.pnl }, async () => {
      const r = await this.get('pnl', `/onchain/wallets/${wallet}/pnl`, { networks: 'solana' }, PnlResponse)
      const map = new Map<string, PnlStat>()
      for (const t of r!.data.attributes.token_stats) {
        if (t.network !== 'solana') continue
        map.set(t.address, {
          mint: t.address,
          unrealizedPnlUsd: toNum(t.unrealized_pnl_usd),
          realizedPnlUsd: toNum(t.realized_pnl_usd),
          averageBuyPriceUsd: toNum(t.average_buy_price_usd),
        })
      }
      return map
    })
  }

  /** GeckoTerminal token safety info. null = CoinGecko has no record of this mint. */
  tokenInfo(mint: string): Promise<TokenInfo | null> {
    return this.cache.getOrLoad(`info:${mint}`, { ttlMs: TTL.tokenInfo }, async () => {
      const r = await this.get('token_info', `/onchain/networks/solana/tokens/${mint}/info`, {}, TokenInfoResponse, true)
      if (!r) return null
      const a = r.data.attributes
      return {
        mint: a.address,
        name: a.name ?? null,
        symbol: a.symbol ?? null,
        decimals: a.decimals ?? null,
        imageUrl: a.image_url && a.image_url !== 'missing.png' ? a.image_url : null,
        coingeckoId: a.coingecko_coin_id ?? null,
        gtScore: a.gt_score ?? null,
        gtVerified: a.gt_verified === true,
        isHoneypot: a.is_honeypot === true || (typeof a.is_honeypot === 'string' && a.is_honeypot.toLowerCase() === 'yes'),
        hasMintAuthority: authority(a.mint_authority),
        hasFreezeAuthority: authority(a.freeze_authority),
        holdersCount: a.holders?.count ?? null,
      }
    })
  }

  /** Token price + liquidity with top pools. null = unknown mint. */
  tokenTopPools(mint: string): Promise<TokenPools | null> {
    return this.cache.getOrLoad(`pools:${mint}`, { ttlMs: TTL.topPools }, async () => {
      const r = await this.get('token_pools', `/onchain/networks/solana/tokens/${mint}`, { include: 'top_pools' }, TokenWithPoolsResponse, true)
      if (!r) return null
      const pools = r.included
        .map((p) => ({ name: p.attributes.name ?? '', reserveUsd: toNum(p.attributes.reserve_in_usd) }))
        .sort((x, y) => (y.reserveUsd ?? 0) - (x.reserveUsd ?? 0))
      return {
        mint: r.data.attributes.address,
        priceUsd: toNum(r.data.attributes.price_usd),
        totalReserveUsd: toNum(r.data.attributes.total_reserve_in_usd),
        topPoolReserveUsd: pools[0]?.reserveUsd ?? null,
        topPools: pools,
        coingeckoId: r.data.attributes.coingecko_coin_id ?? null,
      }
    })
  }

  /**
   * Batch USD prices. Result per mint: number = priced, null = known but unpriced,
   * missing key = CoinGecko does not know the mint. Cached per mint for 15s; only
   * uncached mints hit upstream, in chunks of 100.
   */
  async tokenPrices(mints: string[]): Promise<Map<string, number | null>> {
    const unique = [...new Set(mints)]
    const out = new Map<string, number | null>()
    const missing: string[] = []
    for (const m of unique) {
      const hit = this.cache.peek<number | null | 'unknown'>(`px:${m}`)
      if (hit && hit.ageMs < TTL.tokenPrice) {
        if (hit.value !== 'unknown') out.set(m, hit.value)
      } else missing.push(m)
    }
    for (let i = 0; i < missing.length; i += 100) {
      const chunk = missing.slice(i, i + 100)
      const r = await this.get(
        'token_price',
        `/onchain/simple/networks/solana/token_price/${chunk.join(',')}`,
        {},
        OnchainPriceResponse,
      )
      const prices = r!.data.attributes.token_prices
      for (const m of chunk) {
        if (m in prices) {
          const p = toNum(prices[m])
          this.cache.set(`px:${m}`, p)
          out.set(m, p)
        } else {
          this.cache.set(`px:${m}`, 'unknown')
        }
      }
    }
    return out
  }

  /** USD market rows (price, 24h change, cap, volume, 7d sparkline) for CoinGecko coin ids. */
  coinMarkets(ids: string[]): Promise<CoinMarket[]> {
    const key = [...new Set(ids)].sort().join(',')
    return this.cache.getOrLoad(`mkts:${key}`, { ttlMs: TTL.markets }, async () => {
      const r = await this.get('coins_markets', '/coins/markets', { vs_currency: 'usd', ids: key, sparkline: 'true', price_change_percentage: '24h' }, CoinMarketsResponse)
      return r!.map((m) => ({
        id: m.id,
        symbol: m.symbol.toUpperCase(),
        name: m.name,
        imageUrl: m.image ?? null,
        priceUsd: m.current_price,
        marketCapUsd: m.market_cap ?? null,
        volume24hUsd: m.total_volume ?? null,
        change24hPct: m.price_change_percentage_24h ?? null,
        sparkline7d: downsample((m.sparkline_in_7d?.price ?? []).filter((v): v is number => typeof v === 'number' && v > 0), 56),
      }))
    })
  }

  /** USDC and SOL priced in all supported merchant fiats. */
  fxRates(): Promise<FxRates> {
    return this.cache.getOrLoad('fx', { ttlMs: TTL.fx }, async () => {
      const vs = SUPPORTED_FIATS.map((f) => f.toLowerCase()).join(',')
      const r = await this.get('simple_price', '/simple/price', { ids: 'usd-coin,solana', vs_currencies: vs }, SimplePriceResponse)
      const pick = (id: string) => {
        const row = r![id]
        if (!row) throw new UpstreamError(502, 'simple_price', `Missing ${id} in FX response`)
        const rec = {} as Record<FiatCode, number>
        for (const f of SUPPORTED_FIATS) {
          const v = row[f.toLowerCase()]
          if (typeof v !== 'number' || !(v > 0)) throw new UpstreamError(502, 'simple_price', `Missing ${id}/${f} rate`)
          rec[f] = v
        }
        return rec
      }
      return { usdc: pick('usd-coin'), sol: pick('solana'), asOf: this.now() }
    })
  }

  private pruneCalls() {
    const cutoff = this.now() - 3_600_000
    while (this.callTimes.length && this.callTimes[0]! < cutoff) this.callTimes.shift()
  }
}
