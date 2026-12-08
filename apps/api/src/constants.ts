// Canonical Solana mainnet addresses (verified 2026-12-08).
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export const SKR_MINT = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'
export const WSOL_MINT = 'So11111111111111111111111111111111111111112'
/** CoinGecko wallet balances report native SOL under the System Program address. */
export const NATIVE_SOL_ID = '11111111111111111111111111111111'
export const USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'

/** Circle's devnet USDC (Demo Mode / judge testing on devnet). SKR has no devnet mint. */
export const DEVNET_USDC_MINT = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU'

export const SETTLEMENT_MINTS = { USDC: USDC_MINT, SKR: SKR_MINT } as const
export type SettlementAsset = keyof typeof SETTLEMENT_MINTS
export const SETTLEMENT_DECIMALS: Record<SettlementAsset, number> = { USDC: 6, SKR: 6 }

export const SUPPORTED_FIATS = ['USD', 'EUR', 'GBP', 'NGN', 'PHP', 'BRL', 'CAD', 'AUD'] as const
export type FiatCode = (typeof SUPPORTED_FIATS)[number]

/**
 * Symbols that are only legitimate at one mint. A holding that uses one of these symbols at
 * any other mint is treated as an impostor (seen in the wild: a fake "SKR" with $11k of
 * fake liquidity).
 */
export const PROTECTED_SYMBOLS: Record<string, readonly string[]> = {
  USDC: [USDC_MINT],
  SKR: [SKR_MINT],
  SOL: [NATIVE_SOL_ID, WSOL_MINT],
  WSOL: [WSOL_MINT],
  USDT: [USDT_MINT],
}

export const ATTRIBUTION = 'Market & safety data powered by CoinGecko' as const
