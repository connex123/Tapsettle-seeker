import { randomBytes } from 'node:crypto'

import {
  createNoopSigner,
  getAddressDecoder,
  getBase58Decoder,
  getTransactionDecoder,
  getCompiledTransactionMessageDecoder,
  type Blockhash,
} from '@solana/kit'
import { describe, expect, it } from 'vitest'

import { buildDirectTransfer } from '../src/features/pay/direct'
import { payDirect, paySwap, type WalletPort } from '../src/features/pay/flow'
import { checkAgainstIntent, networkIssue, paymentMode, withModeIssue } from '../src/features/pay/guard'
import {
  encodeRequestParam,
  extractPaymentUri,
  paymentLink,
  paymentLinkMessage,
  requestFromParams,
} from '../src/features/links/payment-link'
import { submitSigned, type ChainPort } from '../src/features/pay/submit'
import { parsePaymentUri, UriError } from '../src/features/pay/uri'
import { compileToWire, firstSignature, inspectJupiterTransaction, toBase64 } from '../src/features/pay/tx'
import { createApi, type IntentView } from '../src/lib/api'
import { fromAnyB64, signatureFrom } from '../src/lib/signed-message'
import { receiptsFor } from '../src/features/receipts/scope'
import type { Receipt } from '../src/state/receipts'
import { SKR_MINT, USDC_MINT } from '../src/lib/constants'

const addr = () => getAddressDecoder().decode(randomBytes(32))
const MERCHANT = addr()
const PAYER = addr()
const REF = addr()
const lifetime = { blockhash: addr() as unknown as Blockhash, lastValidBlockHeight: 100n }

// The exact URI shape apps/api emits.
const URI = `solana:${MERCHANT}?amount=10.971088&spl-token=${USDC_MINT}&reference=${REF}&label=ada.skr&message=%E2%82%A615%2C000%20%C2%B7%20TapSettle&memo=tapsettle%3ANGN%3A15000%3AMjHFVsN6N6BNunDn14Ka9k`

function intent(p: Partial<IntentView> = {}): IntentView {
  return {
    intentId: 'MjHFVsN6N6BNunDn14Ka9k',
    status: 'open',
    reference: REF,
    cluster: 'mainnet',
    merchant: {
      address: MERCHANT,
      skr: 'ada.skr',
      sgt: { verified: true, memberNumber: 4821, devPreview: false },
      label: 'ada.skr',
    },
    label: 'ada.skr',
    settlementAsset: 'USDC',
    settlementMint: USDC_MINT,
    decimals: 6,
    tokenAmount: '10.971088',
    tokenAmountAtomic: '10971088',
    fiat: 'NGN',
    fiatAmount: '15000',
    fiatDisplay: '₦15,000',
    uri: URI,
    createdAt: Date.now(),
    expiresAt: Date.now() + 600_000,
    quoteExpiresAt: Date.now() + 30_000,
    signature: null,
    payer: null,
    paidAt: null,
    attribution: 'Market & safety data powered by CoinGecko',
    ...p,
  }
}

