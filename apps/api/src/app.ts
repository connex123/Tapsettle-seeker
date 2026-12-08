import { Hono } from 'hono'
import { cors } from 'hono/cors'

import type { Config } from './config.js'
import { healthRoutes } from './routes/health.js'

export function createApp(config: Config) {
  const app = new Hono()
  app.use('*', cors())
  app.route('/', healthRoutes(config))
  app.notFound((c) => c.json({ error: { code: 'not_found', message: 'Route not found' } }, 404))
  app.onError((err, c) => {
    console.error(err)
    return c.json({ error: { code: 'internal', message: 'Internal error' } }, 500)
  })
  return app
}
