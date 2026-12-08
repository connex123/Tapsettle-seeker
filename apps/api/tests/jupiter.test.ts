import { describe, expect, it } from 'vitest'

import { USDC_MINT, WSOL_MINT } from '../src/constants.js'
import { JupiterV2 } from '../src/services/jupiterV2.js'
import { HttpError } from '../src/util/validate.js'
import { fakeFetch, json } from './helpers.js'

const TAKER = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
const MERCHANT = 'US517G5965aydkZ46HS38QLi7UQiSojurfbQfKCELFx'

/** A Jupiter that quotes `rate` output atoms per input atom, with `slipBps` taken off for minOut. */
function market(rate: number, slipBps = 50, extra: Record<string, unknown> = {}) {
  return (u: URL) => {
    if (!u.pathname.endsWith('/order')) return undefined
    const amount = BigInt(u.searchParams.get('amount')!)
    const out = BigInt(Math.floor(Number(amount) * rate))
    const min = (out * BigInt(10_000 - slipBps)) / 10_000n
    return json(200, {
      requestId: `req-${amount}`,
      inputMint: u.searchParams.get('inputMint'),
      outputMint: u.searchParams.get('outputMint'),
      inAmount: amount.toString(),
      outAmount: out.toString(),
      otherAmountThreshold: min.toString(),
      slippageBps: slipBps,
      priceImpactPct: '0.001',
      transaction: 'AQID',
      gasless: false,
      router: 'metis',
      taker: u.searchParams.get('taker'),
      expireAt: '1800000030',
      ...extra,
    })
  }
}

const lockParams = {
  inputMint: WSOL_MINT,
  outputMint: USDC_MINT,
  targetOut: 10_950_000n, // 10.95 USDC
  taker: TAKER,
  receiver: MERCHANT,
  inDecimals: 9,
  outDecimals: 6,
  inPriceUsd: 59.07,
  outPriceUsd: 1,
}

const jup = (ff: ReturnType<typeof fakeFetch>, apiKey: string | null = null) =>
  new JupiterV2({ apiKey, fetch: ff.impl, sleep: async () => {}, minIntervalMs: 0 })

describe('JupiterV2.lockExactOut', () => {
  it('lands the guaranteed output on the bill with a small overshoot', async () => {
    // Real market is 1% worse than CoinGecko spot: first guess is short, second covers it.
    const ff = fakeFetch([market((59.07 * 0.99) / 1000)])
    const r = await jup(ff).lockExactOut(lockParams)
    expect(r.order.minOut).toBeGreaterThanOrEqual(lockParams.targetOut)
    expect(r.overshootBps).toBeLessThanOrEqual(60)
    expect(r.attempts).toBeGreaterThanOrEqual(2)
    const q = ff.calls[0]!.url.searchParams
    expect(q.get('receiver')).toBe(MERCHANT)
    expect(q.get('taker')).toBe(TAKER)
    expect(ff.calls[0]!.url.origin + ff.calls[0]!.url.pathname).toBe('https://api.jup.ag/swap/v2/order')
  })

  it('refines downward when the first quote overshoots a lot (RFQ, zero slippage)', async () => {
    const ff = fakeFetch([market((59.07 * 1.01) / 1000, 0)])
    const r = await jup(ff).lockExactOut(lockParams)
    expect(r.order.minOut).toBeGreaterThanOrEqual(lockParams.targetOut)
    expect(r.overshootBps).toBeLessThanOrEqual(60)
    expect(r.attempts).toBe(2)
  })

  it('keeps the best covering quote and fails honestly when the price keeps running', async () => {
    let n = 0
    const ff = fakeFetch([(u) => market((59.07 * (0.9 - 0.05 * n++)) / 1000)(u)])
    await expect(jup(ff).lockExactOut(lockParams)).rejects.toMatchObject({ status: 409, code: 'price_moved' })
    expect(ff.calls).toHaveLength(3)
  })

  it.each([
    [1, 'insufficient_funds'],
    [2, 'insufficient_sol'],
    [3, 'below_gasless_minimum'],
  ])('maps Jupiter errorCode %i to %s', async (errorCode, code) => {
    const ff = fakeFetch([market(0.06, 50, { errorCode, errorMessage: 'x', transaction: null })])
    await expect(jup(ff).lockExactOut(lockParams)).rejects.toMatchObject({ status: 422, code })
  })

  it('rejects a quote for different mints or a different taker', async () => {
    const ff = fakeFetch([market(0.06, 50, { outputMint: WSOL_MINT })])
    await expect(jup(ff).lockExactOut(lockParams)).rejects.toMatchObject({ code: 'swap_mismatch' })
    const ff2 = fakeFetch([market(0.06, 50, { taker: MERCHANT })])
    await expect(jup(ff2).lockExactOut(lockParams)).rejects.toMatchObject({ code: 'swap_mismatch' })
  })

  it('passes the referral fee only when asked', async () => {
    const ff = fakeFetch([market(0.06)])
    await jup(ff).lockExactOut({ ...lockParams, referralAccount: TAKER, referralFeeBps: 50 })
    expect(ff.calls[0]!.url.searchParams.get('referralFee')).toBe('50')
    const ff2 = fakeFetch([market(0.06)])
    await jup(ff2).lockExactOut(lockParams)
    expect(ff2.calls[0]!.url.searchParams.has('referralAccount')).toBe(false)
  })
})

