import { EventEmitter } from 'node:events'

import WebSocket from 'ws'

import type { CoinGeckoRest } from './coingeckoRest.js'
import { COINGECKO_PRO_KEY_HEADER, COINGECKO_WS_URL } from './coingeckoEndpoint.js'

/**
 * PriceHub: the ONE shared CoinGecko WebSocket for this server (shared-quota rule).
 *
 * - Lazy: connects when the first subscriber arrives.
 * - Ref-counted mints: `set_tokens` on first interest, `unset_tokens` when the last
 *   subscriber leaves. Hard cap of 100 mints (G1 per-channel limit); least recently
 *   requested idle mints are evicted first, active ones are never evicted.
 * - Sleeps (closes the socket) after `idleMs` (15 min) with zero subscribers.
 * - Reconnects with exponential backoff + jitter, re-sending the full mint set.
 * - While the socket is down, subscribers receive REST-polled prices (15s cache)
 *   tagged `source: 'rest'`, so the UI never stalls.
 */

export type PriceTick = {
  mint: string
  usd: number
  change24hPct: number | null
  totalReserveUsd: number | null
  /** Unix ms of the price itself. */
  ts: number
  source: 'ws' | 'rest'
}

export type HubState = 'sleeping' | 'connecting' | 'open' | 'backoff'

/** Minimal socket surface so tests can inject a fake. */
export interface SocketLike {
  readonly readyState: number
  send(data: string): void
  close(): void
  on(event: 'open', cb: () => void): this
  on(event: 'message', cb: (data: WebSocket.RawData) => void): this
  on(event: 'close', cb: (code: number) => void): this
  on(event: 'error', cb: (err: Error) => void): this
  on(event: 'ping', cb: () => void): this
}

export type SocketFactory = (url: string, headers: Record<string, string>) => SocketLike

export type PriceHubOptions = {
  apiKey: string | null
  rest: Pick<CoinGeckoRest, 'tokenPrices'>
  socketFactory?: SocketFactory
  now?: () => number
  idleMs?: number
  maxMints?: number
  restPollMs?: number
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>
  clearTimer?: (t: ReturnType<typeof setTimeout>) => void
  logger?: Pick<Console, 'info' | 'warn'>
}

const CHANNEL_ID = JSON.stringify({ channel: 'OnchainSimpleTokenPrice' })
const OPEN = 1

export class PriceHub {
  private readonly events = new EventEmitter()
  private socket: SocketLike | null = null
  private state: HubState = 'sleeping'
  private refs = new Map<string, number>()
  /** Mints currently set on the socket, in least-recently-requested order. */
  private subscribed = new Map<string, number>()
  private latest = new Map<string, PriceTick>()
  private subscribers = 0
  private idleTimer: ReturnType<typeof setTimeout> | null = null
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private restTimer: ReturnType<typeof setTimeout> | null = null
  private attempts = 0
  private lastMessageAt = 0
  private connectsTotal = 0
  private readonly o: Required<Omit<PriceHubOptions, 'apiKey' | 'rest'>> & Pick<PriceHubOptions, 'apiKey' | 'rest'>

  constructor(opts: PriceHubOptions) {
    this.events.setMaxListeners(0)
    this.o = {
      socketFactory: (url, headers) => new WebSocket(url, { headers }) as unknown as SocketLike,
      now: Date.now,
      idleMs: 15 * 60_000,
      maxMints: 100,
      restPollMs: 15_000,
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (t) => clearTimeout(t),
      logger: console,
      ...opts,
    }
  }

  status() {
    return {
      state: this.state,
      subscribers: this.subscribers,
      mints: this.subscribed.size,
      connectsTotal: this.connectsTotal,
    }
  }

  /** Last known tick per mint (from WS or REST). */
  snapshot(mints: string[]): PriceTick[] {
    return mints.map((m) => this.latest.get(m)).filter((t): t is PriceTick => !!t)
  }