describe('parsePaymentUri', () => {
  it('parses a TapSettle QR', () => {
    const r = parsePaymentUri(URI)
    expect(r).toMatchObject({
      recipient: MERCHANT,
      amount: '10.971088',
      amountAtomic: 10_971_088n,
      asset: 'USDC',
      cluster: 'mainnet',
      references: [REF],
      label: 'ada.skr',
      message: '₦15,000 · TapSettle',
      tapsettle: { fiat: 'NGN', fiatAmount: '15000', intentId: 'MjHFVsN6N6BNunDn14Ka9k' },
    })
  })

  it('accepts plain Solana Pay codes from other apps as external requests', () => {
    const r = parsePaymentUri(`solana:${MERCHANT}?amount=1.5&spl-token=${SKR_MINT}`)
    expect(r.tapsettle).toBeNull()
    expect(r.amountAtomic).toBe(1_500_000n)
    expect(checkAgainstIntent(r, null)).toEqual({ blocked: false, issues: [], external: true })
  })

  it.each([
    ['https://example.com', 'not_solana_pay'],
    ['solana:https%3A%2F%2Fevil.example%2Fpay', 'transaction_request'],
    ['solana:https://evil.example/pay', 'transaction_request'],
    ['solana:notanaddress?amount=1&spl-token=' + USDC_MINT, 'bad_recipient'],
    [`solana:${MERCHANT}?spl-token=${USDC_MINT}`, 'missing_amount'],
    [`solana:${MERCHANT}?amount=1e3&spl-token=${USDC_MINT}`, 'bad_amount'],
    [`solana:${MERCHANT}?amount=-1&spl-token=${USDC_MINT}`, 'bad_amount'],
    [`solana:${MERCHANT}?amount=0&spl-token=${USDC_MINT}`, 'bad_amount'],
    [`solana:${MERCHANT}?amount=1.0000001&spl-token=${USDC_MINT}`, 'bad_amount'],
    [`solana:${MERCHANT}?amount=1`, 'unsupported_token'],
    [`solana:${MERCHANT}?amount=1&spl-token=${addr()}`, 'unsupported_token'],
    [`solana:${MERCHANT}?amount=1&spl-token=${USDC_MINT}&reference=zz`, 'bad_reference'],
  ])('rejects %s', (uri, code) => {
    expect(() => parsePaymentUri(uri)).toThrow(UriError)
    try {
      parsePaymentUri(uri)
    } catch (e) {
      expect((e as UriError).code).toBe(code)
    }
  })

  it('ignores a forged tapsettle memo with an unsupported fiat', () => {
    expect(parsePaymentUri(URI.replace('NGN', 'XXX')).tapsettle).toBeNull()
  })
})

describe('A3 QR-swap guard', () => {
  it('passes a genuine QR', () => {
    expect(checkAgainstIntent(parsePaymentUri(URI), intent())).toEqual({ blocked: false, issues: [], external: false })
  })

  it('blocks a sticker that swapped the payout address but kept the request id', () => {
    const attacker = addr()
    const r = checkAgainstIntent(parsePaymentUri(URI.replace(MERCHANT, attacker)), intent())
    expect(r.blocked).toBe(true)
    expect(r.issues).toContain('recipient_mismatch')
  })

  it('blocks inflated amounts, other tokens, wrong references and dead requests', () => {
    const req = parsePaymentUri(URI)
    expect(checkAgainstIntent({ ...req, amountAtomic: 20_000_000n }, intent()).issues).toEqual(['amount_mismatch'])
    expect(checkAgainstIntent(req, intent({ settlementMint: SKR_MINT })).issues).toEqual(['token_mismatch'])
    expect(checkAgainstIntent(req, intent({ reference: addr() })).issues).toEqual(['reference_mismatch'])
    expect(checkAgainstIntent(req, intent({ status: 'paid' })).issues).toEqual(['request_not_open'])
    expect(checkAgainstIntent(req, intent({ expiresAt: Date.now() - 1 })).issues).toEqual(['request_expired'])
    expect(checkAgainstIntent(req, null).blocked).toBe(true)
  })
})

describe('direct transfer (path A)', () => {
  it('creates the merchant ATA, transfers checked with the reference key, adds the memo', async () => {
    const payer = createNoopSigner(PAYER as never)
    const ixs = await buildDirectTransfer({
      payer,
      merchant: MERCHANT,
      mint: USDC_MINT,
      amountAtomic: 10_971_088n,
      decimals: 6,
      reference: REF,
      memo: 'tapsettle:MjHFVsN6N6BNunDn14Ka9k',
    })
    expect(ixs).toHaveLength(3)
    const transfer = ixs[1]!
    expect(transfer.accounts!.at(-1)).toEqual({ address: REF, role: 0 })
    expect(transfer.data![0]).toBe(12) // TransferChecked
    const wire = compileToWire(ixs, PAYER as never, lifetime)
    const msg = getCompiledTransactionMessageDecoder().decode(getTransactionDecoder().decode(wire).messageBytes)
    expect(msg.staticAccounts).toContain(REF)
    expect(msg.staticAccounts[0]).toBe(PAYER)
  })
})

