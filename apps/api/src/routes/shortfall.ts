import { Hono } from 'hono'
import { z } from 'zod'

import { ATTRIBUTION } from '../constants.js'
import type { Deps } from '../deps.js'
import { classifyBurn, type BurnResult } from '../services/tokenClassifier.js'
import { SolanaAddress, parseOr400 } from '../util/validate.js'

const MAX_CANDIDATES = 20

const Body = z.object({
  candidates: z
    .array(
      z.object({
        mint: SolanaAddress,
        uiAmount: z.coerce.number().nonnegative(),
        recoverableRentUsd: z.coerce.number().nonnegative(),
        symbol: z.string().max(32).nullable().optional(),
      }),
    )
    .min(1)
    .max(MAX_CANDIDATES),
})

/** POST /api/shortfall/evaluate-burn-candidates — CoinGecko Burn Safety Oracle. */
export function shortfallRoutes(deps: Deps) {
  return new Hono().post('/api/shortfall/evaluate-burn-candidates', async (c) => {
    const body = parseOr400(Body, await c.req.json().catch(() => null), 'body')
    const cg = deps.coingecko
    const mints = [...new Set(body.candidates.map((x) => x.mint))]
    const prices = await cg.tokenPrices(mints)

    const results: BurnResult[] = await Promise.all(
      body.candidates.map(async (cand) => {
        const [info, pools] = await Promise.all([
          cg.tokenInfo(cand.mint).catch(() => undefined),
          cg.tokenTopPools(cand.mint).catch(() => undefined),
        ])
        // If a safety lookup failed (not 404), never risk a burn.
        if (info === undefined || pools === undefined) {
          return { mint: cand.mint, verdict: 'PROTECTED_DO_NOT_BURN' as const, reason: 'Safety data unavailable', balanceUsd: null, symbol: cand.symbol ?? null }
        }
        return classifyBurn({
          mint: cand.mint,
          uiAmount: cand.uiAmount,
          recoverableRentUsd: cand.recoverableRentUsd,
          symbol: cand.symbol ?? null,
          priceUsd: prices.has(cand.mint) ? prices.get(cand.mint)! : undefined,
          info,
          topPoolReserveUsd: pools?.topPoolReserveUsd ?? null,
        })
      }),
    )
    return c.json({ results, attribution: ATTRIBUTION })
  })
}
