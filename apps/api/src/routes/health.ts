import { Hono } from 'hono'

import type { Deps } from '../deps.js'

const startedAt = Date.now()

export function healthRoutes(deps: Deps) {
  return new Hono().get('/health', (c) =>
    c.json({
      ok: true,
      service: 'tapsettle-api',
      uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      coingeckoConfigured: deps.config.coingeckoApiKey !== null,
      jupiterKeyConfigured: deps.config.jupiterApiKey !== null,
      coingeckoUsage: deps.coingecko.usage(),
      cache: deps.coingecko.cache.getStats(),
      priceStream: deps.priceHub.status(),
    }),
  )
}
