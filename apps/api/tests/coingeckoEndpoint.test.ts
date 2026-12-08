import { describe, expect, it } from 'vitest'

import { loadConfig } from '../src/config.js'
import {
  COINGECKO_PRO_BASE_URL,
  coingeckoProHeaders,
  coingeckoProUrl,
} from '../src/services/coingeckoEndpoint.js'

describe('CoinGecko Pro endpoint', () => {
  it('always targets pro-api, never the public demo host', () => {
    expect(COINGECKO_PRO_BASE_URL).toBe('https://pro-api.coingecko.com/api/v3')
    const url = coingeckoProUrl('/simple/price', { ids: 'solana', vs_currencies: 'usd' })
    expect(url.host).toBe('pro-api.coingecko.com')
    expect(url.pathname).toBe('/api/v3/simple/price')
    expect(url.host).not.toBe('api.coingecko.com')
  })

  it('rejects absolute or protocol-relative paths that could redirect the request', () => {
    expect(() => coingeckoProUrl('https://evil.example/x')).toThrow()
    expect(() => coingeckoProUrl('//evil.example/x')).toThrow()
  })

  it.each([
    ['COINGECKO_API_KEY', { COINGECKO_API_KEY: 'k1' }],
    ['COINGECKO_PRO_API_KEY', { COINGECKO_PRO_API_KEY: 'k1' }],
  ])('sends x-cg-pro-api-key when the key is set as %s', (_name, env) => {
    const key = loadConfig(env).coingeckoApiKey!
    const headers = coingeckoProHeaders(key)
    expect(headers['x-cg-pro-api-key']).toBe('k1')
    expect(headers).not.toHaveProperty('x-cg-demo-api-key')
  })

  it('refuses to build headers without a key', () => {
    expect(() => coingeckoProHeaders('')).toThrow()
  })
})
