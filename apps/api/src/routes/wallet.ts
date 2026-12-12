import { Hono } from 'hono'
import { z } from 'zod'

import { ATTRIBUTION, DEVNET_USDC_MINT, NATIVE_SOL_ID, SETTLEMENT_MINTS, SKR_MINT, USDC_MINT, WSOL_MINT } from '../constants.js'
import type { Deps } from '../deps.js'
import type { PnlStat, TokenInfo } from '../services/coingeckoRest.js'
import { PICKER, classifyHolding, isImpostor, sortBuckets, type PayableToken } from '../services/tokenClassifier.js'
import { walletActivity } from '../services/activity.js'
import { TtlCache } from '../services/cache.js'
import { HttpError, SolanaAddress, parseOr400 } from '../util/validate.js'

/** Max tokens we fetch safety info for per request (quota guard). */
const MAX_INFO_LOOKUPS = 15

const KNOWN_SYMBOLS: Record<string, string> = {
  [USDC_MINT]: 'USDC',
  [DEVNET_USDC_MINT]: 'USDC',
  [SKR_MINT]: 'SKR',
  [WSOL_MINT]: 'SOL',
}

const ActivityQuery = z.object({ cluster: z.enum(['mainnet', 'devnet']).default('mainnet') })

const Query = z.object({
  targetUsd: z.coerce.number().positive().max(1_000_000).optional(),
  settlementMint: z.enum([SETTLEMENT_MINTS.USDC, SETTLEMENT_MINTS.SKR]).default(USDC_MINT),
})

export function walletRoutes(deps: Deps) {
  const activityCache = new TtlCache()
  return new Hono()
    .get('/api/wallet/:address/activity', async (c) => {
      const address = parseOr400(SolanaAddress, c.req.param('address'), 'address')
      const { cluster } = parseOr400(ActivityQuery, c.req.query(), 'query')
      let items
      try {
        items = await activityCache.getOrLoad(`act:${cluster}:${address}`, { ttlMs: 20_000, swrMs: 20_000 }, () => walletActivity(deps.chain, address, cluster))
      } catch (e) {
        console.warn(`activity rpc failure: ${(e as Error).message}`)
        throw new HttpError(503, 'rpc_unavailable', 'Solana RPC unavailable, retry shortly')
      }
      // Names for other tokens come from the wallet's CoinGecko holdings (mainnet, cached).
      const names = new Map<string, string>()
      if (cluster === 'mainnet' && items.some((i) => i.tokens.some((t) => !KNOWN_SYMBOLS[t.mint]))) {
        const holdings = await deps.coingecko.walletBalances(address).catch(() => [])
        for (const h of holdings) if (h.symbol) names.set(h.mint, h.symbol)
      }
      return c.json({
        address,
        cluster,
        items: items.map((i) => ({
          ...i,
          tokens: i.tokens.map((t) => ({ ...t, symbol: KNOWN_SYMBOLS[t.mint] ?? names.get(t.mint) ?? null })),
        })),
      })
    })
    .get('/api/wallet/:address/payable-tokens', async (c) => {
    const address = parseOr400(SolanaAddress, c.req.param('address'), 'address')
    const q = parseOr400(Query, c.req.query(), 'query')
    const cg = deps.coingecko
    // With a bill (checkout) the picker hides dust. Without one this is the whole-wallet view,
    // which lists every priced holding: a new Seeker wallet often holds well under $1 of SOL and SKR.
    const minValueUsd = q.targetUsd === undefined ? 0 : PICKER.minValueUsd

    const [holdings, pnlResult] = await Promise.all([
      cg.walletBalances(address),
      cg.walletPnl(address).then(
        (m) => ({ ok: true as const, m }),
        () => ({ ok: false as const, m: new Map<string, PnlStat>() }),
      ),
    ])
    const pnl = pnlResult.m

    // Safety info only for non-core candidates that could appear in the picker.
    const core = new Set([NATIVE_SOL_ID, WSOL_MINT, ...Object.values(SETTLEMENT_MINTS)])
    const needInfo = holdings
      .filter((h) => !core.has(h.mint) && !isImpostor(h) && (h.valueUsd ?? 0) >= Math.max(minValueUsd, 0.01))
      .filter((h) => (h.totalReserveUsd ?? 0) >= PICKER.minReserveUsd)
      .slice(0, MAX_INFO_LOOKUPS)
    const infos = new Map<string, TokenInfo | null>()
    await Promise.all(
      needInfo.map(async (h) => {
        try {
          infos.set(h.mint, await cg.tokenInfo(h.mint))
        } catch {
          infos.set(h.mint, null)
        }
      }),
    )

    const tokens: PayableToken[] = []
    for (const h of holdings) {
      const pnlKey = h.isNativeSol ? WSOL_MINT : h.mint
      const t = classifyHolding({
        holding: h,
        pnl: pnl.get(pnlKey),
        info: infos.has(h.mint) ? infos.get(h.mint) : undefined,
        targetUsd: q.targetUsd ?? null,
        settlementMint: q.settlementMint,
        minValueUsd,
      })
      if (t) tokens.push(t)
    }
    const buckets = sortBuckets(tokens)
    const dustCount = holdings.filter((h) => h.valueUsd === null || h.valueUsd <= 0 || h.valueUsd < minValueUsd).length

    return c.json({
      address,
      targetUsd: q.targetUsd ?? null,
      settlementMint: q.settlementMint,
      pnlAvailable: pnlResult.ok && pnl.size > 0,
      buckets,
      featured: buckets.profit[0] ?? null,
      anyCoversTarget: [...buckets.profit, ...buckets.ready].some((t) => t.coversTarget),
      hiddenCount: buckets.blocked.length,
      dustCount,
      attribution: ATTRIBUTION,
    })
  })
}
