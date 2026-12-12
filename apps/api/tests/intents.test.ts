import { randomBytes } from 'node:crypto'

import { getBase58Decoder } from '@solana/kit'
import { describe, expect, it } from 'vitest'

import { USDC_MINT } from '../src/constants.js'
import { parseRawTx, tokenDelta, type ParsedTx } from '../src/services/chain.js'
import { IntentStore, PENDING_HOLD_MS, QUOTE_GRACE_MS, verifyPayment, type Intent } from '../src/services/intents.js'
import { encodePaymentUri, formatFiat } from '../src/services/paymentUri.js'
import { PAYER, fakeChain } from './helpers.js'

const MERCHANT = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
const sig = () => getBase58Decoder().decode(randomBytes(64))

function baseIntent(store: IntentStore, amount = 10_950_000n, link = false): Intent {
  return store.create({
    link,
    merchant: MERCHANT,
    merchantIdentity: { address: MERCHANT, skr: 'ada.skr', sgt: { verified: true, memberNumber: 4821, devPreview: false }, label: 'ada.skr' },
    cluster: 'mainnet',
    settlementAsset: 'USDC',
    settlementMint: USDC_MINT,
    decimals: 6,
    tokenAmountAtomic: amount,
    fiat: 'NGN',
    fiatAmount: '15000',
    label: 'ada.skr',
    demo: false,
  })
}

function payTx(i: Intent, opts: Partial<{ amount: bigint; ref: boolean; failed: boolean; blockTimeMs: number; mint: string; owner: string }> = {}): ParsedTx {
  const amount = opts.amount ?? i.tokenAmountAtomic
  const owner = opts.owner ?? i.merchant
  const mint = opts.mint ?? i.settlementMint
  return {
    signature: 'x',
    failed: opts.failed ?? false,
    blockTimeMs: opts.blockTimeMs ?? i.createdAt + 5_000,
    accountKeys: [PAYER, 'MerchantAta', ...(opts.ref === false ? [] : [i.reference])],
    signers: [PAYER],
    pre: [
      { owner, mint, amount: 1_000_000n },
      { owner: PAYER, mint, amount: 50_000_000n },
    ],
    post: [
      { owner, mint, amount: 1_000_000n + amount },
      { owner: PAYER, mint, amount: 50_000_000n - amount },
    ],
  }
}

function setup() {
  let now = 1_800_000_000_000
  const timers: (() => void)[] = []
  const chain = fakeChain()
  const store = new IntentStore({
    chain,
    now: () => now,
    sleep: async () => {},
    setTimer: (fn) => {
      timers.push(fn)
      return timers.length as unknown as ReturnType<typeof setTimeout>
    },
    clearTimer: () => {},
  })
  return { store, chain, timers, advance: (ms: number) => (now += ms), now: () => now }
}

describe('Solana Pay URI', () => {
  it('encodes a spec-compliant transfer request with percent-encoded spaces', () => {
    const uri = encodePaymentUri({
      merchant: MERCHANT,
      amount: '10.95',
      splToken: USDC_MINT,
      reference: PAYER,
      label: "Ada's Kitchen",
      message: '₦15,000 · TapSettle',
      fiat: 'NGN',
      fiatAmount: '15000',
      intentId: 'abc',
    })
    expect(uri.startsWith(`solana:${MERCHANT}?amount=10.95&spl-token=${USDC_MINT}&reference=${PAYER}`)).toBe(true)
    expect(uri).not.toContain('+')
    const q = new URL(uri.replace('solana:', 'solana://x/')).searchParams
    expect(q.get('label')).toBe("Ada's Kitchen")
    expect(q.get('message')).toBe('₦15,000 · TapSettle')
    expect(q.get('memo')).toBe('tapsettle:NGN:15000:abc')
  })

  it('formats fiat with the right symbol and no exponent', () => {
    expect(formatFiat('NGN', '15000')).toBe('₦15,000')
    expect(formatFiat('PHP', '250')).toBe('₱250')
    expect(formatFiat('EUR', '14.5')).toBe('€14.50')
  })
})

