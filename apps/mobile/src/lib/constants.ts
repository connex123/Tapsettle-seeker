import { address } from '@solana/kit'

// Canonical Solana mainnet addresses (verified 2026-12-08).
export const USDC_MINT = address('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')
export const SKR_MINT = address('SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3')
export const WSOL_MINT = address('So11111111111111111111111111111111111111112')
export const SGT_GROUP = address('GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te')
export const TOKEN_PROGRAM = address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
export const TOKEN_2022_PROGRAM = address('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb')

export const SETTLEMENT_MINTS = { USDC: USDC_MINT, SKR: SKR_MINT } as const
export const SETTLEMENT_DECIMALS = { USDC: 6, SKR: 6 } as const

export const SUPPORTED_FIATS = ['USD', 'EUR', 'GBP', 'NGN', 'PHP', 'BRL', 'CAD', 'AUD'] as const
export type FiatCode = (typeof SUPPORTED_FIATS)[number]

/** Lamports always left in the payer's wallet for fees. */
export const GAS_RESERVE_LAMPORTS = 5_000_000n
