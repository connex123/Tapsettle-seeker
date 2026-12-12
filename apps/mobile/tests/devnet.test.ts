import { describe, expect, it } from 'vitest'

import { buildDevnetHoldings, DEVNET_USDC_MINT, NATIVE_SOL, NO_SWAP_ON_DEVNET } from '../src/data/devnet-holdings'
import type { ScannedAccount } from '../src/features/shortfall/types'

const acct = (p: Partial<ScannedAccount> & Pick<ScannedAccount, 'mint' | 'amount' | 'decimals'>): ScannedAccount => ({
  address: `acct-${p.mint}-${p.amount}`,
  program: 'token',
  uiAmount: '0',
  lamports: 2_039_280n,
  space: 165n,
  isNative: false,
  frozen: false,
  withheldAmount: 0n,
  closeAuthority: null,
  ...p,
})

describe('devnet holdings', () => {
  it('values devnet USDC at $1 and SOL at the live price, summing accounts per mint', () => {
    const h = buildDevnetHoldings(
      [
        acct({ mint: DEVNET_USDC_MINT, amount: 7_500_000n, decimals: 6 }),
        acct({ mint: DEVNET_USDC_MINT, amount: 2_500_000n, decimals: 6 }),
      ],
      2_000_000_000n,
      { solUsd: 150, targetUsd: 8 },
    )
    const usdc = h.buckets.ready.find((t) => t.mint === DEVNET_USDC_MINT)!
    expect(usdc.balance).toBe(10)
    expect(usdc.valueUsd).toBe(10)
    expect(usdc.isSettlementAsset).toBe(true)
    expect(usdc.coversTarget).toBe(true)
    const sol = h.buckets.ready.find((t) => t.mint === NATIVE_SOL)!
    expect(sol.valueUsd).toBe(300)
    // No swaps on devnet: SOL never pays a USDC bill, and says why.
    expect(sol.coversTarget).toBe(false)
    expect(sol.headline).toBe(NO_SWAP_ON_DEVNET)
    expect(h.anyCoversTarget).toBe(true)
    expect(h.pnlAvailable).toBe(false)
  })

  it('counts unpriced test tokens and NFTs instead of listing them, and skips wrapped SOL and empty accounts', () => {
    const h = buildDevnetHoldings(
      [
        acct({ mint: 'TestToken111', amount: 5n, decimals: 6 }),
        acct({ mint: 'Nft111', amount: 1n, decimals: 0 }),
        acct({ mint: 'So11111111111111111111111111111111111111112', amount: 10n, decimals: 9, isNative: true }),
        acct({ mint: 'Empty111', amount: 0n, decimals: 6 }),
      ],
      0n,
      { solUsd: 150 },
    )
    expect(h.buckets.ready).toHaveLength(0)
    expect(h.dustCount).toBe(2)
    expect(h.anyCoversTarget).toBe(false)
  })

  it('does not let USDC cover a bill it is too small for', () => {
    const h = buildDevnetHoldings([acct({ mint: DEVNET_USDC_MINT, amount: 1_000_000n, decimals: 6 })], 0n, {
      solUsd: 150,
      targetUsd: 5,
    })
    expect(h.buckets.ready[0]!.coversTarget).toBe(false)
  })
})
