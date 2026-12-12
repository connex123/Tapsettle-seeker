import { randomBytes } from 'node:crypto'

import { getBase58Decoder } from '@solana/kit'
import { describe, expect, it } from 'vitest'

import { createApp } from '../src/app.js'
import { USDC_MINT } from '../src/constants.js'
import { loadConfig } from '../src/config.js'
import type { ParsedTx } from '../src/services/chain.js'
import { IdentityService } from '../src/services/identity.js'
import { JUP, PAYER, coingeckoFixtureRoutes, fakeChain, fakeSeekerReader, json, testDeps } from './helpers.js'

const MERCHANT = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
const sig = () => getBase58Decoder().decode(randomBytes(64))

const jupiterMarket = (u: URL) => {
  if (u.hostname !== 'api.jup.ag') return undefined
  if (u.pathname.endsWith('/execute')) return json(200, { status: 'Success', signature: SWAP_SIG, code: 0 })
  const amount = BigInt(u.searchParams.get('amount')!)
  const out = (amount * 4127n) / 10_000n // JUP ≈ $0.4127, both 6 decimals
  return json(200, {
    requestId: `req-${amount}`,
    inputMint: u.searchParams.get('inputMint'),
    outputMint: u.searchParams.get('outputMint'),
    inAmount: amount.toString(),
    outAmount: out.toString(),
    otherAmountThreshold: ((out * 9_950n) / 10_000n).toString(),
    slippageBps: 50,
    priceImpactPct: '0.0004',
    transaction: 'AQID',
    gasless: true,
    router: 'metis',
    taker: u.searchParams.get('taker'),
  })
}
const SWAP_SIG = sig()

