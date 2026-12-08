import { randomBytes } from 'node:crypto'

import {
  appendTransactionMessageInstructions,
  compileTransaction,
  createNoopSigner,
  createTransactionMessage,
  getAddressDecoder,
  getTransactionEncoder,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  type Blockhash,
} from '@solana/kit'
import { describe, expect, it } from 'vitest'

import { batchReclaim } from '../src/features/shortfall/build'
import { BASE_FEE_LAMPORTS, buildOptions, planReclaim, solShortfall } from '../src/features/shortfall/plan'
import { toScannedAccount } from '../src/features/shortfall/scan'
import type { BurnVerdict, ScannedAccount } from '../src/features/shortfall/types'

const addr = () => getAddressDecoder().decode(randomBytes(32))
const OWNER = addr()
// Arbitrary test rent values; the app always reads rent live from RPC.
const RENT = 1_000_000n
const RENT_T22 = 1_200_000n
const rent = new Map([
  [165n, RENT],
  [182n, RENT_T22],
])

function acct(p: Partial<ScannedAccount> = {}): ScannedAccount {
  return {
    address: addr(),
    mint: addr(),
    program: 'token',
    amount: 0n,
    decimals: 6,
    uiAmount: '0',
    lamports: RENT,
    space: 165n,
    isNative: false,
    frozen: false,
    withheldAmount: 0n,
    closeAuthority: null,
    ...p,
  }
}
const verdict = (mint: string, v: BurnVerdict['verdict'], balanceUsd = 0.01): BurnVerdict => ({
  mint,
  verdict: v,
  reason: 'test',
  symbol: 'DUST',
  balanceUsd,
})

describe('buildOptions safety rules', () => {
  it('offers trapped rent above the live minimum without touching tokens', () => {
    const usdc = acct({ amount: 5_000_000n, lamports: RENT + 550_000n })
    const r = buildOptions({
      owner: OWNER,
      accounts: [usdc],
      rent,
      verdicts: new Map([[usdc.mint, verdict(usdc.mint, 'PROTECTED_DO_NOT_BURN')]]),
    })
    expect(r.options.map((o) => [o.kind, o.gainLamports])).toEqual([['withdraw_excess', 550_000n]])
    expect(r.excluded.map((e) => e.reason)).toEqual(['protected'])
    expect(r.safeLamports).toBe(550_000n)
  })

  it('closes empty accounts and keeps wrapped SOL opt-in only', () => {
    const empty = acct({ lamports: RENT + 550_000n })
    const wsol = acct({ isNative: true, amount: 3_000_000n, lamports: RENT + 3_000_000n })
    const r = buildOptions({ owner: OWNER, accounts: [empty, wsol], rent, verdicts: new Map() })
    expect(r.options.find((o) => o.kind === 'close_empty')!.gainLamports).toBe(RENT + 550_000n)
    const unwrap = r.options.find((o) => o.kind === 'unwrap')!
    expect(unwrap.autoSelectable).toBe(false)
    expect(r.options.some((o) => o.kind === 'burn_close')).toBe(false)
  })

  it.each([
    ['frozen', { frozen: true, amount: 5n }],
    ['nft', { decimals: 0, amount: 1n }],
    [
      'withheld_fee',
      { program: 'token2022' as const, space: 182n, lamports: RENT_T22, withheldAmount: 7n, amount: 5n },
    ],
    ['foreign_close_authority', { closeAuthority: addr(), amount: 5n }],
  ])('never burns %s accounts', (reason, p) => {
    const a = acct(p)
    const r = buildOptions({
      owner: OWNER,
      accounts: [a],
      rent,
      verdicts: new Map([[a.mint, verdict(a.mint, 'SAFE_TO_BURN')]]),
    })
    expect(r.options.some((o) => o.kind === 'burn_close')).toBe(false)
    expect(r.excluded[0]!.reason).toBe(reason)
  })

  it('never burns a token the oracle did not evaluate', () => {
    const a = acct({ amount: 5n })
    const r = buildOptions({ owner: OWNER, accounts: [a], rent, verdicts: new Map() })
    expect(r.options).toEqual([])
    expect(r.excluded[0]!.reason).toBe('not_evaluated')
  })

  it('makes unindexed tokens manual-only and safe dust auto', () => {
    const safe = acct({ amount: 5n })
    const unindexed = acct({ amount: 5n })
    const r = buildOptions({
      owner: OWNER,
      accounts: [safe, unindexed],
      rent,
      verdicts: new Map([
        [safe.mint, verdict(safe.mint, 'SAFE_TO_BURN')],
        [unindexed.mint, verdict(unindexed.mint, 'UNINDEXED_MANUAL_ONLY')],
      ]),
    })
    const burns = r.options.filter((o) => o.kind === 'burn_close')
    expect(burns.map((b) => [b.account.address, b.autoSelectable])).toEqual([
      [safe.address, true],
      [unindexed.address, false],
    ])
  })

  it('does not offer withdraw-excess on Token-2022 (not verified on mainnet)', () => {
    const a = acct({ program: 'token2022', space: 182n, lamports: RENT_T22 + 400_000n, amount: 5n })
    const r = buildOptions({
      owner: OWNER,
      accounts: [a],
      rent,
      verdicts: new Map([[a.mint, verdict(a.mint, 'PROTECTED_DO_NOT_BURN')]]),
    })
    expect(r.options).toEqual([])
  })

  it('refuses to plan without live rent for a size', () => {
    const a = acct({ space: 999n, amount: 5n })
    expect(() => buildOptions({ owner: OWNER, accounts: [a], rent, verdicts: new Map() })).toThrow(/live rent/)
  })
})

