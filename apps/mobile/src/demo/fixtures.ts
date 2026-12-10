// Demo Mode data (brief §7.4 / plan §10). Prices, FX and rent stay LIVE; only the wallet's
// holdings and token accounts are simulated, so judges with an empty wallet still see every
// rule in action. Demo always runs on devnet and is labelled "Demo" everywhere.

import { getAddressDecoder } from '@solana/kit'

import type { PayableToken, PayableTokens } from '@/lib/api'
import { SKR_MINT, USDC_MINT } from '@/lib/constants'
import type { BurnVerdict, ScannedAccount } from '@/features/shortfall/types'

/** Receives demo payments. A public key only — nobody needs its secret. */
export const DEMO_MERCHANT = 'E3zXATq8rcGLxquY5axG1mrwc1aNJZEnSosUbAhLdSKj'
/** The simulated payer wallet shown when no wallet is connected in Demo Mode. */
export const DEMO_PAYER = '8SzAM2ZQWfdq7WKbY2yAw4pq46EVkZw9UMESfNDqjXKU'
/** Demo payer's SOL: deliberately below the 0.005 SOL gas reserve so the shortfall sheet appears. */
export const DEMO_SOL_LAMPORTS = 1_200_000n

/** Deterministic, valid demo addresses (32 bytes of `seed`). */
export function demoAddress(seed: number): string {
  return getAddressDecoder().decode(new Uint8Array(32).fill(seed % 256))
}

const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
const FAKE_SKR = 'DwqSMh7ooJp6qcFNumDEAvb69xAKMbutQoiAvNEpAPmU'

export function demoPayableTokens(targetUsd: number, solUsd: number, skrUsd: number): PayableTokens {
  const t = (p: Partial<PayableToken> & Pick<PayableToken, 'mint' | 'symbol' | 'name' | 'valueUsd'>): PayableToken => ({
    decimals: 6,
    imageUrl: null,
    balance: p.valueUsd / (p.priceUsd ?? 1),
    spendableUsd: p.valueUsd,
    priceUsd: 1,
    isCore: false,
    isSettlementAsset: false,
    liquidity: 'deep',
    gtScore: 80,
    pnlPct: null,
    pnlUsd: null,
    profitRatio: null,
    coversTarget: p.valueUsd * 0.99 >= targetUsd,
    bucket: 'ready',
    blockReason: null,
    headline: '',
    ...p,
  })
  const jupValue = Math.max(targetUsd * 2.2, 24)
  const profit = [
    t({
      mint: JUP,
      symbol: 'JUP',
      imageUrl: 'https://coin-images.coingecko.com/coins/images/34188/large/jup.png?1704266489',
      name: 'Jupiter',
      priceUsd: 0.41,
      valueUsd: jupValue,
      pnlPct: 31.4,
      pnlUsd: jupValue * (31.4 / 131.4),
      profitRatio: 31.4 / 131.4,
      bucket: 'profit',
      gtScore: 91,
      headline: 'Up +31.4% · Pay from profits · Deep liquidity',
    }),
  ]
  const ready = [
    t({
      mint: SKR_MINT,
      symbol: 'SKR',
      imageUrl: 'https://coin-images.coingecko.com/coins/images/70974/large/seeker-logo.jpg?1764922774',
      name: 'Seeker',
      priceUsd: skrUsd,
      valueUsd: targetUsd * 0.4,
      isCore: true,
      headline: 'Seeker token',
    }),
    t({
      mint: BONK,
      symbol: 'BONK',
      imageUrl: 'https://coin-images.coingecko.com/coins/images/28600/large/bonk.jpg?1696527587',
      name: 'Bonk',
      priceUsd: 0.00002,
      decimals: 5,
      valueUsd: targetUsd * 1.3,
      pnlPct: -12.2,
      pnlUsd: -targetUsd * 0.18,
      profitRatio: 0,
      headline: 'Down −12.2% · Deep liquidity',
    }),
    t({
      mint: '11111111111111111111111111111111',
      symbol: 'SOL',
      imageUrl: 'https://coin-images.coingecko.com/coins/images/4128/large/solana.png?1718769756',
      name: 'Solana',
      priceUsd: solUsd,
      decimals: 9,
      valueUsd: (Number(DEMO_SOL_LAMPORTS) / 1e9) * solUsd,
      spendableUsd: 0,
      isCore: true,
      headline: 'Kept for network fees',
    }),
    t({
      mint: USDC_MINT,
      symbol: 'USDC',
      imageUrl: 'https://coin-images.coingecko.com/coins/images/6319/large/USDC.png?1769615602',
      name: 'USD Coin',
      valueUsd: targetUsd * 0.3,
      isCore: true,
      isSettlementAsset: true,
      headline: 'Not enough for this bill',
    }),
  ]
  const blocked = [
    t({
      mint: FAKE_SKR,
      symbol: 'SKR',
      name: 'Seeker (impostor)',
      valueUsd: 312,
      liquidity: 'thin',
      gtScore: 42.9,
      bucket: 'blocked',
      blockReason: 'impostor',
      headline: 'Fake “SKR” — not the real Seeker token',
    }),
  ]
  return {
    buckets: { profit, ready, blocked },
    featured: profit[0]!,
    pnlAvailable: true,
    anyCoversTarget: true,
    hiddenCount: blocked.length,
    dustCount: 6,
    attribution: 'Market & safety data powered by CoinGecko',
  }
}