describe('chain parsing', () => {
  it('reads jsonParsed transactions, counting accounts created in-tx from zero', () => {
    const raw = {
      blockTime: 1_800_000_005n,
      meta: {
        err: null,
        preTokenBalances: [{ owner: PAYER, mint: USDC_MINT, uiTokenAmount: { amount: '5000000' } }],
        postTokenBalances: [
          { owner: PAYER, mint: USDC_MINT, uiTokenAmount: { amount: '2000000' } },
          { owner: MERCHANT, mint: USDC_MINT, uiTokenAmount: { amount: '3000000' } },
        ],
        loadedAddresses: { writable: ['LutW'], readonly: ['LutR'] },
      },
      transaction: { message: { accountKeys: [{ pubkey: PAYER, signer: true }, { pubkey: 'Ref', signer: false }] } },
    }
    const tx = parseRawTx('s', raw)!
    expect(tx.failed).toBe(false)
    expect(tx.blockTimeMs).toBe(1_800_000_005_000)
    expect(tx.signers).toEqual([PAYER])
    expect(tx.accountKeys).toEqual([PAYER, 'Ref', 'LutW', 'LutR'])
    expect(tokenDelta(tx, MERCHANT, USDC_MINT)).toBe(3_000_000n)
    expect(tokenDelta(tx, PAYER, USDC_MINT)).toBe(-3_000_000n)
    expect(parseRawTx('s', { ...raw, meta: { ...raw.meta, err: { InstructionError: [0, 'x'] } } })!.failed).toBe(true)
    expect(parseRawTx('s', null)).toBeNull()
  })
})

