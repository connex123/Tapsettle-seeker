import { EventEmitter } from 'node:events'

import { describe, expect, it } from 'vitest'

import { PriceHub, type PriceTick, type SocketLike } from '../src/services/coingeckoWs.js'

class FakeSocket extends EventEmitter implements SocketLike {
  readyState = 0
  sent: unknown[] = []
  closed = false
  constructor(
    readonly url: string,
    readonly headers: Record<string, string>,
  ) {
    super()
  }
  send(data: string) {
    const m = JSON.parse(data) as { data?: string }
    this.sent.push(m.data ? { ...m, data: JSON.parse(m.data) } : m)
  }
  close() {
    this.closed = true
    this.readyState = 3
    this.emit('close', 1000)
  }
  open() {
    this.readyState = 1
    this.emit('open')
  }
  tick(mint: string, p: number) {
    this.emit('message', Buffer.from(JSON.stringify({ c: 'G1', n: 'solana', ta: mint, p, pp: 1.5, tr: 1e6, t: 1_700_000_000 })))
  }
}

/** Manual timer queue so tests control time. */
function timers() {
  let now = 0
  let seq = 0
  const q = new Map<number, { at: number; fn: () => void }>()
  return {
    now: () => now,
    setTimer: (fn: () => void, ms: number) => {
      const id = ++seq
      q.set(id, { at: now + ms, fn })
      return id as unknown as ReturnType<typeof setTimeout>
    },
    clearTimer: (t: ReturnType<typeof setTimeout>) => void q.delete(t as unknown as number),
    async advance(ms: number) {
      now += ms
      for (const [id, t] of [...q].sort((a, b) => a[1].at - b[1].at)) {
        if (t.at <= now) {
          q.delete(id)
          t.fn()
          await new Promise((r) => setTimeout(r, 0))
        }
      }
    },
  }
}

function setup(overrides: { apiKey?: string | null; maxMints?: number } = {}) {
  const sockets: FakeSocket[] = []
  const t = timers()
  const restCalls: string[][] = []
  const hub = new PriceHub({
    apiKey: overrides.apiKey === undefined ? 'CG-key' : overrides.apiKey,
    rest: {
      tokenPrices: async (mints: string[]) => {
        restCalls.push(mints)
        return new Map(mints.map((m) => [m, 1.23]))
      },
    },
    socketFactory: (url, headers) => {
      const s = new FakeSocket(url, headers)
      sockets.push(s)
      return s
    },
    now: t.now,
    setTimer: t.setTimer,
    clearTimer: t.clearTimer,
    maxMints: overrides.maxMints ?? 100,
    logger: { info: () => {}, warn: () => {} },
  })
  return { hub, sockets, t, restCalls }
}

const setTokensSent = (s: FakeSocket) =>
  s.sent.filter((m) => (m as { data?: { action?: string } }).data?.action === 'set_tokens') as {
    data: { 'network_id:token_addresses': string[] }
  }[]