function fakeSignedWire(signers: string[]): Uint8Array {
  // A wire tx whose signer set is `signers` (first = fee payer); signatures filled with 7s.
  const payer = createNoopSigner(signers[0] as never)
  const others = signers.slice(1).map((s) => createNoopSigner(s as never))
  const ix = {
    programAddress: 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr' as never,
    accounts: [payer, ...others].map((s) => ({ address: s.address, role: 2 as const, signer: s })),
    data: new Uint8Array([104, 105]),
  }
  const wire = compileToWire([ix as never], payer.address, lifetime)
  for (let i = 0; i < 64 * signers.length; i++) wire[1 + i] = 7
  return wire
}

describe('Jupiter swap transaction checks', () => {
  it('accepts a gasless RFQ tx signed by taker + maker and rejects foreign ones', () => {
    const maker = addr()
    const tx = toBase64(fakeSignedWire([maker, PAYER]))
    expect(inspectJupiterTransaction(tx, PAYER)).toMatchObject({ signers: [maker, PAYER], feePayer: maker })
    expect(() => inspectJupiterTransaction(tx, addr())).toThrow(/isn’t for your wallet/)
    expect(() => inspectJupiterTransaction(toBase64(fakeSignedWire([maker, PAYER, addr()])), PAYER)).toThrow(
      /unexpected signers/,
    )
  })

  it('reads the first signature', () => {
    expect(firstSignature(fakeSignedWire([PAYER]))).toBe(getBase58Decoder().decode(new Uint8Array(64).fill(7)))
  })
})

function fakeBackend(handlers: Record<string, (body: unknown) => unknown>) {
  const calls: { path: string; body: unknown }[] = []
  const impl = (async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname
    const body = init?.body ? JSON.parse(init.body as string) : undefined
    calls.push({ path, body })
    const h = Object.entries(handlers).find(([k]) => path.endsWith(k))
    if (!h) return new Response(JSON.stringify({ error: { code: 'not_found', message: 'x' } }), { status: 404 })
    return new Response(JSON.stringify(h[1](body)), { status: 200 })
  }) as typeof fetch
  return { api: createApi('https://api.test', impl), calls }
}