  /**
   * Subscribe to ticks for `mints`. Returns an unsubscribe function.
   * Immediately replays the latest known tick for each mint.
   */
  subscribe(mints: string[], onTick: (t: PriceTick) => void): () => void {
    const wanted = new Set(mints)
    const listener = (t: PriceTick) => {
      if (wanted.has(t.mint)) onTick(t)
    }
    this.events.on('tick', listener)
    this.subscribers++
    this.cancelIdle()

    const added: string[] = []
    for (const m of wanted) {
      const n = (this.refs.get(m) ?? 0) + 1
      this.refs.set(m, n)
      if (n === 1) added.push(m)
      this.touch(m)
    }
    for (const t of this.snapshot([...wanted])) onTick(t)

    this.ensureConnected()
    if (added.length) this.setTokens(added)
    this.scheduleRestPoll(true)

    let done = false
    return () => {
      if (done) return
      done = true
      this.events.off('tick', listener)
      this.subscribers--
      const removed: string[] = []
      for (const m of wanted) {
        const n = (this.refs.get(m) ?? 1) - 1
        if (n <= 0) {
          this.refs.delete(m)
          removed.push(m)
        } else this.refs.set(m, n)
      }
      if (removed.length) this.unsetTokens(removed)
      if (this.subscribers === 0) this.scheduleIdle()
    }
  }

  /** Closes everything (tests / shutdown). */
  shutdown() {
    for (const t of [this.idleTimer, this.reconnectTimer, this.restTimer]) if (t) this.o.clearTimer(t)
    this.idleTimer = this.reconnectTimer = this.restTimer = null
    this.closeSocket('sleeping')
  }

  // ---------------- socket lifecycle ----------------

  private ensureConnected() {
    if (this.state !== 'sleeping' || !this.o.apiKey) return
    this.connect()
  }

  private connect() {
    this.state = 'connecting'
    this.connectsTotal++
    // Key as header (not query string) so it never lands in URL logs.
    const s = this.o.socketFactory(COINGECKO_WS_URL, { [COINGECKO_PRO_KEY_HEADER]: this.o.apiKey! })
    this.socket = s
    s.on('open', () => {
      if (this.socket !== s) return
      this.state = 'open'
      this.attempts = 0
      this.lastMessageAt = this.o.now()
      s.send(JSON.stringify({ command: 'subscribe', identifier: CHANNEL_ID }))
      this.subscribed.clear()
      const mints = [...this.refs.keys()]
      if (mints.length) this.setTokens(mints)
      this.o.logger.info(`[pricehub] connected, ${mints.length} mints`)
    })
    s.on('message', (data) => {
      this.lastMessageAt = this.o.now()
      this.onMessage(data.toString())
    })
    // ws answers protocol-level pings with pongs automatically; count them as liveness too.
    s.on('ping', () => (this.lastMessageAt = this.o.now()))
    s.on('error', (err) => this.o.logger.warn(`[pricehub] socket error: ${err.message}`))
    s.on('close', (code) => {
      if (this.socket !== s) return
      this.socket = null
      this.subscribed.clear()
      if (this.subscribers > 0) {
        this.state = 'backoff'
        const delay = Math.min(30_000, 1000 * 2 ** this.attempts) * (0.75 + Math.random() * 0.5)
        this.attempts++
        this.o.logger.warn(`[pricehub] closed (${code}); reconnecting in ${Math.round(delay)}ms`)
        this.reconnectTimer = this.o.setTimer(() => {
          this.reconnectTimer = null
          if (this.subscribers > 0) this.connect()
          else this.state = 'sleeping'
        }, delay)
        this.scheduleRestPoll(true)
      } else {
        this.state = 'sleeping'
      }
    })
  }

  private closeSocket(next: HubState) {
    const s = this.socket
    this.socket = null
    this.subscribed.clear()
    this.state = next
    if (s) {
      try {
        s.close()
      } catch {
        /* already closed */
      }
    }
  }

  private onMessage(raw: string) {
    let msg: Record<string, unknown>
    try {
      msg = JSON.parse(raw) as Record<string, unknown>
    } catch {
      return
    }
    if (msg.c !== 'G1' || msg.n !== 'solana' || typeof msg.ta !== 'string' || typeof msg.p !== 'number') return
    const tick: PriceTick = {
      mint: msg.ta,
      usd: msg.p,
      change24hPct: typeof msg.pp === 'number' ? msg.pp : null,
      totalReserveUsd: typeof msg.tr === 'number' ? msg.tr : null,
      ts: typeof msg.t === 'number' ? msg.t * 1000 : this.o.now(),
      source: 'ws',
    }
    this.emit(tick)
  }

