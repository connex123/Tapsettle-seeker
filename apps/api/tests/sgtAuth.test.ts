import { generateKeyPairSigner, type KeyPairSigner } from '@solana/kit'
import { createSignInMessage } from '@solana/wallet-standard-util'
import { describe, expect, it } from 'vitest'

import { createApp } from '../src/app.js'
import { IdentityService } from '../src/services/identity.js'
import { SgtAuth, type SiwsPayload } from '../src/services/sgtAuth.js'
import { fakeSeekerReader, testDeps } from './helpers.js'

/** What a wallet does for signIn: build the SIWS text for the payload + address and sign it. */
async function walletSignIn(signer: KeyPairSigner, payload: SiwsPayload & Record<string, unknown>, addressOverride?: string) {
  const input = { ...payload, address: addressOverride ?? signer.address }
  const signedMessage = createSignInMessage(input)
  const [sigs] = await signer.signMessages([{ content: signedMessage, signatures: {} }])
  const signature = sigs![signer.address]!
  return { signedMessage: Array.from(signedMessage), signature: Array.from(signature as Uint8Array) }
}

async function setup(opts: { sgt?: Record<string, bigint[]>; allow?: string[]; fail?: boolean } = {}) {
  // Start at real time: session JWTs are checked against the wall clock, so a fixed date would expire.
  let t = Date.now()
  const identity = new IdentityService(fakeSeekerReader({}, {}, opts.sgt ?? {}, opts.fail), opts.allow ?? [])
  const auth = new SgtAuth({ domain: 'connex123.github.io', uri: 'https://connex123.github.io/Tapsettle-seeker', sessionSecret: 'x'.repeat(32), identity, now: () => t })
  return { auth, advance: (ms: number) => (t += ms) }
}

