import { describe, expect, it } from 'vitest'

import { createApp } from '../src/app.js'
import { testDeps } from './helpers.js'

describe('/api/fx', () => {
  it('returns settlement asset prices in the requested fiat with attribution', async () => {
    const { deps } = testDeps()
    const res = await createApp(deps.config, deps).request('/api/fx?fiat=ngn')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.fiat).toBe('NGN')
    expect(body.prices.USDC).toBe(1367.23)
    expect(body.prices.SKR).toBeCloseTo(0.00878845 * (1367.23 / 0.999722), 6)
    expect(body.attribution).toBe('Market & safety data powered by CoinGecko')
  })

  it('converts a bill to exact token amounts', async () => {
    const { deps } = testDeps()
    const res = await createApp(deps.config, deps).request('/api/fx/convert?fiat=NGN&amount=15000&asset=USDC')
    const body = await res.json()
    expect(body.tokenAmount).toBe('10.971088')
    expect(body.tokenAmountAtomic).toBe('10971088')
  })

  it('rejects unsupported fiat and malformed amounts with 400', async () => {
    const { deps } = testDeps()
    const app = createApp(deps.config, deps)
    expect((await app.request('/api/fx?fiat=JPY')).status).toBe(400)
    expect((await app.request('/api/fx/convert?fiat=USD&amount=1e9')).status).toBe(400)
  })

  it('maps upstream failure to 502 without leaking details', async () => {
    const { deps } = testDeps({}, [])
    const res = await createApp(deps.config, deps).request('/api/fx')
    expect(res.status).toBe(502)
    expect(await res.text()).not.toContain('CG-test-key')
  })
})
