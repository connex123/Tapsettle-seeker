import { randomBytes } from 'node:crypto'

import { z } from 'zod'

const csv = z
  .string()
  .optional()
  .transform((v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : []))

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(8787),
  COINGECKO_API_KEY: z.string().min(1).optional(),
  COINGECKO_PRO_API_KEY: z.string().min(1).optional(),
  SOLANA_MAINNET_RPC_URL: z.string().url().default('https://api.mainnet-beta.solana.com'),
  SOLANA_DEVNET_RPC_URL: z.string().url().default('https://api.devnet.solana.com'),
  JUPITER_API_KEY: z.string().optional(),
  DEV_SGT_ALLOWLIST: csv,
  /** SIWS domain/uri must match the app identity Seeker Connect presents to the wallet. */
  SIWS_DOMAIN: z.string().min(1).default('connex123.github.io'),
  SIWS_URI: z.string().url().default('https://connex123.github.io/tapsettle-seeker'),
  /** HMAC secret for session tokens. Random per boot when unset (sessions reset on restart). */
  SESSION_SECRET: z.string().min(32).optional(),
  /** Optional Jupiter referral account for the non-verified-merchant fee (D6). */
  JUPITER_REFERRAL_ACCOUNT: z.string().optional(),
})

export type Config = {
  port: number
  coingeckoApiKey: string | null
  mainnetRpcUrl: string
  devnetRpcUrl: string
  jupiterApiKey: string | null
  devSgtAllowlist: string[]
  siwsDomain: string
  siwsUri: string
  sessionSecret: string
  jupiterReferralAccount: string | null
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const e = EnvSchema.parse(env)
  return {
    port: e.PORT,
    coingeckoApiKey: e.COINGECKO_API_KEY ?? e.COINGECKO_PRO_API_KEY ?? null,
    mainnetRpcUrl: e.SOLANA_MAINNET_RPC_URL,
    devnetRpcUrl: e.SOLANA_DEVNET_RPC_URL,
    jupiterApiKey: e.JUPITER_API_KEY && !e.JUPITER_API_KEY.startsWith('optional') ? e.JUPITER_API_KEY : null,
    devSgtAllowlist: e.DEV_SGT_ALLOWLIST,
    siwsDomain: e.SIWS_DOMAIN,
    siwsUri: e.SIWS_URI,
    sessionSecret: e.SESSION_SECRET ?? randomBytes(32).toString('hex'),
    jupiterReferralAccount: e.JUPITER_REFERRAL_ACCOUNT || null,
  }
}
