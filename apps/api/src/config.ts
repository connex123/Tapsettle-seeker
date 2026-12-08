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
})

export type Config = {
  port: number
  coingeckoApiKey: string | null
  mainnetRpcUrl: string
  devnetRpcUrl: string
  jupiterApiKey: string | null
  devSgtAllowlist: string[]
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
  }
}
