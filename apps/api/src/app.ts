import { Hono } from 'hono'
import { cors } from 'hono/cors'

import type { Config } from './config.js'
import { createDeps, type Deps } from './deps.js'
import { fxRoutes } from './routes/fx.js'
import { marketRoutes } from './routes/market.js'
import { healthRoutes } from './routes/health.js'
import { intentRoutes } from './routes/intents.js'
import { identityRoutes } from './routes/identity.js'
import { shortfallRoutes } from './routes/shortfall.js'
import { streamRoutes } from './routes/stream.js'
import { walletRoutes } from './routes/wallet.js'
import { QuotaGuardError, UpstreamError } from './services/coingeckoRest.js'
import { HttpError } from './util/validate.js'

export function createApp(config: Config, deps: Deps = createDeps(config)) {
  const app = new Hono()
  app.use('*', cors())
  app.route('/', healthRoutes(deps))
  app.route('/', fxRoutes(deps))
  app.route('/', marketRoutes(deps))
  app.route('/', streamRoutes(deps))
  app.route('/', walletRoutes(deps))
  app.route('/', shortfallRoutes(deps))
  app.route('/', identityRoutes(deps))
  app.route('/', intentRoutes(deps))
  app.notFound((c) => c.json({ error: { code: 'not_found', message: 'Route not found' } }, 404))
  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json({ error: { code: err.code, message: err.message } }, err.status)
    if (err instanceof QuotaGuardError) {
      return c.json({ error: { code: 'upstream_busy', message: 'Market data is busy, retry shortly' } }, 503)
    }
    if (err instanceof UpstreamError) {
      console.warn(`upstream ${err.endpoint} ${err.status}: ${err.message}`)
      return c.json({ error: { code: 'upstream_error', message: 'Market data temporarily unavailable' } }, 502)
    }
    console.error(err)
    return c.json({ error: { code: 'internal', message: 'Internal error' } }, 500)
  })
  return app
}