function setup(overrides = {}) {
  const chain = fakeChain()
  const { deps, calls } = testDeps({ chain, ...overrides }, [...coingeckoFixtureRoutes, jupiterMarket])
  const app = createApp(deps.config, deps)
  const post = (path: string, body: unknown) =>
    app.request(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
  return { app, deps, chain, calls, post }
}

function receipt(intent: { reference: string; settlementMint: string; tokenAmountAtomic: string }, opts: { ref?: boolean } = {}): ParsedTx {
  const amt = BigInt(intent.tokenAmountAtomic)
  return {
    signature: 'x',
    failed: false,
    blockTimeMs: Date.now(),
    accountKeys: [PAYER, ...(opts.ref === false ? [] : [intent.reference])],
    signers: [PAYER],
    pre: [],
    post: [{ owner: MERCHANT, mint: intent.settlementMint, amount: amt }],
  }
}

async function createIntent(post: ReturnType<typeof setup>['post'], extra = {}) {
  const res = await post('/api/intents', { merchant: MERCHANT, settlementAsset: 'USDC', fiat: 'NGN', fiatAmount: '15000', ...extra })
  return { res, body: await res.json() }
}

describe('POST /api/intents', () => {
  it('prices the bill from CoinGecko and returns a Solana Pay URI', async () => {
    const { post } = setup()
    const { res, body } = await createIntent(post)
    expect(res.status).toBe(201)
    expect(body.status).toBe('open')
    expect(body.tokenAmount).toBe('10.971088')
    expect(body.settlementMint).toBe(USDC_MINT)
    expect(body.fiatDisplay).toBe('₦15,000')
    expect(body.uri).toContain(`solana:${MERCHANT}?amount=10.971088&spl-token=${USDC_MINT}&reference=${body.reference}`)
    expect(body.attribution).toBe('Market & safety data powered by CoinGecko')
    expect(body.merchant.label).toBe('9WzD…AWWM')
  })

  it('keeps a payment link payable for 24 hours, and a QR charge for 10 minutes', async () => {
    const { post } = setup()
    const before = Date.now()
    const charge = await createIntent(post)
    expect(charge.body.link).toBe(false)
    expect(charge.body.expiresAt - before).toBeLessThanOrEqual(10 * 60_000 + 1_000)
    const link = await createIntent(post, { link: true })
    expect(link.res.status).toBe(201)
    expect(link.body.link).toBe(true)
    expect(link.body.expiresAt - before).toBeGreaterThanOrEqual(24 * 60 * 60_000 - 1_000)
  })

  it('labels SGT-verified merchants with their .skr name', async () => {
    const identity = new IdentityService(fakeSeekerReader({}, { [MERCHANT]: 'ada.skr' }, { [MERCHANT]: [4821n] }))
    const { post } = setup({ identity })
    const { body } = await createIntent(post)
    expect(body.label).toBe('ada.skr')
    expect(body.merchant.sgt).toEqual({ verified: true, memberNumber: 4821, devPreview: false })
  })

  it('still creates the intent when identity RPC is down', async () => {
    const identity = new IdentityService(fakeSeekerReader({}, {}, {}, true))
    const { post } = setup({ identity })
    const { res, body } = await createIntent(post)
    expect(res.status).toBe(201)
    expect(body.merchant.sgt.verified).toBe(false)
  })

  it('validates input', async () => {
    const { post } = setup()
    expect((await createIntent(post, { merchant: 'nope' })).res.status).toBe(400)
    expect((await createIntent(post, { fiatAmount: '-5' })).res.status).toBe(400)
    expect((await createIntent(post, { settlementAsset: 'SKR', cluster: 'devnet' })).res.status).toBe(400)
    expect((await createIntent(post, { fiat: 'USD', fiatAmount: '20000' })).body.error.code).toBe('amount_too_large')
  })

  it('uses devnet USDC for devnet demo intents', async () => {
    const { post } = setup()
    const { body } = await createIntent(post, { cluster: 'devnet' })
    expect(body.settlementMint).toBe('4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU')
  })
})

describe('cancel (merchant only)', () => {
  it('returns the cancel token to the creator only, and cancels with it', async () => {
    const { app, post } = setup()
    const { body } = await createIntent(post)
    expect(body.cancelToken).toMatch(/^[0-9a-f]{32}$/)
    // Not in the public view, the QR or the live stream.
    const view = await (await app.request(`/api/intents/${body.intentId}`)).json()
    expect(view.cancelToken).toBeUndefined()
    expect(body.uri).not.toContain(body.cancelToken)

    expect((await post(`/api/intents/${body.intentId}/cancel`, { cancelToken: 'f'.repeat(32) })).status).toBe(403)
    expect((await post(`/api/intents/${body.intentId}/cancel`, {})).status).toBe(400)
    const ok = await post(`/api/intents/${body.intentId}/cancel`, { cancelToken: body.cancelToken })
    expect(ok.status).toBe(200)
    expect((await ok.json()).status).toBe('expired')
    // Cancelling twice, or paying a cancelled request, is refused.
    expect((await post(`/api/intents/${body.intentId}/cancel`, { cancelToken: body.cancelToken })).status).toBe(409)
  })

  it('cannot cancel a request that is already paid', async () => {
    const { post } = setup()
    const { body } = await createIntent(post, { demo: true, cluster: 'devnet' })
    await post(`/api/intents/${body.intentId}/demo-settle`, {})
    const r = await post(`/api/intents/${body.intentId}/cancel`, { cancelToken: body.cancelToken })
    expect(r.status).toBe(409)
  })
})

describe('Demo Mode settle', () => {
  it('settles devnet demo requests only', async () => {
    const { post } = setup()
    expect((await createIntent(post, { demo: true })).res.status).toBe(400) // mainnet demo refused
    const { body: demo } = await createIntent(post, { demo: true, cluster: 'devnet' })
    const ok = await post(`/api/intents/${demo.intentId}/demo-settle`, {})
    expect(ok.status).toBe(200)
    expect((await ok.json()).status).toBe('paid')
    const { body: real } = await createIntent(post, { cluster: 'devnet' })
    expect((await post(`/api/intents/${real.intentId}/demo-settle`, {})).status).toBe(403)
    const { body: main } = await createIntent(post)
    expect((await post(`/api/intents/${main.intentId}/demo-settle`, {})).status).toBe(403)
  })
})

describe('claim (direct transfer / any Solana Pay wallet)', () => {
  it('marks paid only after on-chain verification', async () => {
    const { app, post, chain } = setup()
    const { body: intent } = await createIntent(post)
    const s = sig()
    chain.txs[s] = receipt(intent)
    const res = await post(`/api/intents/${intent.intentId}/claim`, { signature: s })
    expect(res.status).toBe(200)
    expect((await res.json()).status).toBe('paid')
    expect((await (await app.request(`/api/intents/${intent.intentId}`)).json()).signature).toBe(s)
  })

  it('rejects a payment without the reference key and a malformed signature', async () => {
    const { post, chain } = setup()
    const { body: intent } = await createIntent(post)
    const s = sig()
    chain.txs[s] = receipt(intent, { ref: false })
    const res = await post(`/api/intents/${intent.intentId}/claim`, { signature: s })
    expect(res.status).toBe(422)
    expect((await res.json()).error.code).toBe('missing_reference')
    expect((await post(`/api/intents/${intent.intentId}/claim`, { signature: 'abc' })).status).toBe(400)
    expect((await post(`/api/intents/nope/claim`, { signature: s })).status).toBe(404)
  })

  it('answers 202 while the transaction is not visible yet', async () => {
    const { post } = setup()
    const { body: intent } = await createIntent(post)
    const res = await post(`/api/intents/${intent.intentId}/claim`, { signature: sig() })
    expect(res.status).toBe(202)
    // Held as pending while it confirms, so a second payment can't start.
    expect((await res.json()).status).toBe('pending')
  })

  it('maps RPC failure to 503', async () => {
    const { post, chain } = setup()
    const { body: intent } = await createIntent(post)
    chain.getTransaction = async () => {
      throw new Error('down')
    }
    expect((await post(`/api/intents/${intent.intentId}/claim`, { signature: sig() })).status).toBe(503)
  })
})

describe('swap path: /api/quote/lock + /api/quote/execute', () => {
  it('locks an exact-out quote that covers the bill and executes it', async () => {
    const { post, chain, calls } = setup()
    const { body: intent } = await createIntent(post)
    const lock = await post('/api/quote/lock', { intentId: intent.intentId, inputMint: JUP, taker: PAYER })
    expect(lock.status).toBe(200)
    const q = await lock.json()
    expect(BigInt(q.outAmountMin)).toBeGreaterThanOrEqual(BigInt(intent.tokenAmountAtomic))
    expect(q.overshootBps).toBeLessThanOrEqual(60)
    expect(q.gasless).toBe(true)
    expect(q.referralFeeBps).toBe(0)
    expect(q.attribution).toBe('Market & safety data powered by CoinGecko')
    const order = calls.find((c) => c.url.hostname === 'api.jup.ag')!
    expect(order.url.searchParams.get('receiver')).toBe(MERCHANT)

    chain.txs[SWAP_SIG] = receipt(intent, { ref: false })
    const ex = await post('/api/quote/execute', { intentId: intent.intentId, requestId: q.requestId, signedTransaction: 'AQID' })
    expect(ex.status).toBe(200)
    const done = await ex.json()
    expect(done).toMatchObject({ status: 'paid', signature: SWAP_SIG, verified: true })

    // The quote is single-use.
    const again = await post('/api/quote/execute', { intentId: intent.intentId, requestId: q.requestId, signedTransaction: 'AQID' })
    expect(again.status).toBe(409)
  })

  it('hands back the swap signature when the chain read fails after execute, and blocks a second quote', async () => {
    const { post, chain } = setup()
    const { body: intent } = await createIntent(post)
    const q = await (await post('/api/quote/lock', { intentId: intent.intentId, inputMint: JUP, taker: PAYER })).json()
    chain.getTransaction = async () => {
      throw new Error('rpc down')
    }
    const ex = await post('/api/quote/execute', { intentId: intent.intentId, requestId: q.requestId, signedTransaction: 'AQID' })
    expect(ex.status).toBe(200)
    expect(await ex.json()).toMatchObject({ signature: SWAP_SIG, verified: false, reason: 'not_found', status: 'pending' })
    // The money moved: no second quote while it confirms.
    expect((await post('/api/quote/lock', { intentId: intent.intentId, inputMint: JUP, taker: PAYER })).status).toBe(409)
  })

  it('refuses quotes the intent never issued, same-token swaps, self-payment and devnet', async () => {
    const { post } = setup()
    const { body: intent } = await createIntent(post)
    expect((await post('/api/quote/execute', { intentId: intent.intentId, requestId: 'forged', signedTransaction: 'AQID' })).status).toBe(409)
    expect((await (await post('/api/quote/lock', { intentId: intent.intentId, inputMint: USDC_MINT, taker: PAYER })).json()).error.code).toBe(
      'use_direct_transfer',
    )
    expect((await (await post('/api/quote/lock', { intentId: intent.intentId, inputMint: JUP, taker: MERCHANT })).json()).error.code).toBe(
      'self_payment',
    )
    const { body: dev } = await createIntent(post, { cluster: 'devnet' })
    expect((await post('/api/quote/lock', { intentId: dev.intentId, inputMint: JUP, taker: PAYER })).status).toBe(400)
  })

  it('charges the referral fee only for non-verified merchants when configured', async () => {
    const config = { ...loadConfig({ COINGECKO_API_KEY: 'CG-test-key' }), jupiterReferralAccount: PAYER }
    const { post, calls } = setup({ config })
    const { body: intent } = await createIntent(post)
    const q2 = await (await post('/api/quote/lock', { intentId: intent.intentId, inputMint: JUP, taker: PAYER })).json()
    expect(q2.referralFeeBps).toBe(50)
    expect(calls.find((c) => c.url.hostname === 'api.jup.ag')!.url.searchParams.get('referralAccount')).toBe(PAYER)
  })

  it('refuses unindexed tokens', async () => {
    const { post } = setup()
    const { body: intent } = await createIntent(post)
    const res = await post('/api/quote/lock', { intentId: intent.intentId, inputMint: 'BFbSg8tr4eyjfVHVb2a3T8aZKRkmhNdqsdWmeQBtXg9Y', taker: PAYER })
    expect(res.status).toBe(422)
  })
})