describe('payment flows', () => {
  const sigBytes = (n: number) => new Uint8Array(64).fill(n)

  it('direct: one wallet launch sends reclaim + payment in order, then claims the payment signature', async () => {
    const { api, calls } = fakeBackend({ '/claim': () => intent({ status: 'paid' }) })
    const seen: unknown[] = []
    const wallet: WalletPort = {
      transact: async (reqs) => {
        seen.push(reqs)
        return [[sigBytes(1), sigBytes(2)]]
      },
    }
    const out = await payDirect({
      api,
      wallet,
      intentId: 'abc',
      reclaimTxs: [new Uint8Array([1])],
      paymentTx: new Uint8Array([2]),
    })
    expect(seen).toHaveLength(1)
    expect(
      (seen[0] as { method: string; options: { waitForCommitmentToSendNextTransaction: boolean } }[])[0],
    ).toMatchObject({
      method: 'signAndSendTransactions',
      options: { waitForCommitmentToSendNextTransaction: true },
    })
    expect(out.signature).toBe(getBase58Decoder().decode(sigBytes(2)))
    expect(out.reclaimSignatures).toEqual([getBase58Decoder().decode(sigBytes(1))])
    expect(calls[0]).toEqual({ path: '/api/intents/abc/claim', body: { signature: out.signature } })
    expect(out.status).toBe('paid')
  })

  it('swap: reclaim first, then sign Jupiter tx, wait for reclaim, execute via backend', async () => {
    const maker = addr()
    const order: string[] = []
    const { api, calls } = fakeBackend({
      '/api/quote/execute': () => {
        order.push('execute')
        return { ...intent({ status: 'paid' }), signature: 'SIG', verified: true, reason: null }
      },
    })
    const wallet: WalletPort = {
      transact: async (reqs) => {
        order.push(reqs.map((r) => r.method).join('+'))
        return [[sigBytes(3)], [fakeSignedWire([maker, PAYER])]]
      },
    }
    const quote = { requestId: 'req-1', transaction: toBase64(fakeSignedWire([maker, PAYER])) } as never
    const out = await paySwap({
      api,
      wallet,
      intentId: 'abc',
      taker: PAYER,
      quote,
      reclaimTxs: [new Uint8Array([1])],
      waitForReclaim: async () => {
        order.push('waited')
      },
    })
    expect(order).toEqual(['signAndSendTransactions+signTransactions', 'waited', 'execute'])
    expect(calls[0]!.body).toMatchObject({ intentId: 'abc', requestId: 'req-1' })
    expect(out).toMatchObject({ status: 'paid', signature: 'SIG', confirming: false })
  })

  it('surfaces backend errors with their codes', async () => {
    const impl = (async () =>
      new Response(JSON.stringify({ error: { code: 'price_moved', message: 'Price moved' } }), {
        status: 409,
      })) as unknown as typeof fetch
    const api = createApi('https://api.test', impl)
    await expect(api.lockQuote({ intentId: 'a', inputMint: USDC_MINT, taker: PAYER })).rejects.toMatchObject({
      status: 409,
      code: 'price_moved',
    })
    const offline = createApi('https://api.test', (async () => {
      throw new TypeError('net')
    }) as unknown as typeof fetch)
    await expect(offline.fx('NGN')).rejects.toMatchObject({ code: 'offline' })
  })
})

describe('payment mode: the request, not the phone, decides demo vs real', () => {
  it('pays a demo request as a demo, whatever the paying phone is set to', () => {
    expect(paymentMode(false, intent({ demo: true }), false)).toEqual({ demo: true, issue: null })
    expect(paymentMode(true, intent({ demo: true }), false)).toEqual({ demo: true, issue: null })
  })

  it('never lets a phone in Demo mode "pay" a real request (no fake success)', () => {
    expect(paymentMode(true, intent({ demo: false }), false)).toEqual({ demo: false, issue: 'real_request_in_demo' })
    expect(paymentMode(false, intent({ demo: false }), false)).toEqual({ demo: false, issue: null })
  })

  it('blocks non-TapSettle codes in Demo mode and folds the issue into the guard', () => {
    const m = paymentMode(true, null, true)
    expect(m.issue).toBe('external_in_demo')
    expect(withModeIssue({ blocked: false, issues: [], external: true }, m.issue)).toEqual({
      blocked: true,
      issues: ['external_in_demo'],
      external: true,
    })
    expect(paymentMode(false, null, true)).toEqual({ demo: false, issue: null })
  })
})

