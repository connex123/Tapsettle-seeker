import { describe, expect, it } from 'vitest'

import { createApp } from '../src/app.js'
import { NATIVE_SOL_ID, SKR_MINT, USDC_MINT } from '../src/constants.js'
import type { Holding, TokenInfo } from '../src/services/coingeckoRest.js'
import { classifyHolding, isImpostor, pnlPercent } from '../src/services/tokenClassifier.js'
import { FAKE_SKR, JUP, PAYER, testDeps } from './helpers.js'

const holding = (over: Partial<Holding> = {}): Holding => ({
  mint: JUP,
  isNativeSol: false,
  tokenType: 'spl',
  name: 'Jupiter',
  symbol: 'JUP',
  decimals: 6,
  coingeckoId: 'jupiter-exchange-solana',
  balanceRaw: '100000000',
  balance: 100,
  priceUsd: 0.5,
  valueUsd: 50,
  change24hPct: null,
  totalReserveUsd: 2_000_000,
  ...over,
})
const goodInfo = { gtScore: 89.6, isHoneypot: false, symbol: 'JUP', name: 'Jupiter', imageUrl: null } as TokenInfo

describe('classifyHolding', () => {
  it('profit bucket when up more than 3% with deep liquidity and a good score', () => {
    const t = classifyHolding({
      holding: holding(),
      pnl: { mint: JUP, unrealizedPnlUsd: 11.95, realizedPnlUsd: 0, averageBuyPriceUsd: 0.3805 },
      info: goodInfo,
      targetUsd: 12,
      settlementMint: USDC_MINT,
    })!
    expect(t.bucket).toBe('profit')
    expect(t.pnlPct).toBeCloseTo(31.4, 1)
    expect(t.headline).toBe('Up +31.4% · Pay from profits · Deep liquidity')
    expect(t.coversTarget).toBe(true)
    expect(t.profitRatio).toBeCloseTo(11.95 / 50)
  })

  it('ready (not profit) at +3% or less, or with no cost basis', () => {
    const up2 = classifyHolding({ holding: holding(), pnl: { mint: JUP, unrealizedPnlUsd: 1, realizedPnlUsd: 0, averageBuyPriceUsd: 0.49 }, info: goodInfo, targetUsd: null, settlementMint: USDC_MINT })!
    expect(up2.bucket).toBe('ready')
    const noPnl = classifyHolding({ holding: holding(), pnl: undefined, info: goodInfo, targetUsd: null, settlementMint: USDC_MINT })!
    expect(noPnl.bucket).toBe('ready')
    expect(noPnl.pnlPct).toBeNull()
  })

  it.each([
    ['illiquid', { totalReserveUsd: 24_999 }, goodInfo],
    ['low_trust', {}, { ...goodInfo, gtScore: 49 }],
    ['honeypot', {}, { ...goodInfo, isHoneypot: true }],
    ['unverified', {}, null],
  ] as const)('blocked: %s', (reason, over, info) => {
    const t = classifyHolding({ holding: holding(over), pnl: undefined, info, targetUsd: null, settlementMint: USDC_MINT })!
    expect(t.bucket).toBe('blocked')
    expect(t.blockReason).toBe(reason)
  })

  it('blocks impostors that reuse a protected symbol at another mint', () => {
    expect(isImpostor({ symbol: 'SKR', mint: FAKE_SKR })).toBe(true)
    expect(isImpostor({ symbol: 'SKR', mint: SKR_MINT })).toBe(false)
    expect(isImpostor({ symbol: 'usdc', mint: JUP })).toBe(true)
    const t = classifyHolding({ holding: holding({ mint: FAKE_SKR, symbol: 'SKR' }), pnl: undefined, info: goodInfo, targetUsd: null, settlementMint: USDC_MINT })!
    expect(t.blockReason).toBe('impostor')
  })

  it('hides dust under $0.50 and unpriced tokens from the picker', () => {
    expect(classifyHolding({ holding: holding({ valueUsd: 0.49 }), pnl: undefined, info: goodInfo, targetUsd: null, settlementMint: USDC_MINT })).toBeNull()
    expect(classifyHolding({ holding: holding({ valueUsd: null, priceUsd: null }), pnl: undefined, info: goodInfo, targetUsd: null, settlementMint: USDC_MINT })).toBeNull()
  })

  it('keeps a 0.005 SOL gas reserve out of what SOL can pay', () => {
    const sol = holding({ mint: NATIVE_SOL_ID, isNativeSol: true, symbol: 'SOL', decimals: 9, balance: 0.1, priceUsd: 60, valueUsd: 6 })
    const t = classifyHolding({ holding: sol, pnl: undefined, info: undefined, targetUsd: 5.8, settlementMint: USDC_MINT })!
    expect(t.spendableUsd).toBeCloseTo(5.7)
    expect(t.coversTarget).toBe(false)
    expect(t.bucket).toBe('ready') // core assets skip liquidity/score checks
  })

  it('the settlement asset pays directly with no swap buffer', () => {
    const usdc = holding({ mint: USDC_MINT, symbol: 'USDC', balance: 12, priceUsd: 1, valueUsd: 12 })
    const t = classifyHolding({ holding: usdc, pnl: undefined, info: undefined, targetUsd: 12, settlementMint: USDC_MINT })!
    expect(t.isSettlementAsset).toBe(true)
    expect(t.coversTarget).toBe(true)
    expect(t.headline).toBe('Pays directly · No swap needed')
  })

  it('pnlPercent needs a positive cost basis', () => {
    expect(pnlPercent(1.2, 1)).toBeCloseTo(20)
    expect(pnlPercent(1, 0)).toBeNull()
    expect(pnlPercent(null, 1)).toBeNull()
  })
})

