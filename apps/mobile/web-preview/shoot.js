// Web preview screenshot pass: onboarding -> demo -> every screen by URL, plus the showcase flows.
const { chromium } = require('playwright')
const OUT = process.argv[2] || 'web-preview/shots',
  BASE = process.argv[3] || 'http://127.0.0.1:8089'
;(async () => {
  const browser = await chromium.launch({
    proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined,
  })
  const ctx = await browser.newContext({
    viewport: { width: 392, height: 852 },
    deviceScaleFactor: Number(process.env.DSF || 1),
    isMobile: true,
    hasTouch: true,
  })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 300))
  })
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + String(e).slice(0, 300)))
  const shot = async (name, wait = 3000) => {
    await page.waitForTimeout(wait)
    await page.screenshot({ path: `${OUT}/${name}.png` })
    console.log('shot', name)
  }
  const scroll = async (dy) => {
    await page.mouse.move(196, 420)
    await page.mouse.wheel(0, dy)
  }
  const tap = async (t) => {
    try {
      await page.getByText(t, { exact: false }).first().click({ timeout: 8000 })
      return true
    } catch {
      console.log('missing:', t)
      return false
    }
  }
  const go = async (p) => {
    await page.goto(BASE + p, { waitUntil: 'networkidle' }).catch(() => {})
  }

  await go('/')
  await shot('01-onboarding')
  await tap('Try the demo')
  await shot('01b-after-demo')
  for (const [p, n] of [
    ['/pay', '02-pay'],
    ['/receive', '04-receive'],
    ['/wallet', '05-wallet'],
    ['/receipts', '07-receipts'],
    ['/profile', '08-profile'],
    ['/recover', '09-recover'],
  ]) {
    await go(p)
    await shot(n)
    await scroll(700)
    await shot(n + '-s1', 1200)
    if (p !== '/receipts') {
      await scroll(800)
      await shot(n + '-s2', 1200)
    }
  }
  await go('/pay')
  await page.waitForTimeout(2500)
  if (await tap('Try a sample payment')) await shot('10-sample-checkout', 4000)
  await go('/pay')
  await page.waitForTimeout(2500)
  if (await tap('Try a fake QR')) await shot('11-fake-qr', 4000)
  await go('/receive')
  await page.waitForTimeout(2500)
  for (const k of ['2', '5']) await tap(k)
  await shot('12-receive-typed', 1000)
  await scroll(600)
  await shot('12b-receive-typed-scrolled', 800)
  if (await tap('Send a payment link')) await shot('13-payment-link', 4000)
  console.log('ERRORS', errors.length)
  for (const e of [...new Set(errors)].slice(0, 15)) console.log(' -', e)
  await browser.close()
})()
