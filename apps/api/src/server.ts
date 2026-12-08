import { serve } from '@hono/node-server'

import { createApp } from './app.js'
import { loadConfig } from './config.js'

const config = loadConfig()
if (!config.coingeckoApiKey) console.warn('COINGECKO_API_KEY is not set — market data routes will fail')

serve({ fetch: createApp(config).fetch, port: config.port }, (info) => {
  console.log(`tapsettle-api listening on :${info.port}`)
})