describe('verifyPayment', () => {
  it('accepts an exact payment carrying the reference', () => {
    const { store } = setup()
    const i = baseIntent(store)
    expect(verifyPayment(i, payTx(i), { requireReference: true })).toEqual({ ok: true, received: i.tokenAmountAtomic, payer: PAYER })
  })

  it.each([
    ['not_found', (_i: Intent): ParsedTx | null => null],
    ['tx_failed', (i: Intent) => payTx(i, { failed: true })],
    ['too_old', (i: Intent) => payTx(i, { blockTimeMs: i.createdAt - 120_000 })],
    ['missing_reference', (i: Intent) => payTx(i, { ref: false })],
    ['underpaid', (i: Intent) => payTx(i, { amount: i.tokenAmountAtomic - 1n })],
    ['underpaid', (i: Intent) => payTx(i, { mint: 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3' })],
    ['underpaid', (i: Intent) => payTx(i, { owner: PAYER })],
  ] as const)('rejects %s', (reason, make) => {
    const { store } = setup()
    const i = baseIntent(store)
    expect(verifyPayment(i, make(i), { requireReference: true })).toEqual({ ok: false, reason })
  })

  it('swap path skips the reference check but still demands the full amount', () => {
    const { store } = setup()
    const i = baseIntent(store)
    expect(verifyPayment(i, payTx(i, { ref: false }), { requireReference: false }).ok).toBe(true)
    expect(verifyPayment(i, payTx(i, { ref: false, amount: 1n }), { requireReference: false }).ok).toBe(false)
  })
})

describe('IntentStore', () => {
  it('creates unique ids and valid reference keys with a 10-minute TTL', () => {
    const { store, now } = setup()
    const a = baseIntent(store)
    const b = baseIntent(store)
    expect(a.id).not.toBe(b.id)
    expect(a.reference).not.toBe(b.reference)
    expect(a.reference).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/)
    expect(a.expiresAt - now()).toBe(10 * 60_000)
    expect(a.status).toBe('open')
  })

  it('marks paid from a verified claim and refuses to reuse the signature', async () => {
    const { store, chain } = setup()
    const a = baseIntent(store)
    const b = baseIntent(store)
    const s = sig()
    chain.txs[s] = payTx(a)
    const seen: string[] = []
    store.subscribe(a.id, (x) => seen.push(x.status))
    expect((await store.verifySignature(a, s, { requireReference: true })).ok).toBe(true)
    expect(a.status).toBe('paid')
    expect(a.signature).toBe(s)
    expect(a.payer).toBe(PAYER)
    expect(seen).toEqual(['pending', 'paid'])
    // Same signature for another intent: replay refused.
    chain.txs[s] = { ...payTx(b), signature: s }
    expect(await store.verifySignature(b, s, { requireReference: false })).toEqual({ ok: false, reason: 'already_used' })
    // Re-claiming the same intent with its own signature is idempotent.
    expect((await store.verifySignature(a, s, { requireReference: true })).ok).toBe(true)
  })

  it('holds the request pending while a known signature confirms, then pays it from the background check', async () => {
    const { store, chain, timers } = setup()
    const i = baseIntent(store)
    const s = sig()
    expect(await store.verifySignature(i, s, { requireReference: true, attempts: 2 })).toEqual({ ok: false, reason: 'not_found' })
    // Money may already be moving: nobody can start a second payment for this request.
    expect(i.status).toBe('pending')
    expect(i.pendingSignature).toBe(s)
    chain.txs[s] = payTx(i)
    await timers.at(-1)!()
    expect(i.status).toBe('paid')
    expect(i.signature).toBe(s)
  })

  it('a bad claim releases the hold; an unconfirmed one is released when the hold runs out', async () => {
    const { store, chain, advance } = setup()
    const i = baseIntent(store)
    const s = sig()
    chain.txs[s] = payTx(i, { amount: 5n })
    expect(await store.verifySignature(i, s, { requireReference: true })).toEqual({ ok: false, reason: 'underpaid' })
    expect(i.status).toBe('open')
    await store.verifySignature(i, sig(), { requireReference: true, attempts: 1 })
    expect(i.status).toBe('pending')
    advance(PENDING_HOLD_MS + 1)
    expect(store.get(i.id)!.status).toBe('open')
  })

  it('stays pending (never open) when the RPC throws after a payment was sent', async () => {
    const { store, chain } = setup()
    const i = baseIntent(store)
    chain.getTransaction = async () => {
      throw new Error('rpc down')
    }
    await expect(store.verifySignature(i, sig(), { requireReference: true })).rejects.toThrow('rpc down')
    expect(i.status).toBe('pending')
  })

  it('one signature pays one request, even when claimed for two at once', async () => {
    const { store, chain } = setup()
    const a = baseIntent(store)
    const b = baseIntent(store)
    const s = sig()
    chain.txs[s] = { ...payTx(a), accountKeys: [...payTx(a).accountKeys, b.reference] }
    const [ra, rb] = await Promise.all([
      store.verifySignature(a, s, { requireReference: true }),
      store.verifySignature(b, s, { requireReference: true }),
    ])
    expect([ra.ok, rb.ok].filter(Boolean)).toHaveLength(1)
    expect([a.status, b.status].sort()).toEqual(['open', 'paid'])
  })

  it('detects a third-party wallet payment by polling the reference while a merchant listens', async () => {
    const { store, chain, timers } = setup()
    const i = baseIntent(store)
    const statuses: string[] = []
    const unsub = store.subscribe(i.id, (x) => statuses.push(x.status))
    expect(timers).toHaveLength(1)

    await store.pollOnce(i.id) // nothing yet → reschedules
    expect(timers).toHaveLength(2)

    const bad = sig()
    const good = sig()
    chain.txs[bad] = payTx(i, { amount: 1n })
    chain.txs[good] = payTx(i)
    chain.byAddress[i.reference] = [bad, good]
    await store.pollOnce(i.id)
    expect(i.status).toBe('paid')
    expect(i.signature).toBe(good)
    expect(statuses).toEqual(['paid'])
    expect(timers).toHaveLength(2) // stopped after paid
    unsub()
  })

  it('does not poll without listeners', async () => {
    const { store, timers } = setup()
    const i = baseIntent(store)
    const unsub = store.subscribe(i.id, () => {})
    unsub()
    await store.pollOnce(i.id)
    expect(timers).toHaveLength(1)
  })

  it('expires open intents lazily after the TTL', () => {
    const { store, advance } = setup()
    const i = baseIntent(store)
    advance(10 * 60_000 + 1)
    expect(store.get(i.id)!.status).toBe('expired')
  })

  it('honours any recently quoted amount (a slow payer read an older one), not an expired one', () => {
    const { store, advance, now } = setup()
    const i = baseIntent(store, 1_000_000n)
    const at = now()
    advance(30_000)
    store.reprice(i, 1_010_000n)
    advance(30_000)
    store.reprice(i, 1_020_000n) // two re-prices while the payer was approving
    expect(i.tokenAmountAtomic).toBe(1_020_000n)
    const slow = { ...payTx(i, { amount: 1_000_000n }), blockTimeMs: now() }
    expect(verifyPayment(i, slow, { requireReference: true }).ok).toBe(true)
    // Long after the first amount was replaced, it no longer counts.
    const late = { ...slow, blockTimeMs: at + 30_000 + QUOTE_GRACE_MS + 1 }
    expect(verifyPayment(i, late, { requireReference: true })).toEqual({ ok: false, reason: 'underpaid' })
    // And nothing below every quote counts.
    expect(verifyPayment(i, { ...slow, ...payTx(i, { amount: 999_999n }), blockTimeMs: now() }, { requireReference: true }).ok).toBe(false)
  })

  it('caps open intents per merchant by expiring the oldest', () => {
    const { store } = setup()
    const first = baseIntent(store)
    for (let k = 0; k < 19; k++) baseIntent(store)
    store.enforceMerchantCap(MERCHANT)
    expect(first.status).toBe('expired')
  })

  it('counts payment links apart from charges, so new charges never cancel a shared link', () => {
    const { store } = setup()
    const link = baseIntent(store, 10_950_000n, true)
    for (let k = 0; k < 40; k++) {
      store.enforceMerchantCap(MERCHANT)
      baseIntent(store)
    }
    expect(link.status).toBe('open')
  })

  it('never expires the charge a merchant screen is watching, however many requests name them', () => {
    const { store } = setup()
    const live = baseIntent(store)
    store.subscribe(live.id, () => {})
    for (let k = 0; k < 40; k++) {
      store.enforceMerchantCap(MERCHANT)
      baseIntent(store)
    }
    expect(live.status).toBe('open')
  })
})
