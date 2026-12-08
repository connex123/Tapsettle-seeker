import { describe, expect, it } from 'vitest'

import { NATIVE_SOL_ID, SKR_MINT, WSOL_MINT } from '../src/constants.js'
import { CoinGeckoRest, QuotaGuardError, UpstreamError } from '../src/services/coingeckoRest.js'
import { FAKE_SKR, JUP, PAYER, UNKNOWN_MINT, coingeckoFixtureRoutes, fakeFetch, json, testDeps } from './helpers.js'

describe('CoinGeckoRest (recorded fixtures)', () => {
  it('normalizes wallet balances, including native SOL and unpriced NFTs', async () => {
    const { deps, calls } = testDeps()
    const h = await deps.coingecko.walletBalances(PAYER)
    expect(calls[0]!.url.host).toBe('pro-api.coingecko.com')
    expect(calls[0]!.url.searchParams.get('networks')).toBe('solana')
    expect(calls[0]!.headers['x-cg-pro-api-key']).toBe('CG-test-key')
    const sol = h.find((x) => x.isNativeSol)!
    expect(sol.mint).toBe(NATIVE_SOL_ID)
    expect(sol.priceUsd).toBeGreaterThan(0)
    const nft = h.find((x) => x.mint.startsWith('5mXbkqKz'))!
    expect(nft.valueUsd).toBeNull()
    expect(h.filter((x) => x.symbol === 'SKR').map((x) => x.mint).sort()).toEqual([FAKE_SKR, SKR_MINT].sort())
  })

  it('caches balances for 30s (one upstream call for repeated reads)', async () => {
    const { deps, calls } = testDeps()
    await deps.coingecko.walletBalances(PAYER)
    await deps.coingecko.walletBalances(PAYER)
    expect(calls.filter((c) => c.url.pathname.includes('/balances'))).toHaveLength(1)
  })

  it('maps PnL by mint, SOL under wSOL', async () => {
    const { deps } = testDeps()
    const pnl = await deps.coingecko.walletPnl(PAYER)
    expect(pnl.get(WSOL_MINT)?.averageBuyPriceUsd).toBeGreaterThan(0)
    expect(pnl.get('rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof')?.unrealizedPnlUsd).toBeLessThan(0)
  })

  it('reads token safety info and returns null for unknown mints', async () => {
    const { deps } = testDeps()
    const jup = await deps.coingecko.tokenInfo(JUP)
    expect(jup).toMatchObject({ gtVerified: true, isHoneypot: false, hasFreezeAuthority: false })
    expect(jup!.gtScore).toBeGreaterThan(80)
    const fake = await deps.coingecko.tokenInfo(FAKE_SKR)
    expect(fake!.gtScore).toBeLessThan(50)
    expect(await deps.coingecko.tokenInfo(UNKNOWN_MINT)).toBeNull()
  })

  it('reads top pools sorted by reserve', async () => {
    const { deps } = testDeps()
    const jup = await deps.coingecko.tokenTopPools(JUP)
    expect(jup!.topPoolReserveUsd).toBeGreaterThan(1_000_000)
    const fake = await deps.coingecko.tokenTopPools(FAKE_SKR)
    expect(fake!.topPools).toHaveLength(0)
    expect(fake!.topPoolReserveUsd).toBeNull()
  })

  it('batch-prices mints: priced, known-unpriced (null) and unknown (absent); caches per mint', async () => {
    const { deps, calls } = testDeps()
    const p = await deps.coingecko.tokenPrices([JUP, FAKE_SKR, UNKNOWN_MINT, JUP])
    expect(p.get(JUP)).toBeCloseTo(0.4127)
    expect(p.has(FAKE_SKR) && p.get(FAKE_SKR)).toBeNull()
    expect(p.has(UNKNOWN_MINT)).toBe(false)
    await deps.coingecko.tokenPrices([JUP, UNKNOWN_MINT])
    expect(calls.filter((c) => c.url.pathname.includes('/token_price/'))).toHaveLength(1)
  })

  it('returns FX rates for all 8 fiats', async () => {
    const { deps } = testDeps()
    const fx = await deps.coingecko.fxRates()
    expect(fx.usdc.NGN).toBe(1367.23)
    expect(Object.keys(fx.sol)).toHaveLength(8)
  })

  it('backs off after a 429 and enforces the hourly call budget', async () => {
    const ff = fakeFetch([(u) => (u.pathname.endsWith('/simple/price') ? json(429, {}, { 'retry-after': '60' }) : undefined)])
    const cg = new CoinGeckoRest({ apiKey: 'k', fetch: ff.impl })
    await expect(cg.fxRates()).rejects.toBeInstanceOf(UpstreamError)
    await expect(cg.fxRates()).rejects.toBeInstanceOf(QuotaGuardError)
    expect(ff.calls).toHaveLength(1)

    const ff2 = fakeFetch(coingeckoFixtureRoutes)
    const tiny = new CoinGeckoRest({ apiKey: 'k', fetch: ff2.impl, maxCallsPerHour: 1 })
    await tiny.fxRates()
    await expect(tiny.walletBalances(PAYER)).rejects.toBeInstanceOf(QuotaGuardError)
  })

  it('refuses to call upstream without a key', async () => {
    const cg = new CoinGeckoRest({ apiKey: null })
    await expect(cg.fxRates()).rejects.toThrow('not configured')
  })
})
