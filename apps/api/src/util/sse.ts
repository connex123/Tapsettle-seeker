import type { Context } from 'hono'
import { streamSSE } from 'hono/streaming'

const HEARTBEAT_MS = 15_000

/**
 * Runs an SSE response with an ordered event queue and a 15 s heartbeat. `start` registers
 * listeners with `push` and returns a cleanup function; `push(..., true)` closes after sending.
 */
export function sseQueue(
  c: Context,
  start: (push: (event: string, data: unknown, last?: boolean) => void) => () => void,
) {
  return streamSSE(c, async (stream) => {
    let id = 0
    let closed = false
    let ending = false
    const queue: { event: string; data: unknown; last: boolean }[] = []
    let wake: (() => void) | null = null
    const push = (event: string, data: unknown, last = false) => {
      if (ending) return
      if (last) ending = true
      queue.push({ event, data, last })
      wake?.()
    }
    const cleanup = start(push)
    const heartbeat = setInterval(() => push('ping', { t: Date.now() }), HEARTBEAT_MS)
    stream.onAbort(() => {
      closed = true
      wake?.()
    })
    try {
      while (!closed) {
        while (queue.length && !closed) {
          const { event, data, last } = queue.shift()!
          await stream.writeSSE({ event, data: JSON.stringify(data), id: String(id++) })
          if (last) closed = true
        }
        if (!closed) await new Promise<void>((r) => (wake = r))
        wake = null
      }
    } finally {
      clearInterval(heartbeat)
      cleanup()
    }
  })
}
