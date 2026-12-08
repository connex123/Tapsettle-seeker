/**
 * In-memory TTL cache with stale-while-revalidate and in-flight de-duplication.
 *
 * - fresh (age < ttl): served from memory, no upstream call
 * - stale (ttl <= age < ttl + swr): served immediately, one background refresh
 * - expired: callers await one shared load; if it fails and any old value exists
 *   (age < ttl + maxStale), the old value is served instead of an error
 *
 * Keeps the shared CoinGecko quota safe: N concurrent requests for the same key
 * produce at most one upstream call.
 */
export type CacheOptions = {
  /** How long a value counts as fresh. */
  ttlMs: number
  /** Extra window where a stale value is served while refreshing in the background. Default = ttlMs. */
  swrMs?: number
  /** On load failure, serve a previous value up to this age past ttl. Default 10 min. */
  maxStaleOnErrorMs?: number
}

type Entry = { value: unknown; storedAt: number }

export type CacheStats = { hits: number; staleHits: number; misses: number; errorsServedStale: number; size: number }

export class TtlCache {
  private entries = new Map<string, Entry>()
  private inflight = new Map<string, Promise<unknown>>()
  private stats = { hits: 0, staleHits: 0, misses: 0, errorsServedStale: 0 }

  constructor(
    private readonly now: () => number = Date.now,
    private readonly maxEntries = 5_000,
  ) {}

  async getOrLoad<T>(key: string, opts: CacheOptions, load: () => Promise<T>): Promise<T> {
    const swr = opts.swrMs ?? opts.ttlMs
    const maxStale = opts.maxStaleOnErrorMs ?? 10 * 60_000
    const entry = this.entries.get(key)
    const age = entry ? this.now() - entry.storedAt : Infinity

    if (entry && age < opts.ttlMs) {
      this.stats.hits++
      return entry.value as T
    }
    if (entry && age < opts.ttlMs + swr) {
      this.stats.staleHits++
      void this.loadShared(key, load).catch(() => undefined)
      return entry.value as T
    }

    this.stats.misses++
    try {
      return await this.loadShared(key, load)
    } catch (error) {
      if (entry && age < opts.ttlMs + maxStale) {
        this.stats.errorsServedStale++
        return entry.value as T
      }
      throw error
    }
  }

  /** Read without loading (used by fallbacks). */
  peek<T>(key: string): { value: T; ageMs: number } | undefined {
    const e = this.entries.get(key)
    return e ? { value: e.value as T, ageMs: this.now() - e.storedAt } : undefined
  }

  set(key: string, value: unknown) {
    if (this.entries.size >= this.maxEntries && !this.entries.has(key)) {
      // Evict the oldest insertion (Map preserves insertion order).
      const oldest = this.entries.keys().next().value
      if (oldest !== undefined) this.entries.delete(oldest)
    }
    this.entries.delete(key)
    this.entries.set(key, { value, storedAt: this.now() })
  }

  getStats(): CacheStats {
    return { ...this.stats, size: this.entries.size }
  }

  private loadShared<T>(key: string, load: () => Promise<T>): Promise<T> {
    const existing = this.inflight.get(key)
    if (existing) return existing as Promise<T>
    const p = load()
      .then((value) => {
        this.set(key, value)
        return value
      })
      .finally(() => this.inflight.delete(key))
    this.inflight.set(key, p)
    return p
  }
}
