import { Hono } from 'hono'

import type { Config } from '../config.js'

const startedAt = Date.now()

export function healthRoutes(config: Config) {
  return new Hono().get('/health', (c) =>
    c.json({
      ok: true,
      service: 'tapsettle-api',
      uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      coingeckoConfigured: config.coingeckoApiKey !== null,
      jupiterKeyConfigured: config.jupiterApiKey !== null,
    }),
  )
}
