import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'

import { ATTRIBUTION } from '../constants.js'
import type { Deps } from '../deps.js'
import { SolanaAddress, parseOr400 } from '../util/validate.js'

const MAX_MINTS_PER_CLIENT = 25
const HEARTBEAT_MS = 15_000

/** GET /api/stream/prices?mints=a,b — live price ticks over Server-Sent Events. */
export function streamRoutes(deps: Deps) {
  return new Hono().get('/api/stream/prices', (c) => {
    const raw = (c.req.query('mints') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
    const mints = [...new Set(raw)]
    if (mints.length === 0 || mints.length > MAX_MINTS_PER_CLIENT) {
      return c.json({ error: { code: 'invalid_request', message: `Provide 1-${MAX_MINTS_PER_CLIENT} mints` } }, 400)
    }
    for (const m of mints) parseOr400(SolanaAddress, m, 'mints')

    return streamSSE(c, async (stream) => {
      let id = 0
      const queue: { event: string; data: unknown }[] = []
      let wake: (() => void) | null = null
      const push = (event: string, data: unknown) => {
        queue.push({ event, data })
        wake?.()
      }

      push('hello', { mints, attribution: ATTRIBUTION, hub: deps.priceHub.status() })
      const unsubscribe = deps.priceHub.subscribe(mints, (tick) => push('price', tick))
      const heartbeat = setInterval(() => push('ping', { t: Date.now() }), HEARTBEAT_MS)

      let closed = false
      stream.onAbort(() => {
        closed = true
        wake?.()
      })
      try {
        while (!closed) {
          while (queue.length && !closed) {
            const { event, data } = queue.shift()!
            await stream.writeSSE({ event, data: JSON.stringify(data), id: String(id++) })
          }
          if (!closed) await new Promise<void>((r) => (wake = r))
          wake = null
        }
      } finally {
        clearInterval(heartbeat)
        unsubscribe()
      }
    })
  })
}
