import { address } from '@solana/kit'

import { scanTokenAccounts } from '@/features/shortfall/scan'
import type { ScannedAccount } from '@/features/shortfall/types'
import type { PayableToken, PayableTokens } from '@/lib/api'
import { GAS_RESERVE_LAMPORTS } from '@/lib/constants'
import { rpcFor } from '@/lib/rpc'

/**
 * Devnet holdings, read straight from Solana devnet.
 *
 * CoinGecko's wallet data only covers mainnet, so on devnet we read the chain ourselves: the SOL
 * balance plus every Token and Token-2022 account. Devnet tokens have no market of their own, so
 * only two are valued: devnet USDC at $1 and devnet SOL at the live SOL price. Anything else is a
 * test token with no price; it is counted, not listed. There are no swaps on devnet either, so a
 * payment can only use devnet USDC directly.
 */

/** Circle's devnet USDC: what devnet charges settle in (same mint the API uses). */
export const DEVNET_USDC_MINT = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU'
export const NATIVE_SOL = '11111111111111111111111111111111'

const USDC_LOGO = 'https://coin-images.coingecko.com/coins/images/6319/large/USDC.png?1769615602'
const SOL_LOGO = 'https://coin-images.coingecko.com/coins/images/4128/large/solana.png?1718769756'

export const NO_SWAP_ON_DEVNET = 'Devnet has no swaps: pay with devnet USDC'

function token(p: Partial<PayableToken> & Pick<PayableToken, 'mint' | 'symbol' | 'name'>): PayableToken {
  return {
    decimals: 6,
    imageUrl: null,
    balance: 0,
    spendableUsd: 0,
    valueUsd: 0,
    priceUsd: 0,
    isCore: true,
    isSettlementAsset: false,
    liquidity: 'deep',
    gtScore: null,
    pnlPct: null,
    pnlUsd: null,
    profitRatio: null,
    coversTarget: false,
    bucket: 'ready',
    blockReason: null,
    headline: '',
    ...p,
  }
}

/** Pure: turns a devnet scan into the same shape the mainnet backend returns. Exported for tests. */
export function buildDevnetHoldings(
  accounts: ScannedAccount[],
  lamports: bigint,
  opts: { solUsd: number; targetUsd?: number | null },
): PayableTokens {
  const target = opts.targetUsd ?? null
  // One balance per mint (a wallet can hold several accounts of the same mint).
  const byMint = new Map<string, { amount: bigint; decimals: number }>()
  let unpriced = 0
  let nfts = 0
  for (const a of accounts) {
    if (a.isNative) continue // wrapped SOL: never shown as its own token
    if (a.decimals === 0) {
      if (a.amount > 0n) nfts++
      continue
    }
    if (a.amount === 0n) continue
    const prev = byMint.get(a.mint)
    byMint.set(a.mint, { amount: (prev?.amount ?? 0n) + a.amount, decimals: a.decimals })
  }

  const ready: PayableToken[] = []
  const usdc = byMint.get(DEVNET_USDC_MINT)
  if (usdc) {
    const balance = Number(usdc.amount) / 10 ** usdc.decimals
    ready.push(
      token({
        mint: DEVNET_USDC_MINT,
        symbol: 'USDC',
        name: 'USD Coin (devnet)',
        decimals: usdc.decimals,
        imageUrl: USDC_LOGO,
        balance,
        priceUsd: 1,
        valueUsd: balance,
        spendableUsd: balance,
        isSettlementAsset: true,
        coversTarget: target !== null && balance >= target,
        headline: 'Devnet test USDC',
      }),
    )
  }
  for (const mint of byMint.keys()) if (mint !== DEVNET_USDC_MINT) unpriced++

  const sol = Number(lamports) / 1e9
  const spendableSol = Math.max(0, Number(lamports - GAS_RESERVE_LAMPORTS) / 1e9)
  if (lamports > 0n) {
    ready.push(
      token({
        mint: NATIVE_SOL,
        symbol: 'SOL',
        name: 'Solana (devnet)',
        decimals: 9,
        imageUrl: SOL_LOGO,
        balance: sol,
        priceUsd: opts.solUsd,
        valueUsd: sol * opts.solUsd,
        spendableUsd: spendableSol * opts.solUsd,
        // No swaps on devnet, so SOL can't pay a USDC bill.
        coversTarget: false,
        headline: target !== null ? NO_SWAP_ON_DEVNET : 'Devnet SOL, valued at the live SOL price',
      }),
    )
  }

  return {
    buckets: { profit: [], ready, blocked: [] },
    featured: null,
    pnlAvailable: false,
    anyCoversTarget: ready.some((t) => t.coversTarget),
    hiddenCount: nfts,
    dustCount: unpriced + nfts,
    attribution: 'Balances read from Solana devnet',
  }
}

export async function loadDevnetHoldings(
  owner: string,
  opts: { solUsd: number; targetUsd?: number | null },
): Promise<PayableTokens> {
  const rpc = rpcFor('devnet')
  const [accounts, { value: lamports }] = await Promise.all([
    scanTokenAccounts(rpc, address(owner)),
    rpc.getBalance(address(owner), { commitment: 'confirmed' }).send(),
  ])
  return buildDevnetHoldings(accounts, lamports, opts)
}
