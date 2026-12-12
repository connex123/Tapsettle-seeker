import { describe, expect, it } from 'vitest'

import { createApp } from '../src/app.js'
import { USDC_MINT } from '../src/constants.js'
import { summarizeTx } from '../src/services/activity.js'
import { parseRawTx } from '../src/services/chain.js'
import { fakeChain, testDeps } from './helpers.js'

const ME = 'EpvTPJy5Fn2TLWp3ebxL4zwbBNjCQz3VmzCxV4NtFoUM'
const SHOP = '4HQy82s9CHTv1GsYKnANHMiHfhcqesYkK6sB3RDSYyqw'
const SYS = '11111111111111111111111111111111'

/** A raw RPC transaction in jsonParsed shape. */
function raw(o: {
  keys: { pubkey: string; signer?: boolean }[]
  pre: number[]
  post: number[]
  fee?: number
  preTok?: { owner: string; mint: string; amount: string }[]
  postTok?: { owner: string; mint: string; amount: string }[]
  logs?: string[]
  err?: unknown
}) {
  const tok = (l: { owner: string; mint: string; amount: string }[] = []) =>
    l.map((b) => ({ owner: b.owner, mint: b.mint, uiTokenAmount: { amount: b.amount, decimals: 6 } }))
  return {
    blockTime: 1_765_000_000,
    meta: { err: o.err ?? null, fee: o.fee ?? 5000, preBalances: o.pre, postBalances: o.post, logMessages: o.logs ?? [], preTokenBalances: tok(o.preTok), postTokenBalances: tok(o.postTok) },
    transaction: { message: { accountKeys: o.keys } },
  }
}

describe('wallet activity', () => {
  it('a USDC payment out: direction, amount, counterparty, TapSettle memo', () => {
    const tx = parseRawTx(
      'sig1',
      raw({
        keys: [{ pubkey: ME, signer: true }, { pubkey: SHOP }, { pubkey: SYS }],
        pre: [1_000_000, 0, 1],
        post: [995_000, 0, 1],
        preTok: [{ owner: ME, mint: USDC_MINT, amount: '5000000' }, { owner: SHOP, mint: USDC_MINT, amount: '0' }],
        postTok: [{ owner: ME, mint: USDC_MINT, amount: '2500000' }, { owner: SHOP, mint: USDC_MINT, amount: '2500000' }],
        logs: ['Program log: Memo (len 14): "tapsettle:abcd"'],
      }),
    )!
    const a = summarizeTx(tx, ME)
    expect(a).toMatchObject({ direction: 'out', counterparty: SHOP, tapsettle: true, solLamports: '-5000', solMovedLamports: '0', feeLamports: '5000' })
    expect(a.tokens).toEqual([{ mint: USDC_MINT, amount: '-2500000', decimals: 6 }])
  })

  it('SOL received: fee paid by someone else, direction in, payer as counterparty', () => {
    const tx = parseRawTx(
      'sig2',
      raw({ keys: [{ pubkey: SHOP, signer: true }, { pubkey: ME }, { pubkey: SYS }], pre: [9_000_000, 100, 1], post: [7_995_000, 1_000_100, 1] }),
    )!
    expect(summarizeTx(tx, ME)).toMatchObject({ direction: 'in', solLamports: '1000000', counterparty: SHOP, tapsettle: false })
  })

  it('a fee-only transaction is "other", not a payment', () => {
    const tx = parseRawTx('sig3', raw({ keys: [{ pubkey: ME, signer: true }, { pubkey: SYS }], pre: [1_000_000, 1], post: [995_000, 1] }))!
    expect(summarizeTx(tx, ME).direction).toBe('other')
  })

  it('GET /api/wallet/:address/activity returns newest first with symbols, and 400s a bad address', async () => {
    const t1 = parseRawTx('sigA', raw({ keys: [{ pubkey: SHOP, signer: true }, { pubkey: ME }], pre: [9_000_000, 0], post: [7_995_000, 1_000_000] }))!
    const t2 = parseRawTx(
      'sigB',
      raw({
        keys: [{ pubkey: ME, signer: true }, { pubkey: SHOP }],
        pre: [1_000_000, 0],
        post: [995_000, 0],
        preTok: [{ owner: ME, mint: USDC_MINT, amount: '1000000' }],
        postTok: [{ owner: ME, mint: USDC_MINT, amount: '0' }, { owner: SHOP, mint: USDC_MINT, amount: '1000000' }],
      }),
    )!
    const { deps } = testDeps({ chain: fakeChain({ sigA: t1, sigB: t2 }, { [ME]: ['sigB', 'sigA'] }) })
    const app = createApp(deps.config, deps)
    const body = await (await app.request(`/api/wallet/${ME}/activity?cluster=devnet`)).json()
    expect(body.items.map((i: { signature: string }) => i.signature)).toEqual(['sigB', 'sigA'])
    expect(body.items[0].tokens[0]).toMatchObject({ symbol: 'USDC', amount: '-1000000' })
    expect((await app.request('/api/wallet/nope/activity')).status).toBe(400)
  })
})
