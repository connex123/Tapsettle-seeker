// CoinGecko Analyst (Pro) plan endpoints. Never the public demo host (api.coingecko.com):
// the Analyst key is only valid on pro-api, and the header name differs.
export const COINGECKO_PRO_BASE_URL = 'https://pro-api.coingecko.com/api/v3' as const
export const COINGECKO_PRO_KEY_HEADER = 'x-cg-pro-api-key' as const
export const COINGECKO_WS_URL = 'wss://stream.coingecko.com/v1' as const

/** Builds a Pro REST URL. `path` must start with '/' and is never an absolute URL. */
export function coingeckoProUrl(path: string, query?: Record<string, string>): URL {
  if (!path.startsWith('/') || path.startsWith('//')) throw new Error(`Invalid CoinGecko path: ${path}`)
  const url = new URL(COINGECKO_PRO_BASE_URL + path)
  for (const [k, v] of Object.entries(query ?? {})) url.searchParams.set(k, v)
  return url
}

/** Auth headers for every Pro REST call. The key comes from config, which accepts either env var name. */
export function coingeckoProHeaders(apiKey: string): Record<string, string> {
  if (!apiKey) throw new Error('CoinGecko API key is not configured')
  return { accept: 'application/json', [COINGECKO_PRO_KEY_HEADER]: apiKey }
}