describe('money-safety guards', () => {
  it('a payment request on the other network is blocked before anything is signed (demo exempt)', () => {
    expect(networkIssue(false, 'mainnet', 'devnet')).toBe('network_mismatch')
    expect(networkIssue(false, 'devnet', 'devnet')).toBeNull()
    expect(networkIssue(true, 'devnet', 'mainnet')).toBeNull()
    const g = withModeIssue({ blocked: false, issues: [], external: false }, null, 'network_mismatch')
    expect(g).toEqual({ blocked: true, issues: ['network_mismatch'], external: false })
  })

  it('a request that is confirming a payment is blocked, so nobody pays twice', () => {
    const req = parsePaymentUri(URI)
    expect(checkAgainstIntent(req, intent({ status: 'pending' })).issues).toEqual(['request_confirming'])
  })

  it('reads the signature from a signed message, and refuses one for different bytes', () => {
    const msg = new TextEncoder().encode('hello')
    const sig = new Uint8Array(64).fill(7)
    expect(signatureFrom(msg, new Uint8Array([...msg, ...sig]))).toEqual(sig)
    expect(signatureFrom(msg, sig)).toEqual(sig)
    expect(() => signatureFrom(msg, new Uint8Array([...new TextEncoder().encode('hellO'), ...sig]))).toThrow(
      /different message/,
    )
    expect(() => signatureFrom(msg, undefined)).toThrow()
  })

  it('direct: once the payment is sent, a failed claim never throws (no retry, no double payment)', async () => {
    const wallet: WalletPort = { transact: async () => [[new Uint8Array(64).fill(3)]] }
    const offline = createApi('https://api.test', (async () => {
      throw new Error('network down')
    }) as unknown as typeof fetch)
    const out = await payDirect({
      api: offline,
      wallet,
      intentId: 'abc',
      reclaimTxs: [],
      paymentTx: new Uint8Array([2]),
    })
    expect(out).toMatchObject({ confirming: true, status: 'pending' })
    expect(out.problem).toMatch(/Don’t pay again/)
    const refused = createApi(
      'https://api.test',
      (async () =>
        new Response(
          JSON.stringify({ error: { code: 'underpaid', message: 'That transaction did not pay the full amount' } }),
          {
            status: 422,
          },
        )) as unknown as typeof fetch,
    )
    const r = await payDirect({ api: refused, wallet, intentId: 'abc', reclaimTxs: [], paymentTx: new Uint8Array([2]) })
    expect(r.problem).toMatch(/didn’t settle this request/)
  })
})

describe('receipts per wallet', () => {
  const r = (p: Partial<Receipt>): Receipt => ({
    id: Math.random().toString(),
    kind: 'paid',
    at: 1,
    cluster: 'mainnet',
    demo: false,
    owner: PAYER,
    fiat: null,
    fiatAmount: null,
    counterparty: null,
    tokenLabel: null,
    signature: null,
    recoveredLamports: '0',
    profitUsedUsd: null,
    profitToken: null,
    ...p,
  })
  const list = [
    r({ demo: true, cluster: 'devnet', owner: null }),
    r({}),
    r({ owner: MERCHANT }),
    r({ cluster: 'devnet' }),
    r({ owner: undefined }),
  ]

  it('Demo mode shows only demo receipts; a wallet only its own on the current network; nothing when disconnected', () => {
    expect(receiptsFor(list, { sample: true, address: null, cluster: 'devnet' })).toEqual([list[0]])
    expect(receiptsFor(list, { sample: false, address: PAYER, cluster: 'mainnet' })).toEqual([list[1]])
    expect(receiptsFor(list, { sample: false, address: PAYER, cluster: 'devnet' })).toEqual([list[3]])
    expect(receiptsFor(list, { sample: false, address: null, cluster: 'mainnet' })).toEqual([])
  })
})

describe('payment links', () => {
  const uri = `solana:9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM?amount=2&spl-token=4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU&reference=Ref1&label=Ada%27s%20Kitchen&memo=tapsettle%3AUSD%3A2%3Aabc`

  it('round-trips a request through the shareable web link', () => {
    const link = paymentLink(uri)
    expect(link.startsWith('https://connex123.github.io/Tapsettle-seeker/pay/#')).toBe(true)
    expect(link).not.toMatch(/\s/)
    expect(extractPaymentUri(link)).toBe(uri)
  })

  it('finds the request inside a whole shared message', () => {
    const msg = paymentLinkMessage({ label: 'Ada', fiatDisplay: '$2.00', uri })
    expect(extractPaymentUri(msg)).toBe(uri)
    expect(extractPaymentUri(`pay me: ${uri} thanks`)).toBe(uri)
  })

  it('returns null for text with no request', () => {
    expect(extractPaymentUri('')).toBeNull()
    expect(extractPaymentUri('hello there')).toBeNull()
    expect(extractPaymentUri('https://example.com/pay/#not-a-request')).toBeNull()
  })
})