describe('GET /api/wallet/:address/payable-tokens (recorded CoinGecko data)', () => {
  it('buckets a real wallet: USDC first, SOL ready, fake SKR blocked, dust counted', async () => {
    const { deps } = testDeps()
    const res = await createApp(deps.config, deps).request(`/api/wallet/${PAYER}/payable-tokens?targetUsd=5&settlementMint=${USDC_MINT}`)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.attribution).toBe('Market & safety data powered by CoinGecko')
    expect(body.pnlAvailable).toBe(true)
    expect(body.buckets.ready[0].mint).toBe(USDC_MINT)
    expect(body.buckets.ready[0].coversTarget).toBe(true)
    expect(body.buckets.ready.map((t: { symbol: string }) => t.symbol)).toContain('SOL')
    const fake = body.buckets.blocked.find((t: { mint: string }) => t.mint === FAKE_SKR)
    expect(fake.blockReason).toBe('impostor')
    expect(body.dustCount).toBeGreaterThan(0)
  })

  it('whole-wallet view (no bill) lists small holdings the checkout picker hides', async () => {
    const { deps } = testDeps()
    const app = createApp(deps.config, deps)
    const all = (o: { buckets: Record<string, { mint: string; valueUsd: number }[]> }) => Object.values(o.buckets).flat()
    const checkout = await (await app.request(`/api/wallet/${PAYER}/payable-tokens?targetUsd=5&settlementMint=${USDC_MINT}`)).json()
    const wallet = await (await app.request(`/api/wallet/${PAYER}/payable-tokens?settlementMint=${USDC_MINT}`)).json()
    const small = all(wallet).filter((t) => t.valueUsd < 0.5)
    expect(small.length).toBeGreaterThan(0)
    expect(all(checkout).some((t) => t.valueUsd < 0.5)).toBe(false)
    expect(wallet.dustCount).toBeLessThan(checkout.dustCount)
  })

  it('still works when PnL is unavailable', async () => {
    const { deps } = testDeps()
    deps.coingecko.walletPnl = async () => {
      throw new Error('pnl down')
    }
    const res = await createApp(deps.config, deps).request(`/api/wallet/${PAYER}/payable-tokens`)
    const body = await res.json()
    expect(body.pnlAvailable).toBe(false)
    expect(body.buckets.profit).toHaveLength(0)
    expect(body.buckets.ready.length).toBeGreaterThan(0)
  })

  it('rejects invalid addresses and settlement mints', async () => {
    const { deps } = testDeps()
    const app = createApp(deps.config, deps)
    expect((await app.request('/api/wallet/not-an-address/payable-tokens')).status).toBe(400)
    expect((await app.request(`/api/wallet/${PAYER}/payable-tokens?settlementMint=${JUP}`)).status).toBe(400)
  })
})