describe('JupiterV2 transport', () => {
  it('sends x-api-key only when configured', async () => {
    const ff = fakeFetch([market(0.06)])
    await jup(ff, 'jup-key').order({ inputMint: WSOL_MINT, outputMint: USDC_MINT, amount: 1n, taker: TAKER })
    expect(ff.calls[0]!.headers['x-api-key']).toBe('jup-key')
    const ff2 = fakeFetch([market(0.06)])
    await jup(ff2).order({ inputMint: WSOL_MINT, outputMint: USDC_MINT, amount: 1n, taker: TAKER })
    expect(ff2.calls[0]!.headers['x-api-key']).toBeUndefined()
  })

  it('spaces calls to respect the keyless 0.5 RPS limit', async () => {
    let now = 0
    const waits: number[] = []
    const ff = fakeFetch([market(0.06)])
    const j = new JupiterV2({
      apiKey: null,
      fetch: ff.impl,
      now: () => now,
      sleep: async (ms) => {
        waits.push(ms)
        now += ms
      },
    })
    const p = { inputMint: WSOL_MINT, outputMint: USDC_MINT, amount: 1n, taker: TAKER }
    await Promise.all([j.order(p), j.order(p), j.order(p)])
    expect(waits).toEqual([2_100, 2_100])
  })

  it('retries one 429, then reports busy', async () => {
    let n = 0
    const ff = fakeFetch([(u) => (n++ === 0 ? json(429, {}) : market(0.06)(u))])
    await expect(jup(ff).order({ inputMint: WSOL_MINT, outputMint: USDC_MINT, amount: 1n, taker: TAKER })).resolves.toBeTruthy()
    const ff2 = fakeFetch([() => json(429, {})])
    await expect(jup(ff2).order({ inputMint: WSOL_MINT, outputMint: USDC_MINT, amount: 1n, taker: TAKER })).rejects.toMatchObject({
      status: 503,
      code: 'swap_busy',
    })
  })

  it('maps a 400 to no_route and parses /execute', async () => {
    const ff = fakeFetch([
      () => undefined,
      (u) => (u.pathname.endsWith('/order') ? json(400, { error: 'No routes found' }) : undefined),
      (u) => (u.pathname.endsWith('/execute') ? json(200, { status: 'Success', signature: 'sig1', code: 0, totalInputAmount: '5', totalOutputAmount: '6' }) : undefined),
    ])
    const j = jup(ff)
    const err = await j.order({ inputMint: WSOL_MINT, outputMint: USDC_MINT, amount: 1n, taker: TAKER }).catch((e) => e)
    expect(err).toBeInstanceOf(HttpError)
    expect(err).toMatchObject({ status: 422, code: 'no_route' })
    expect(await j.execute({ requestId: 'r', signedTransaction: 'AQID' })).toEqual({
      status: 'Success',
      signature: 'sig1',
      code: 0,
      error: null,
      totalInputAmount: '5',
      totalOutputAmount: '6',
    })
  })

  it('parses the recorded live RFQ order', async () => {
    const { fixtureJupiter } = await import('./helpers.js')
    const body = fixtureJupiter('order-rfq')
    const ff = fakeFetch([() => json(200, body)])
    const o = await jup(ff).order({ inputMint: WSOL_MINT, outputMint: USDC_MINT, amount: 50_000_000n, taker: 'TAKER' })
    expect(o).toMatchObject({ router: 'jupiterz', gasless: true, slippageBps: 0, minOut: 3_038_755n, inAmount: 50_000_000n })
    expect(o.expireAtMs).toBe(1_796_753_367_000)
  })
})