describe('PriceHub (single shared CoinGecko socket)', () => {
  it('uses exactly one socket for many subscribers, key in header not URL', () => {
    const { hub, sockets } = setup()
    hub.subscribe(['A'], () => {})
    hub.subscribe(['B'], () => {})
    hub.subscribe(['A', 'C'], () => {})
    expect(sockets).toHaveLength(1)
    expect(sockets[0]!.url).toBe('wss://stream.coingecko.com/v1')
    expect(sockets[0]!.url).not.toContain('CG-key')
    expect(sockets[0]!.headers['x-cg-pro-api-key']).toBe('CG-key')
  })

  it('subscribes the channel and sets all mints once on open', () => {
    const { hub, sockets } = setup()
    hub.subscribe(['A', 'B'], () => {})
    hub.subscribe(['B', 'C'], () => {})
    sockets[0]!.open()
    expect(sockets[0]!.sent[0]).toEqual({ command: 'subscribe', identifier: '{"channel":"OnchainSimpleTokenPrice"}' })
    const sets = setTokensSent(sockets[0]!)
    expect(sets).toHaveLength(1)
    expect(sets[0]!.data['network_id:token_addresses'].sort()).toEqual(['solana:A', 'solana:B', 'solana:C'])
  })

  it('fans ticks out only to subscribers of that mint, and replays the latest tick to newcomers', () => {
    const { hub, sockets } = setup()
    const a: PriceTick[] = []
    const b: PriceTick[] = []
    hub.subscribe(['A'], (x) => a.push(x))
    hub.subscribe(['B'], (x) => b.push(x))
    sockets[0]!.open()
    sockets[0]!.tick('A', 2.5)
    expect(a.map((x) => x.usd)).toEqual([2.5])
    expect(b).toHaveLength(0)
    const late: PriceTick[] = []
    hub.subscribe(['A'], (x) => late.push(x))
    expect(late[0]).toMatchObject({ mint: 'A', usd: 2.5, source: 'ws', change24hPct: 1.5 })
  })

  it('ignores malformed and non-solana messages', () => {
    const { hub, sockets } = setup()
    const got: PriceTick[] = []
    hub.subscribe(['A'], (x) => got.push(x))
    sockets[0]!.open()
    sockets[0]!.emit('message', Buffer.from('not json'))
    sockets[0]!.emit('message', Buffer.from(JSON.stringify({ c: 'G1', n: 'eth', ta: 'A', p: 1 })))
    sockets[0]!.emit('message', Buffer.from(JSON.stringify({ code: 2000, message: 'ok' })))
    expect(got).toHaveLength(0)
  })

  it('unsets a mint when its last subscriber leaves', () => {
    const { hub, sockets } = setup()
    const un1 = hub.subscribe(['A'], () => {})
    const un2 = hub.subscribe(['A'], () => {})
    sockets[0]!.open()
    un1()
    expect(sockets[0]!.sent.some((m) => (m as { data?: { action?: string } }).data?.action === 'unset_tokens')).toBe(false)
    un2()
    const unset = sockets[0]!.sent.find((m) => (m as { data?: { action?: string } }).data?.action === 'unset_tokens') as {
      data: { 'network_id:token_addresses': string[] }
    }
    expect(unset.data['network_id:token_addresses']).toEqual(['solana:A'])
  })

  it('sleeps after 15 minutes with zero subscribers, and wakes on the next subscriber', async () => {
    const { hub, sockets, t } = setup()
    const un = hub.subscribe(['A'], () => {})
    sockets[0]!.open()
    un()
    await t.advance(14 * 60_000)
    expect(sockets[0]!.closed).toBe(false)
    await t.advance(60_001)
    expect(sockets[0]!.closed).toBe(true)
    expect(hub.status().state).toBe('sleeping')
    hub.subscribe(['A'], () => {})
    expect(sockets).toHaveLength(2)
  })

  it('a subscriber arriving within the idle window cancels the sleep', async () => {
    const { hub, sockets, t } = setup()
    const un = hub.subscribe(['A'], () => {})
    sockets[0]!.open()
    un()
    await t.advance(10 * 60_000)
    hub.subscribe(['A'], () => {})
    // A live socket receives CoinGecko pings every 10s (keeps the watchdog quiet).
    for (let i = 0; i < 60; i++) {
      sockets[0]!.emit('ping')
      await t.advance(10_000)
    }
    expect(sockets[0]!.closed).toBe(false)
    expect(sockets).toHaveLength(1)
  })

  it('reconnects after an unexpected close and re-sends the mint set', async () => {
    const { hub, sockets, t } = setup()
    hub.subscribe(['A', 'B'], () => {})
    sockets[0]!.open()
    sockets[0]!.emit('close', 1006)
    expect(hub.status().state).toBe('backoff')
    await t.advance(2_000)
    expect(sockets).toHaveLength(2)
    sockets[1]!.open()
    expect(setTokensSent(sockets[1]!)[0]!.data['network_id:token_addresses'].sort()).toEqual(['solana:A', 'solana:B'])
  })

  it('serves REST prices while the socket is not open', async () => {
    const { hub, t, restCalls } = setup()
    const got: PriceTick[] = []
    hub.subscribe(['A'], (x) => got.push(x))
    await t.advance(0)
    expect(restCalls[0]).toEqual(['A'])
    expect(got[0]).toMatchObject({ mint: 'A', usd: 1.23, source: 'rest' })
  })

  it('without an API key, never opens a socket but still serves REST prices', async () => {
    const { hub, sockets, t, restCalls } = setup({ apiKey: null })
    hub.subscribe(['A'], () => {})
    await t.advance(0)
    expect(sockets).toHaveLength(0)
    expect(restCalls).toHaveLength(1)
  })

  it('never exceeds the per-channel mint cap; evicts idle mints first', () => {
    const { hub, sockets } = setup({ maxMints: 2 })
    const unA = hub.subscribe(['A'], () => {})
    hub.subscribe(['B'], () => {})
    sockets[0]!.open()
    unA() // A becomes idle but stays set until room is needed
    hub.subscribe(['C', 'D'], () => {})
    expect(hub.status().mints).toBeLessThanOrEqual(2)
    const all = setTokensSent(sockets[0]!).flatMap((m) => m.data['network_id:token_addresses'])
    expect(all).toContain('solana:C')
    expect(all).not.toContain('solana:D') // over cap -> REST only
  })

  it('reconnects when the socket goes silent for 45s', async () => {
    const { hub, sockets, t } = setup()
    hub.subscribe(['A'], () => {})
    sockets[0]!.open()
    for (let i = 0; i < 4; i++) await t.advance(15_000)
    expect(sockets[0]!.closed).toBe(true)
  })
})