describe('SIWS + SGT verification', () => {
  it('issues a fully pinned payload (mainnet chainId, server domain, 5-min expiry)', async () => {
    const { auth } = await setup()
    const p = auth.issue()
    expect(p).toMatchObject({ domain: 'connex123.github.io', chainId: 'solana:mainnet', version: '1' })
    expect(p.nonce).toMatch(/^[0-9a-f]{32}$/)
    expect(Date.parse(p.expirationTime) - Date.parse(p.issuedAt)).toBe(5 * 60_000)
    expect(auth.issue().nonce).not.toBe(p.nonce)
  })

  it('verifies a Seeker holder and returns their member number + a session', async () => {
    const signer = await generateKeyPairSigner()
    const { auth } = await setup({ sgt: { [signer.address]: [9001n, 4821n] } })
    const payload = auth.issue()
    const r = await auth.verify({ address: signer.address, nonce: payload.nonce, ...(await walletSignIn(signer, payload)) })
    expect(r.sgt).toEqual({ verified: true, memberNumber: 4821, devPreview: false })
    const session = await auth.readSession(r.token)
    expect(session).toMatchObject({ sub: signer.address, sgt: true, member: 4821 })
  })

  it('verifies the signature but reports no badge for a wallet without an SGT', async () => {
    const signer = await generateKeyPairSigner()
    const { auth } = await setup()
    const payload = auth.issue()
    const r = await auth.verify({ address: signer.address, nonce: payload.nonce, ...(await walletSignIn(signer, payload)) })
    expect(r.sgt.verified).toBe(false)
  })

  it('rejects a replayed nonce (single use)', async () => {
    const signer = await generateKeyPairSigner()
    const { auth } = await setup()
    const payload = auth.issue()
    const body = { address: signer.address, nonce: payload.nonce, ...(await walletSignIn(signer, payload)) }
    await auth.verify(body)
    await expect(auth.verify(body)).rejects.toMatchObject({ code: 'bad_nonce' })
  })

  it('rejects an expired nonce', async () => {
    const signer = await generateKeyPairSigner()
    const { auth, advance } = await setup()
    const payload = auth.issue()
    const signed = await walletSignIn(signer, payload)
    advance(5 * 60_000 + 1)
    await expect(auth.verify({ address: signer.address, nonce: payload.nonce, ...signed })).rejects.toMatchObject({ code: 'bad_nonce' })
  })

  it('rejects a message signed for another domain or a devnet chainId', async () => {
    const signer = await generateKeyPairSigner()
    const { auth } = await setup()
    const p1 = auth.issue()
    const evil = await walletSignIn(signer, { ...p1, domain: 'evil.example' })
    await expect(auth.verify({ address: signer.address, nonce: p1.nonce, ...evil })).rejects.toMatchObject({ code: 'bad_signature' })
    const p2 = auth.issue()
    const devnet = await walletSignIn(signer, { ...p2, chainId: 'solana:devnet' as 'solana:mainnet' })
    await expect(auth.verify({ address: signer.address, nonce: p2.nonce, ...devnet })).rejects.toMatchObject({ code: 'bad_signature' })
  })

  it("rejects an attacker's key signing a message that names a Seeker owner's address", async () => {
    const victim = await generateKeyPairSigner()
    const attacker = await generateKeyPairSigner()
    const { auth } = await setup({ sgt: { [victim.address]: [1n] } })
    const payload = auth.issue()
    const forged = await walletSignIn(attacker, payload, victim.address) // text names the victim
    await expect(auth.verify({ address: victim.address, nonce: payload.nonce, ...forged })).rejects.toMatchObject({ code: 'bad_signature' })
  })

  it('rejects a tampered signed message', async () => {
    const signer = await generateKeyPairSigner()
    const { auth } = await setup()
    const payload = auth.issue()
    const s = await walletSignIn(signer, payload)
    s.signedMessage[10] = (s.signedMessage[10]! + 1) % 256
    await expect(auth.verify({ address: signer.address, nonce: payload.nonce, ...s })).rejects.toMatchObject({ code: 'bad_signature' })
  })

  it('rejects malformed input before touching crypto', async () => {
    const { auth } = await setup()
    const p = auth.issue()
    const addr = (await generateKeyPairSigner()).address
    await expect(auth.verify({ address: addr, nonce: p.nonce, signature: [1, 2], signedMessage: [1] })).rejects.toMatchObject({ code: 'malformed' })
    await expect(auth.verify({ address: 'zzz', nonce: p.nonce, signature: Array(64).fill(0), signedMessage: [1] })).rejects.toMatchObject({ code: 'malformed' })
  })

  it('DEV_SGT_ALLOWLIST previews the badge without an SGT (flagged devPreview)', async () => {
    const signer = await generateKeyPairSigner()
    const { auth } = await setup({ allow: [signer.address] })
    const payload = auth.issue()
    const r = await auth.verify({ address: signer.address, nonce: payload.nonce, ...(await walletSignIn(signer, payload)) })
    expect(r.sgt).toEqual({ verified: true, memberNumber: null, devPreview: true })
  })

  it('an RPC outage throws instead of reporting "not a Seeker"', async () => {
    const signer = await generateKeyPairSigner()
    const { auth } = await setup({ fail: true })
    const payload = auth.issue()
    await expect(auth.verify({ address: signer.address, nonce: payload.nonce, ...(await walletSignIn(signer, payload)) })).rejects.toThrow('rpc down')
  })

  it('rejects forged or expired session tokens', async () => {
    const { auth } = await setup()
    expect(await auth.readSession('not-a-jwt')).toBeNull()
    const other = new SgtAuth({ domain: 'd', uri: 'https://d', sessionSecret: 'y'.repeat(32), identity: { sgt: async () => ({ verified: true, memberNumber: 1, devPreview: false }) } })
    const forged = await other.sessionToken('addr', { verified: true, memberNumber: 1, devPreview: false })
    expect(await auth.readSession(forged)).toBeNull()
  })
})