describe('planReclaim', () => {
  function wallet() {
    const excess = [1, 2, 3].map(() => acct({ amount: 9n, lamports: RENT + 550_000n }))
    const empty = acct({ lamports: RENT })
    const cheapDust = acct({ amount: 5n, lamports: RENT + 550_000n })
    const pricierDust = acct({ amount: 5n })
    const verdicts = new Map<string, BurnVerdict>([
      ...excess.map((a) => [a.mint, verdict(a.mint, 'PROTECTED_DO_NOT_BURN')] as const),
      [cheapDust.mint, verdict(cheapDust.mint, 'SAFE_TO_BURN', 0.01)],
      [pricierDust.mint, verdict(pricierDust.mint, 'SAFE_TO_BURN', 0.4)],
    ])
    return {
      scan: buildOptions({ owner: OWNER, accounts: [...excess, empty, cheapDust, pricierDust], rent, verdicts }),
      cheapDust,
      pricierDust,
    }
  }

  it('stops once need × 1.03 is covered', () => {
    const many = Array.from({ length: 5 }, () => acct({ lamports: RENT }))
    const scan = buildOptions({ owner: OWNER, accounts: many, rent, verdicts: new Map() })
    // need = 2 × RENT − fee: exactly 2 accounts would cover 1.00×, the 3% buffer needs a third.
    const p = planReclaim({ options: scan.options, needLamports: 2n * RENT - BASE_FEE_LAMPORTS })
    expect(p.selected).toHaveLength(3)
    expect(
      planReclaim({ options: scan.options, needLamports: 2n * RENT - BASE_FEE_LAMPORTS, bufferBps: 0n }).selected,
    ).toHaveLength(2)
  })

  it('covers small needs without destroying anything', () => {
    const { scan } = wallet()
    const p = planReclaim({ options: scan.options, needLamports: 1_500_000n })
    expect(p.covered).toBe(true)
    expect(p.valueLostUsd).toBe(0)
    expect(p.selected.every((o) => o.kind !== 'burn_close')).toBe(true)
    expect(p.netLamports).toBe(p.grossLamports - BASE_FEE_LAMPORTS)
  })

  it('burns the least valuable dust first, replacing its excess withdrawal', () => {
    const { scan, cheapDust, pricierDust } = wallet()
    const safe = scan.safeLamports
    const p = planReclaim({ options: scan.options, needLamports: safe + 500_000n })
    expect(p.covered).toBe(true)
    const burned = p.selected.filter((o) => o.kind === 'burn_close').map((o) => o.account.address)
    expect(burned).toEqual([cheapDust.address])
    expect(burned).not.toContain(pricierDust.address)
    expect(p.selected.filter((o) => o.account.address === cheapDust.address)).toHaveLength(1)
    expect(p.valueLostUsd).toBeCloseTo(0.01)
  })

  it('reports the remaining gap honestly when everything is not enough', () => {
    const { scan } = wallet()
    const p = planReclaim({ options: scan.options, needLamports: 100_000_000n })
    expect(p.covered).toBe(false)
    expect(p.remainingLamports).toBe(100_000_000n - p.netLamports)
  })

  it('never auto-picks opt-in options but always includes forced ones', () => {
    const wsol = acct({ isNative: true, amount: 2_000_000n, lamports: RENT + 2_000_000n })
    const scan = buildOptions({ owner: OWNER, accounts: [wsol], rent, verdicts: new Map() })
    expect(planReclaim({ options: scan.options, needLamports: 1n }).selected).toEqual([])
    const forced = planReclaim({ options: scan.options, needLamports: 1n, forcedIds: new Set([scan.options[0]!.id]) })
    expect(forced.selected.map((o) => o.kind)).toEqual(['unwrap'])
    expect(forced.covered).toBe(true)
  })

  it('skips actions that do not pay for their own fee', () => {
    const tiny = acct({ amount: 9n, lamports: RENT + 1_000n })
    const scan = buildOptions({
      owner: OWNER,
      accounts: [tiny],
      rent,
      verdicts: new Map([[tiny.mint, verdict(tiny.mint, 'PROTECTED_DO_NOT_BURN')]]),
    })
    expect(planReclaim({ options: scan.options, needLamports: 500n }).selected).toEqual([])
  })
})

