import { describe, expect, it, vi } from 'vitest'

import { TtlCache } from '../src/services/cache.js'

function clock(start = 0) {
  let t = start
  return { now: () => t, advance: (ms: number) => (t += ms) }
}

describe('TtlCache', () => {
  it('serves fresh values without reloading', async () => {
    const c = clock()
    const cache = new TtlCache(c.now)
    const load = vi.fn(async () => 1)
    await cache.getOrLoad('k', { ttlMs: 1000 }, load)
    c.advance(999)
    expect(await cache.getOrLoad('k', { ttlMs: 1000 }, load)).toBe(1)
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('serves stale while refreshing once in the background', async () => {
    const c = clock()
    const cache = new TtlCache(c.now)
    let v = 1
    const load = vi.fn(async () => v)
    await cache.getOrLoad('k', { ttlMs: 1000 }, load)
    v = 2
    c.advance(1500)
    expect(await cache.getOrLoad('k', { ttlMs: 1000 }, load)).toBe(1) // stale served
    await new Promise((r) => setTimeout(r, 0))
    expect(await cache.getOrLoad('k', { ttlMs: 1000 }, load)).toBe(2) // refreshed
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('de-duplicates concurrent loads into one upstream call', async () => {
    const cache = new TtlCache()
    let resolve!: (v: number) => void
    const load = vi.fn(() => new Promise<number>((r) => (resolve = r)))
    const all = Promise.all([1, 2, 3, 4, 5].map(() => cache.getOrLoad('k', { ttlMs: 1000 }, load)))
    resolve(7)
    expect(await all).toEqual([7, 7, 7, 7, 7])
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('serves an old value when a reload fails, and throws when there is none', async () => {
    const c = clock()
    const cache = new TtlCache(c.now)
    await cache.getOrLoad('k', { ttlMs: 1000 }, async () => 'old')
    c.advance(5000)
    expect(await cache.getOrLoad('k', { ttlMs: 1000, swrMs: 0 }, async () => Promise.reject(new Error('down')))).toBe('old')
    await expect(cache.getOrLoad('other', { ttlMs: 1000 }, async () => Promise.reject(new Error('down')))).rejects.toThrow('down')
    expect(cache.getStats().errorsServedStale).toBe(1)
  })

  it('evicts the oldest entry when full', async () => {
    const cache = new TtlCache(Date.now, 2)
    cache.set('a', 1)
    cache.set('b', 2)
    cache.set('c', 3)
    expect(cache.peek('a')).toBeUndefined()
    expect(cache.peek('c')?.value).toBe(3)
  })
})
