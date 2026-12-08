import { describe, expect, it } from 'vitest'

import { createApp } from '../src/app.js'
import { SKR_MINT, USDC_MINT, USDT_MINT, WSOL_MINT } from '../src/constants.js'
import type { TokenInfo } from '../src/services/coingeckoRest.js'
import { classifyBurn, type BurnInput } from '../src/services/tokenClassifier.js'
import { FAKE_SKR, JUP, UNKNOWN_MINT, testDeps } from './helpers.js'

const DUST = 'DustMint1111111111111111111111111111111111'

const info = (over: Partial<TokenInfo> = {}): TokenInfo => ({
  mint: DUST,
  name: 'Rug',
  symbol: 'RUG',
  decimals: 6,
  imageUrl: null,
  coingeckoId: null,
  gtScore: 20,
  gtVerified: false,
  isHoneypot: false,
  hasMintAuthority: null,
  hasFreezeAuthority: null,
  holdersCount: 40,
  ...over,
})

const base = (over: Partial<BurnInput> = {}): BurnInput => ({
  mint: DUST,
  uiAmount: 1000,
  recoverableRentUsd: 0.09,
  symbol: 'RUG',
  priceUsd: 0.000001, // $0.001 total
  info: info(),
  topPoolReserveUsd: 120,
  ...over,
})

describe('Burn Safety Oracle — classifyBurn', () => {
  it('SAFE_TO_BURN: recognized, < $0.10, < half the rent, dead pool', () => {
    expect(classifyBurn(base()).verdict).toBe('SAFE_TO_BURN')
  })

  it('SAFE_TO_BURN: dead by low gt_score even with no pool data', () => {
    expect(classifyBurn(base({ topPoolReserveUsd: null, info: info({ gtScore: 10 }) })).verdict).toBe('SAFE_TO_BURN')
  })

  it('SAFE_TO_BURN: known but unpriced (price null) counts as $0', () => {
    const r = classifyBurn(base({ priceUsd: null }))
    expect(r.verdict).toBe('SAFE_TO_BURN')
    expect(r.balanceUsd).toBe(0)
  })

  it('UNINDEXED_MANUAL_ONLY: CoinGecko has no record at all', () => {
    const r = classifyBurn(base({ info: null, priceUsd: undefined, topPoolReserveUsd: null }))
    expect(r.verdict).toBe('UNINDEXED_MANUAL_ONLY')
    expect(r.reason).toMatch(/verify manually/i)
  })

  it('PROTECTED: worth $0.10 or more', () => {
    expect(classifyBurn(base({ priceUsd: 0.0001 })).verdict).toBe('PROTECTED_DO_NOT_BURN') // $0.10
  })

  it('PROTECTED: live market (top pool >= $5,000)', () => {
    expect(classifyBurn(base({ topPoolReserveUsd: 5_000, info: info({ gtScore: 10 }) })).verdict).toBe('PROTECTED_DO_NOT_BURN')
  })

  it('PROTECTED: worth at least half the recoverable rent', () => {
    expect(classifyBurn(base({ priceUsd: 0.00005, recoverableRentUsd: 0.09 })).verdict).toBe('PROTECTED_DO_NOT_BURN') // $0.05 >= 0.045
  })

  it('a pool under $5,000 counts as dead even with a healthy gt_score (brief: pool < 5k OR score < 35)', () => {
    expect(classifyBurn(base({ topPoolReserveUsd: 4_000, info: info({ gtScore: 70 }) })).verdict).toBe('SAFE_TO_BURN') // pool < 5k is dead
    expect(classifyBurn(base({ topPoolReserveUsd: null, info: info({ gtScore: 70 }) })).verdict).toBe('SAFE_TO_BURN')
  })

  it.each([USDC_MINT, SKR_MINT, WSOL_MINT, USDT_MINT])('PROTECTED: core mint %s is never burnable, even as dust', (mint) => {
    expect(classifyBurn(base({ mint, priceUsd: 0, info: info({ gtScore: 0 }), topPoolReserveUsd: 0 })).verdict).toBe('PROTECTED_DO_NOT_BURN')
  })

  it('a fake copy of a core token at another mint is not protected', () => {
    expect(classifyBurn(base({ symbol: 'USDC' })).verdict).toBe('SAFE_TO_BURN')
  })
})

describe('POST /api/shortfall/evaluate-burn-candidates (recorded CoinGecko data)', () => {
  it('classifies real tokens: JUP protected, fake SKR burnable dust, unknown mint manual-only', async () => {
    const { deps } = testDeps()
    const res = await createApp(deps.config, deps).request('/api/shortfall/evaluate-burn-candidates', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        candidates: [
          { mint: JUP, uiAmount: 0.01, recoverableRentUsd: 0.09 },
          { mint: FAKE_SKR, uiAmount: 5, recoverableRentUsd: 0.09, symbol: 'SKR' },
          { mint: UNKNOWN_MINT, uiAmount: 1, recoverableRentUsd: 0.09 },
        ],
      }),
    })
    expect(res.status).toBe(200)
    const { results, attribution } = await res.json()
    const by = Object.fromEntries(results.map((r: { mint: string; verdict: string }) => [r.mint, r.verdict]))
    expect(by[JUP]).toBe('PROTECTED_DO_NOT_BURN') // $1M+ pools
    expect(by[FAKE_SKR]).toBe('SAFE_TO_BURN') // gt 42.9 but no pools, unpriced
    expect(by[UNKNOWN_MINT]).toBe('UNINDEXED_MANUAL_ONLY')
    expect(attribution).toMatch(/CoinGecko/)
  })

  it('never marks a token burnable when its safety lookup fails', async () => {
    const { deps } = testDeps({}, [
      (u) =>
        u.pathname.includes('/token_price/')
          ? { status: 200, body: { data: { attributes: { token_prices: {} } } } }
          : { status: 500, body: {} },
    ])
    const res = await createApp(deps.config, deps).request('/api/shortfall/evaluate-burn-candidates', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ candidates: [{ mint: FAKE_SKR, uiAmount: 5, recoverableRentUsd: 0.09 }] }),
    })
    const { results } = await res.json()
    expect(results[0].verdict).toBe('PROTECTED_DO_NOT_BURN')
  })

  it('validates input: bad mint, too many candidates', async () => {
    const { deps } = testDeps()
    const app = createApp(deps.config, deps)
    const post = (body: unknown) =>
      app.request('/api/shortfall/evaluate-burn-candidates', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    expect((await post({ candidates: [{ mint: 'nope', uiAmount: 1, recoverableRentUsd: 0 }] })).status).toBe(400)
    expect((await post({ candidates: Array(21).fill({ mint: JUP, uiAmount: 1, recoverableRentUsd: 0 }) })).status).toBe(400)
  })
})