/**
 * Token accounts covering every reclaim rule. Lamports of "old" accounts follow the legacy
 * rent formula ((bytes + 128) × 3480 lamports × 2 years); the current minimum comes from live RPC.
 */
export function demoAccounts(): { accounts: ScannedAccount[]; verdicts: Map<string, BurnVerdict> } {
  const legacy = (bytes: number) => BigInt((bytes + 128) * 3480 * 2)
  let n = 0
  const id = () => demoAddress(100 + n++)
  const a = (p: Partial<ScannedAccount> & Pick<ScannedAccount, 'mint'>): ScannedAccount => ({
    address: id(),
    program: 'token',
    amount: 0n,
    decimals: 6,
    uiAmount: '0',
    lamports: legacy(165),
    space: 165n,
    isNative: false,
    frozen: false,
    withheldAmount: 0n,
    closeAuthority: null,
    ...p,
  })
  const DUST1 = demoAddress(1)
  const DUST2 = demoAddress(2)
  const UNIDX = demoAddress(3)
  const NFT = demoAddress(4)
  const FROZEN = demoAddress(5)
  const T22 = demoAddress(6)
  const accounts = [
    a({ mint: USDC_MINT, amount: 2_500_000n, uiAmount: '2.5' }), // protected; trapped rent only
    a({ mint: JUP, amount: 58_000_000n, uiAmount: '58' }), // protected; trapped rent only
    a({ mint: demoAddress(7) }), // empty → close
    a({ mint: demoAddress(8) }),
    a({ mint: DUST1, amount: 1_200n, uiAmount: '0.0012' }), // safe dust
    a({ mint: DUST2, amount: 90_000n, uiAmount: '0.09' }),
    a({ mint: UNIDX, amount: 5_000_000n, uiAmount: '5' }), // unindexed: manual only
    a({ mint: NFT, amount: 1n, decimals: 0, uiAmount: '1' }), // NFT: never
    a({ mint: FROZEN, amount: 10n, uiAmount: '0.00001', frozen: true }), // frozen: never
    a({
      mint: T22,
      program: 'token2022',
      space: 182n,
      lamports: legacy(182),
      amount: 4n,
      uiAmount: '0.000004',
      withheldAmount: 2n,
    }),
    a({
      mint: 'So11111111111111111111111111111111111111112',
      isNative: true,
      amount: 3_100_000n,
      uiAmount: '0.0031',
      decimals: 9,
      lamports: legacy(165) + 3_100_000n,
    }),
  ]
  const v = (
    mint: string,
    verdict: BurnVerdict['verdict'],
    reason: string,
    symbol: string,
    balanceUsd: number | null,
  ): [string, BurnVerdict] => [mint, { mint, verdict, reason, symbol, balanceUsd }]
  const verdicts = new Map<string, BurnVerdict>([
    v(USDC_MINT, 'PROTECTED_DO_NOT_BURN', 'Core asset', 'USDC', 2.5),
    v(JUP, 'PROTECTED_DO_NOT_BURN', 'Worth keeping ($23.78)', 'JUP', 23.78),
    v(DUST1, 'SAFE_TO_BURN', 'Dust: $0.0004, no liquidity', 'MEOW', 0.0004),
    v(DUST2, 'SAFE_TO_BURN', 'Dust: $0.003, GT score 21', 'PEPE2', 0.003),
    v(UNIDX, 'UNINDEXED_MANUAL_ONLY', 'Not indexed by CoinGecko', null as unknown as string, null),
    v(NFT, 'PROTECTED_DO_NOT_BURN', 'NFT', 'Seeker Pass', null),
    v(FROZEN, 'SAFE_TO_BURN', 'Dust', 'FRZ', 0),
    v(T22, 'SAFE_TO_BURN', 'Dust', 'FEE22', 0),
  ])
  return { accounts, verdicts }
}
