import { describe, expect, it } from 'vitest'

import { createApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'

describe('config', () => {
  it('accepts either CoinGecko key name and never requires it at load', () => {
    expect(loadConfig({ COINGECKO_API_KEY: 'a' }).coingeckoApiKey).toBe('a')
    expect(loadConfig({ COINGECKO_PRO_API_KEY: 'b' }).coingeckoApiKey).toBe('b')
    expect(loadConfig({}).coingeckoApiKey).toBeNull()
  })
  it('parses the dev SGT allowlist and ignores the placeholder Jupiter key', () => {
    const c = loadConfig({ DEV_SGT_ALLOWLIST: ' a, b ,', JUPITER_API_KEY: 'optional_jupiter_api_key' })
    expect(c.devSgtAllowlist).toEqual(['a', 'b'])
    expect(c.jupiterApiKey).toBeNull()
  })
})

describe('GET /health', () => {
  it('reports ok without leaking secrets', async () => {
    const res = await createApp(loadConfig({ COINGECKO_API_KEY: 'CG-secret' })).request('/health')
    expect(res.status).toBe(200)
    const text = await res.text()
    expect(text).not.toContain('CG-secret')
    expect(JSON.parse(text)).toMatchObject({ ok: true, coingeckoConfigured: true })
  })
  it('returns JSON 404 for unknown routes', async () => {
    const res = await createApp(loadConfig({})).request('/nope')
    expect(res.status).toBe(404)
  })
})
