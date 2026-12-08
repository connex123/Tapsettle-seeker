import { Hono } from 'hono'

import { ATTRIBUTION } from '../constants.js'
import type { Deps } from '../deps.js'
import { sseQueue } from '../util/sse.js'
import { SolanaAddress, parseOr400 } from '../util/validate.js'

const MAX_MINTS_PER_CLIENT = 25

/** GET /api/stream/prices?mints=a,b — live price ticks over Server-Sent Events. */
export function streamRoutes(deps: Deps) {
  return new Hono().get('/api/stream/prices', (c) => {
    const raw = (c.req.query('mints') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
    const mints = [...new Set(raw)]
    if (mints.length === 0 || mints.length > MAX_MINTS_PER_CLIENT) {
      return c.json({ error: { code: 'invalid_request', message: `Provide 1-${MAX_MINTS_PER_CLIENT} mints` } }, 400)
    }
    for (const m of mints) parseOr400(SolanaAddress, m, 'mints')

    return sseQueue(c, (push) => {
      push('hello', { mints, attribution: ATTRIBUTION, hub: deps.priceHub.status() })
      return deps.priceHub.subscribe(mints, (tick) => push('price', tick))
    })
  })
}
