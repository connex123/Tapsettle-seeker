import { Hono } from 'hono'
import { z } from 'zod'

import { ATTRIBUTION, NATIVE_SOL_ID, SETTLEMENT_MINTS, USDC_MINT, WSOL_MINT } from '../constants.js'
import type { Deps } from '../deps.js'
import type { PnlStat, TokenInfo } from '../services/coingeckoRest.js'
import { PICKER, classifyHolding, isImpostor, sortBuckets, type PayableToken } from '../services/tokenClassifier.js'
import { SolanaAddress, parseOr400 } from '../util/validate.js'

/** Max tokens we fetch safety info for per request (quota guard). */
const MAX_INFO_LOOKUPS = 15

const Query = z.object({
  targetUsd: z.coerce.number().positive().max(1_000_000).optional(),
  settlementMint: z.enum([SETTLEMENT_MINTS.USDC, SETTLEMENT_MINTS.SKR]).default(USDC_MINT),
})

export function walletRoutes(deps: Deps) {
  return new Hono().get('/api/wallet/:address/payable-tokens', async (c) => {
    const address = parseOr400(SolanaAddress, c.req.param('address'), 'address')
    const q = parseOr400(Query, c.req.query(), 'query')
    const cg = deps.coingecko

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
      .filter((h) => !core.has(h.mint) && !isImpostor(h) && (h.valueUsd ?? 0) >= PICKER.minValueUsd)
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
      })
      if (t) tokens.push(t)
    }
    const buckets = sortBuckets(tokens)
    const dustCount = holdings.filter((h) => h.valueUsd === null || h.valueUsd < PICKER.minValueUsd).length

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