describe('payment link deep links', () => {
  const uri = `solana:9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM?amount=2&spl-token=4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU&reference=9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM&label=Ada%27s%20Kitchen&memo=tapsettle%3AUSD%3A2%3Aabc`

  it('carries the request whole in the base64url param', () => {
    const r = encodeRequestParam(uri)
    expect(r).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(requestFromParams({ r })).toBe(uri)
    expect(parsePaymentUri(requestFromParams({ r })).mint).toBe('4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU')
  })

  it('repairs an old-style link the router split at every &', () => {
    const split = {
      uri: 'solana:9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM?amount=2',
      'spl-token': '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU',
      reference: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
      label: "Ada's Kitchen",
      memo: 'tapsettle:USD:2:7hXk2mPq9RtWz3Ab',
    }
    const req = parsePaymentUri(requestFromParams(split))
    expect(req.asset).toBe('USDC')
    expect(req.cluster).toBe('devnet')
    expect(req.tapsettle?.intentId).toBe('7hXk2mPq9RtWz3Ab')
  })

  it('passes a whole uri through untouched, and rejects junk', () => {
    expect(requestFromParams({ uri })).toBe(uri)
    expect(requestFromParams({ r: 'not base64!' })).toBe('')
    expect(requestFromParams({})).toBe('')
  })
})

describe('submitting wallet-signed transactions (any-Android wallets)', () => {
  const wire = (fill: number) => {
    const w = fakeSignedWire([PAYER])
    for (let i = 0; i < 64; i++) w[1 + i] = fill
    return w
  }
  const port = (over: Partial<ChainPort> = {}) => {
    const sent: string[] = []
    const chain: ChainPort = {
      send: async (b64) => {
        sent.push(b64)
        return 'sig'
      },
      status: async () => 'confirmed',
      sleep: async () => {},
      ...over,
    }
    return { chain, sent }
  }

  it('sends in order, waits between, and returns each fee-payer signature', async () => {
    const { chain, sent } = port()
    const sigs = await submitSigned(chain, [wire(1), wire(2)], { waitBetween: true })
    expect(sent).toEqual([toBase64(wire(1)), toBase64(wire(2))])
    expect(sigs.map((s) => s[0])).toEqual([1, 2])
    expect(sigs[0]!.length).toBe(64)
  })

  it('stops before the payment when a clean-up step fails on-chain', async () => {
    const { chain, sent } = port({ status: async () => 'failed' })
    await expect(submitSigned(chain, [wire(1), wire(2)], { waitBetween: true })).rejects.toThrow(/not sent/)
    expect(sent).toHaveLength(1)
  })

  it('says nothing was sent when the network refuses (expired approval)', async () => {
    const { chain } = port({ send: async () => Promise.reject(new Error('Blockhash not found')) })
    await expect(submitSigned(chain, [wire(1)], { waitBetween: true })).rejects.toThrow(/expired\. Nothing was sent/)
  })

  it('keeps the signature when the connection drops on the payment itself (it may have landed)', async () => {
    const { chain } = port({ send: async () => Promise.reject(new TypeError('Network request failed')) })
    const sigs = await submitSigned(chain, [wire(9)], { waitBetween: true })
    expect(sigs[0]![0]).toBe(9)
  })
})

describe('sign-in result decoding', () => {
  it('reads both base64 and base64url (the adapter returns the SIWS text base64url-encoded)', () => {
    const text = 'connex123.github.io wants you to sign in with your Solana account:\n~?>>~'
    const bytes = new TextEncoder().encode(text)
    const b64 = btoa(text)
    const b64url = b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    expect(b64url).not.toEqual(b64)
    expect(fromAnyB64(b64)).toEqual(bytes)
    expect(fromAnyB64(b64url)).toEqual(bytes)
  })
})