  private emit(tick: PriceTick) {
    const prev = this.latest.get(tick.mint)
    if (prev && prev.source === 'ws' && tick.source === 'rest' && this.o.now() - prev.ts < this.o.restPollMs) return
    this.latest.set(tick.mint, tick)
    this.events.emit('tick', tick)
  }

  // ---------------- token set management ----------------

  private touch(mint: string) {
    if (this.subscribed.has(mint)) {
      this.subscribed.delete(mint)
      this.subscribed.set(mint, this.o.now())
    }
  }

  private setTokens(mints: string[]) {
    if (!this.socket || this.socket.readyState !== OPEN) return
    const fresh = mints.filter((m) => !this.subscribed.has(m))
    if (!fresh.length) return
    // Make room: evict idle (refcount 0) mints first; never exceed the channel cap.
    const room = this.o.maxMints - this.subscribed.size
    if (fresh.length > room) {
      const evictable = [...this.subscribed.keys()].filter((m) => !this.refs.has(m))
      const evict = evictable.slice(0, fresh.length - room)
      if (evict.length) this.unsetTokens(evict, true)
    }
    const allowed = fresh.slice(0, Math.max(0, this.o.maxMints - this.subscribed.size))
    if (allowed.length < fresh.length) {
      this.o.logger.warn(`[pricehub] mint cap reached; ${fresh.length - allowed.length} mints served by REST only`)
    }
    if (!allowed.length) return
    this.sendTokens(allowed, 'set_tokens')
    for (const m of allowed) this.subscribed.set(m, this.o.now())
  }

  private unsetTokens(mints: string[], force = false) {
    const on = mints.filter((m) => this.subscribed.has(m) && (force || !this.refs.has(m)))
    if (!on.length) return
    if (this.socket && this.socket.readyState === OPEN) this.sendTokens(on, 'unset_tokens')
    for (const m of on) this.subscribed.delete(m)
  }

  private sendTokens(mints: string[], action: 'set_tokens' | 'unset_tokens') {
    this.socket!.send(
      JSON.stringify({
        command: 'message',
        identifier: CHANNEL_ID,
        data: JSON.stringify({ 'network_id:token_addresses': mints.map((m) => `solana:${m}`), action }),
      }),
    )
  }

  // ---------------- idle sleep + REST fallback ----------------

  private scheduleIdle() {
    this.cancelIdle()
    this.idleTimer = this.o.setTimer(() => {
      this.idleTimer = null
      if (this.subscribers === 0) {
        this.o.logger.info('[pricehub] idle — closing CoinGecko socket')
        this.closeSocket('sleeping')
      }
    }, this.o.idleMs)
  }

  private cancelIdle() {
    if (this.idleTimer) this.o.clearTimer(this.idleTimer)
    this.idleTimer = null
  }

  /** REST-polls prices for subscribed mints while the socket is not open. */
  private scheduleRestPoll(immediate = false) {
    if (this.restTimer || this.subscribers === 0) return
    const run = async () => {
      this.restTimer = null
      if (this.subscribers === 0) return
      // Watchdog: CoinGecko pings every 10s; 45s of silence means a dead socket.
      if (this.state === 'open' && this.o.now() - this.lastMessageAt > 45_000 && this.socket) {
        this.o.logger.warn('[pricehub] socket silent for 45s; reconnecting')
        try {
          this.socket.close()
        } catch {
          /* ignore */
        }
      }
      const needRest = this.state !== 'open' || !this.o.apiKey
      const mints = [...this.refs.keys()].filter((m) => needRest || !this.subscribed.has(m))
      if (mints.length) {
        try {
          const prices = await this.o.rest.tokenPrices(mints)
          for (const [mint, usd] of prices) {
            if (typeof usd === 'number') {
              this.emit({ mint, usd, change24hPct: null, totalReserveUsd: null, ts: this.o.now(), source: 'rest' })
            }
          }
        } catch (e) {
          this.o.logger.warn(`[pricehub] REST fallback failed: ${(e as Error).message}`)
        }
      }
      this.scheduleRestPoll()
    }
    this.restTimer = this.o.setTimer(() => void run(), immediate ? 0 : this.o.restPollMs)
  }
}
