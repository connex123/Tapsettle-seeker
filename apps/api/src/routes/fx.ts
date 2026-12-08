import { Hono } from 'hono'

import { ATTRIBUTION, SETTLEMENT_DECIMALS, SKR_MINT, type FiatCode } from '../constants.js'
import type { Deps } from '../deps.js'
import { atomicToDecimal, fiatToTokenAtomic, tokenPriceInFiat } from '../services/quoteMath.js'
import { DecimalString, Fiat, HttpError, parseOr400 } from '../util/validate.js'

export type FxSnapshot = {
  fiat: FiatCode
  /** Units of fiat per 1 USD (derived from USDC's USD and fiat prices). */
  fiatPerUsd: number
  prices: { USDC: number; SKR: number; SOL: number }
  pricesUsd: { USDC: number; SKR: number; SOL: number }
  asOf: number
}

/** Shared by /api/fx and intents: prices of the settlement assets in a fiat. */
export async function getFxSnapshot(deps: Deps, fiat: FiatCode): Promise<FxSnapshot> {
  const [fx, px] = await Promise.all([deps.coingecko.fxRates(), deps.coingecko.tokenPrices([SKR_MINT])])
  const skrUsd = px.get(SKR_MINT)
  if (typeof skrUsd !== 'number' || !(skrUsd > 0)) throw new HttpError(502, 'price_unavailable', 'SKR price unavailable')
  const usdcUsd = fx.usdc.USD
  const fiatPerUsd = fx.usdc[fiat] / usdcUsd
  const solUsd = fx.sol.USD
  return {
    fiat,
    fiatPerUsd,
    prices: { USDC: fx.usdc[fiat], SKR: tokenPriceInFiat(skrUsd, fiatPerUsd), SOL: fx.sol[fiat] },
    pricesUsd: { USDC: usdcUsd, SKR: skrUsd, SOL: solUsd },
    asOf: fx.asOf,
  }
}

export function fxRoutes(deps: Deps) {
  return new Hono()
    .get('/api/fx', async (c) => {
      const fiat = parseOr400(Fiat, c.req.query('fiat') ?? 'USD', 'fiat')
      const snap = await getFxSnapshot(deps, fiat)
      return c.json({ ...snap, attribution: ATTRIBUTION })
    })
    .get('/api/fx/convert', async (c) => {
      const fiat = parseOr400(Fiat, c.req.query('fiat'), 'fiat')
      const amount = parseOr400(DecimalString, c.req.query('amount'), 'amount')
      const asset = c.req.query('asset') === 'SKR' ? 'SKR' : 'USDC'
      const snap = await getFxSnapshot(deps, fiat)
      const atomic = fiatToTokenAtomic(amount, snap.prices[asset], SETTLEMENT_DECIMALS[asset])
      return c.json({
        fiat,
        fiatAmount: amount,
        asset,
        tokenAmountAtomic: atomic.toString(),
        tokenAmount: atomicToDecimal(atomic, SETTLEMENT_DECIMALS[asset]),
        priceInFiat: snap.prices[asset],
        asOf: snap.asOf,
        attribution: ATTRIBUTION,
      })
    })
}
