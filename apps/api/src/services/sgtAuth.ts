import { randomBytes } from 'node:crypto'

import { getBase58Encoder } from '@solana/kit'
import { createSignInMessageText, verifySignIn } from '@solana/wallet-standard-util'
import { sign, verify } from 'hono/jwt'

import type { IdentityService, SgtStatus } from './identity.js'

/**
 * Server-side Sign-In-With-Solana + Seeker Genesis Token verification.
 *
 * - The server issues the WHOLE payload (domain, uri, chainId of the wallet's network, nonce,
 *   issuedAt, expirationTime) and stores it under a single-use nonce for 5 minutes.
 * - Verification consumes the nonce first (Map.delete is atomic in Node's single thread),
 *   derives the verifying key from the address (never from the client), checks the signed
 *   text against the stored payload, then checks the SGT for that same address.
 */

export const NONCE_TTL_MS = 5 * 60_000
export const SESSION_TTL_SEC = 24 * 3600

export type SiwsPayload = {
  domain: string
  uri: string
  statement: string
  version: '1'
  /** The network the app's wallet is authorized for; the Seeker token is always checked on mainnet. */
  chainId: 'solana:mainnet' | 'solana:devnet'
  nonce: string
  issuedAt: string
  expirationTime: string
}

export type SessionClaims = {
  sub: string
  sgt: boolean
  member: number | null
  dev: boolean
  exp: number
}

export class AuthError extends Error {
  constructor(
    readonly code: 'bad_nonce' | 'bad_signature' | 'malformed' | 'bad_session',
    message: string,
  ) {
    super(message)
    this.name = 'AuthError'
  }
}

export class SgtAuth {
  private nonces = new Map<string, { payload: SiwsPayload; expiresAt: number }>()

  constructor(
    private readonly opts: {
      domain: string
      uri: string
      sessionSecret: string
      identity: Pick<IdentityService, 'sgt'>
      now?: () => number
      maxNonces?: number
    },
  ) {}

  private now() {
    return this.opts.now?.() ?? Date.now()
  }

  issue(chainId: SiwsPayload['chainId'] = 'solana:mainnet'): SiwsPayload {
    this.sweep()
    if (this.nonces.size >= (this.opts.maxNonces ?? 10_000)) throw new AuthError('bad_nonce', 'Too many pending sign-ins')
    const issuedAt = new Date(this.now())
    const payload: SiwsPayload = {
      domain: this.opts.domain,
      uri: this.opts.uri,
      statement: 'Sign in to TapSettle to verify your Seeker.',
      version: '1',
      chainId,
      nonce: randomBytes(16).toString('hex'),
      issuedAt: issuedAt.toISOString(),
      expirationTime: new Date(issuedAt.getTime() + NONCE_TTL_MS).toISOString(),
    }
    this.nonces.set(payload.nonce, { payload, expiresAt: issuedAt.getTime() + NONCE_TTL_MS })
    return payload
  }

  /**
   * The exact Sign-In-With-Solana text for this payload and address. A wallet that is already
   * connected signs it with a plain signMessages request (no re-authorization); verify() checks
   * it the same way as a signIn result.
   */
  messageFor(payload: SiwsPayload, address: string): string {
    return createSignInMessageText({ ...payload, address })
  }

  /** Atomic consume: a nonce verifies at most once. */
  private consume(nonce: string): SiwsPayload | null {
    const entry = this.nonces.get(nonce)
    if (!entry) return null
    this.nonces.delete(nonce)
    return entry.expiresAt > this.now() ? entry.payload : null
  }

  async verify(input: { address: string; nonce: string; signature: number[] | Uint8Array; signedMessage: number[] | Uint8Array }) {
    const sig = Uint8Array.from(input.signature as ArrayLike<number>)
    const msg = Uint8Array.from(input.signedMessage as ArrayLike<number>)
    if (sig.length !== 64) throw new AuthError('malformed', 'Malformed signature')
    if (msg.length === 0 || msg.length > 2048) throw new AuthError('malformed', 'Malformed signed message')
    let publicKey: Uint8Array
    try {
      publicKey = new Uint8Array(getBase58Encoder().encode(input.address))
    } catch {
      throw new AuthError('malformed', 'Malformed address')
    }
    if (publicKey.length !== 32) throw new AuthError('malformed', 'Malformed address')

    const issued = this.consume(input.nonce)
    if (!issued) throw new AuthError('bad_nonce', 'Invalid, reused, or expired sign-in request')

    const ok = verifySignIn(
      { ...issued, address: input.address },
      { account: { address: input.address, chains: [], features: [], publicKey }, signature: sig, signedMessage: msg },
    )
    if (!ok) throw new AuthError('bad_signature', 'Signature does not match this sign-in request')

    const sgt = await this.opts.identity.sgt(input.address)
    const token = await this.sessionToken(input.address, sgt)
    return { address: input.address, sgt, token }
  }

  async sessionToken(address: string, sgt: SgtStatus): Promise<string> {
    const claims: SessionClaims = {
      sub: address,
      sgt: sgt.verified,
      member: sgt.memberNumber,
      dev: sgt.devPreview,
      exp: Math.floor(this.now() / 1000) + SESSION_TTL_SEC,
    }
    return sign(claims, this.opts.sessionSecret, 'HS256')
  }

  async readSession(token: string | undefined | null): Promise<SessionClaims | null> {
    if (!token) return null
    try {
      return (await verify(token, this.opts.sessionSecret, 'HS256')) as unknown as SessionClaims
    } catch {
      return null
    }
  }

  private sweep() {
    const now = this.now()
    for (const [k, v] of this.nonces) if (v.expiresAt <= now) this.nonces.delete(k)
  }
}