describe('solShortfall', () => {
  it('keeps the gas reserve unless Jupiter pays gas', () => {
    const base = { solLamports: 3_000_000n, payLamports: 0n, feeLamports: 10_000n, reserveLamports: 5_000_000n }
    expect(solShortfall({ ...base, gasless: false })).toBe(2_010_000n)
    expect(solShortfall({ ...base, gasless: true })).toBe(0n)
    expect(solShortfall({ ...base, payLamports: 4_000_000n, gasless: true })).toBe(1_000_000n)
  })
})

describe('reclaim transactions', () => {
  it('fit within the 1232-byte limit at the maximum batch size', () => {
    const owner = createNoopSigner(OWNER)
    const dust = Array.from({ length: 13 }, () => acct({ amount: 5n }))
    const scan = buildOptions({
      owner: OWNER,
      accounts: dust,
      rent,
      verdicts: new Map(dust.map((a) => [a.mint, verdict(a.mint, 'SAFE_TO_BURN')])),
    })
    const batches = batchReclaim(scan.options, owner)
    expect(batches.map((b) => b.length)).toEqual([12, 12, 2])
    // and plain closes are capped at 10 accounts per transaction
    const empties = Array.from({ length: 23 }, () => acct())
    const closeScan = buildOptions({ owner: OWNER, accounts: empties, rent, verdicts: new Map() })
    expect(batchReclaim(closeScan.options, owner).map((b) => b.length)).toEqual([10, 10, 3])
    for (const ixs of batches) {
      const tx = compileTransaction(
        pipe(
          createTransactionMessage({ version: 0 }),
          (m) => setTransactionMessageFeePayerSigner(owner, m),
          (m) =>
            setTransactionMessageLifetimeUsingBlockhash(
              { blockhash: addr() as unknown as Blockhash, lastValidBlockHeight: 1n },
              m,
            ),
          (m) => appendTransactionMessageInstructions(ixs, m),
        ),
      )
      expect(getTransactionEncoder().encode(tx).length).toBeLessThanOrEqual(1232)
    }
  })
})

describe('scan mapper', () => {
  it('reads jsonParsed accounts incl. Token-2022 withheld fees and frozen state', () => {
    const mint = addr()
    const a = toScannedAccount(
      'Acc',
      {
        lamports: 2_100_000n,
        space: 182n,
        data: {
          parsed: {
            info: {
              mint,
              owner: OWNER,
              state: 'frozen',
              isNative: false,
              tokenAmount: { amount: '42', decimals: 2, uiAmountString: '0.42' },
              extensions: [{ extension: 'transferFeeAmount', state: { withheldAmount: 3 } }],
            },
          },
        },
      },
      'token2022',
    )!
    expect(a).toMatchObject({
      mint,
      amount: 42n,
      decimals: 2,
      frozen: true,
      withheldAmount: 3n,
      space: 182n,
      program: 'token2022',
    })
  })
})
