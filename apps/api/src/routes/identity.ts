import { Hono } from 'hono'
import { z } from 'zod'

import type { Deps } from '../deps.js'
import { normalizeHandle } from '../services/identity.js'
import { AuthError } from '../services/sgtAuth.js'
import { HttpError, SolanaAddress, parseOr400 } from '../util/validate.js'

const VerifyBody = z.object({
  address: SolanaAddress,
  nonce: z.string().regex(/^[0-9a-f]{32}$/),
  signature: z.array(z.number().int().min(0).max(255)).length(64),
  signedMessage: z.array(z.number().int().min(0).max(255)).min(1).max(2048),
})

/** Maps chain-read failures to 503 so an RPC outage never reads as "not a Seeker". */
async function rpcGuard<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    if (e instanceof HttpError || e instanceof AuthError) throw e
    console.warn(`identity rpc failure: ${(e as Error).message}`)
    throw new HttpError(503, 'rpc_unavailable', 'Solana RPC unavailable, retry shortly')
  }
}

export function identityRoutes(deps: Deps) {
  return new Hono()
    .get('/api/identity/resolve/:handle', async (c) => {
      let name: string
      try {
        name = normalizeHandle(c.req.param('handle'))
      } catch {
        throw new HttpError(400, 'invalid_handle', 'Not a valid .skr name')
      }
      const result = await rpcGuard(() => deps.identity.resolve(name))
      if (!result) throw new HttpError(404, 'not_found', 'No such .skr name')
      return c.json(result)
    })
    .get('/api/identity/reverse/:address', async (c) => {
      const addr = parseOr400(SolanaAddress, c.req.param('address'), 'address')
      return c.json(await rpcGuard(() => deps.identity.describe(addr)))
    })
    .post('/api/siws/nonce', async (c) => {
      // Optional { address }: also return the exact text to sign, for an already-connected wallet.
      // Optional { cluster }: sign in on the network the wallet is authorized for (devnet or mainnet).
      const raw = (await c.req.json().catch(() => null)) as { address?: unknown; cluster?: unknown } | null
      const address = raw?.address === undefined ? undefined : parseOr400(SolanaAddress, raw.address, 'address')
      const payload = deps.auth.issue(raw?.cluster === 'devnet' ? 'solana:devnet' : 'solana:mainnet')
      return c.json(address ? { ...payload, message: deps.auth.messageFor(payload, address) } : payload)
    })
    .post('/api/siws/verify', async (c) => {
      const body = parseOr400(VerifyBody, await c.req.json().catch(() => null), 'body')
      try {
        const r = await rpcGuard(() => deps.auth.verify(body))
        return c.json({ address: r.address, token: r.token, sgt: r.sgt, badge: r.sgt.verified ? 'Verified Seeker Merchant · 0% Fee' : null })
      } catch (e) {
        if (e instanceof AuthError) throw new HttpError(401, e.code, e.message)
        throw e
      }
    })
    .get('/api/session', async (c) => {
      const token = c.req.header('authorization')?.replace(/^Bearer\s+/i, '')
      const s = await deps.auth.readSession(token)
      if (!s) throw new HttpError(401, 'bad_session', 'Not signed in')
      return c.json(s)
    })
}