describe('identity + SIWS routes', () => {
  it('full HTTP flow: nonce -> wallet signIn -> verify -> badge + session', async () => {
    const signer = await generateKeyPairSigner()
    const { deps } = testDeps()
    deps.identity = new IdentityService(fakeSeekerReader({}, {}, { [signer.address]: [4821n] }))
    deps.auth = new SgtAuth({ domain: deps.config.siwsDomain, uri: deps.config.siwsUri, sessionSecret: deps.config.sessionSecret, identity: deps.identity })
    const app = createApp(deps.config, deps)
    const payload = (await (await app.request('/api/siws/nonce', { method: 'POST' })).json()) as SiwsPayload
    const signed = await walletSignIn(signer, payload)
    const res = await app.request('/api/siws/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ address: signer.address, nonce: payload.nonce, ...signed }),
    })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.badge).toBe('Verified Seeker Merchant · 0% Fee')
    const me = await app.request('/api/session', { headers: { authorization: `Bearer ${body.token}` } })
    expect((await me.json()).member).toBe(4821)
    const again = await app.request('/api/siws/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ address: signer.address, nonce: payload.nonce, ...signed }),
    })
    expect(again.status).toBe(401)
  })

  it('connected-wallet flow: nonce with address -> signMessages on the returned text -> verify', async () => {
    const signer = await generateKeyPairSigner()
    const { deps } = testDeps()
    deps.identity = new IdentityService(fakeSeekerReader({}, {}, { [signer.address]: [4821n] }))
    deps.auth = new SgtAuth({ domain: deps.config.siwsDomain, uri: deps.config.siwsUri, sessionSecret: deps.config.sessionSecret, identity: deps.identity })
    const app = createApp(deps.config, deps)
    const res = await app.request('/api/siws/nonce', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ address: signer.address }),
    })
    const issued = (await res.json()) as SiwsPayload & { message: string }
    expect(issued.message).toContain(`${deps.config.siwsDomain} wants you to sign in with your Solana account:\n${signer.address}`)
    expect(issued.message).toContain(`Nonce: ${issued.nonce}`)
    // A plain signMessages request: the wallet signs exactly these bytes.
    const content = new TextEncoder().encode(issued.message)
    const [sigs] = await signer.signMessages([{ content, signatures: {} }])
    const verify = await app.request('/api/siws/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ address: signer.address, nonce: issued.nonce, signedMessage: Array.from(content), signature: Array.from(sigs![signer.address] as Uint8Array) }),
    })
    expect(verify.status).toBe(200)
    expect((await verify.json()).badge).toBe('Verified Seeker Merchant · 0% Fee')
    // A bad address is a 400, and no body still returns a plain payload.
    expect((await app.request('/api/siws/nonce', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"address":"nope"}' })).status).toBe(400)
    expect(await (await app.request('/api/siws/nonce', { method: 'POST' })).json()).not.toHaveProperty('message')
  })

  it('devnet sign-in: the payload names the wallet\'s network, and a wallet-built SIWS message verifies', async () => {
    const signer = await generateKeyPairSigner()
    const { deps } = testDeps()
    deps.identity = new IdentityService(fakeSeekerReader({}, {}, {}))
    deps.auth = new SgtAuth({ domain: deps.config.siwsDomain, uri: deps.config.siwsUri, sessionSecret: deps.config.sessionSecret, identity: deps.identity })
    const app = createApp(deps.config, deps)
    const res = await app.request('/api/siws/nonce', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cluster: 'devnet' }),
    })
    const payload = (await res.json()) as SiwsPayload
    expect(payload.chainId).toBe('solana:devnet')
    // What a wallet (or the MWA sign-in fallback) does: build the text for its own account, sign it.
    const signed = await walletSignIn(signer, payload)
    const verify = await app.request('/api/siws/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ address: signer.address, nonce: payload.nonce, ...signed }),
    })
    expect(verify.status).toBe(200)
    const body = await verify.json()
    expect(body.sgt.verified).toBe(false)
    expect(body.badge).toBeNull()
    expect(typeof body.token).toBe('string')
  })

  it('.skr resolve/reverse: primary name, 404 unknown, 400 invalid, 503 on RPC outage', async () => {
    const owner = (await generateKeyPairSigner()).address
    const { deps } = testDeps()
    deps.identity = new IdentityService(fakeSeekerReader({ ada: owner }, { [owner]: 'ada.skr' }, { [owner]: [77n] }))
    const app = createApp(deps.config, deps)
    const r = await (await app.request('/api/identity/resolve/Ada.skr')).json()
    expect(r).toMatchObject({ handle: 'ada.skr', owner, sgt: { verified: true, memberNumber: 77 } })
    const rev = await (await app.request(`/api/identity/reverse/${owner}`)).json()
    expect(rev).toMatchObject({ skr: 'ada.skr', label: 'ada.skr' })
    expect((await app.request('/api/identity/resolve/nobody')).status).toBe(404)
    expect((await app.request('/api/identity/resolve/a.b.skr')).status).toBe(400)
    deps.identity = new IdentityService(fakeSeekerReader({}, {}, {}, true))
    expect((await createApp(deps.config, deps).request(`/api/identity/reverse/${owner}`)).status).toBe(503)
  })
})
