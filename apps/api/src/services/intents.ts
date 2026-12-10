import { randomBytes, timingSafeEqual } from 'node:crypto'

import { getAddressDecoder, getBase58Decoder } from '@solana/kit'

import type { FiatCode, SettlementAsset } from '../constants.js'
import type { ChainReader, Cluster, ParsedTx } from './chain.js'
import { tokenDelta } from './chain.js'
import type { MerchantIdentity } from './identity.js'

export type IntentStatus = 'open' | 'pending' | 'paid' | 'expired'

export type Intent = {
  id: string
  /** Random public key placed in the Solana Pay URI; found on-chain to detect third-party payments. */
  reference: string
  merchant: string
  merchantIdentity: MerchantIdentity
  cluster: Cluster
  settlementAsset: SettlementAsset
  settlementMint: string
  decimals: number
  tokenAmountAtomic: bigint
  fiat: FiatCode
  fiatAmount: string
  label: string
  createdAt: number
  expiresAt: number
  /** Price lock for tokenAmountAtomic; `refresh` re-prices after this. */
  quoteExpiresAt: number
  /** A payment for the previous amount still counts until this time (after a refresh). */
  previous: { tokenAmountAtomic: bigint; acceptUntil: number } | null
  status: IntentStatus
  signature: string | null
  payer: string | null
  paidAt: number | null
  /** Demo Mode request (devnet only): may be settled by /demo-settle without a payment. */
  demo: boolean
  /** Swap path: Jupiter requestIds issued for this intent, so /execute can't be pointed at another intent. */
  lockRequestIds: Set<string>
  /** Secret returned only to the creator: lets the merchant cancel. Never part of the public view. */
  cancelToken: string
}

export type VerifyResult = { ok: true; received: bigint; payer: string | null } | { ok: false; reason: VerifyFailure }
export type VerifyFailure = 'not_found' | 'tx_failed' | 'too_old' | 'missing_reference' | 'underpaid' | 'already_used'

/** Clock skew allowance between our clock and validator block times. */
const SKEW_MS = 60_000

/**
 * Pure check that a confirmed transaction pays `intent`: it succeeded, landed after the intent
 * was created, (optionally) carries the reference key, and increased the merchant's balance of
 * the settlement mint by at least the billed amount.
 */
export function verifyPayment(intent: Intent, tx: ParsedTx | null, opts: { requireReference: boolean }): VerifyResult {
  if (!tx) return { ok: false, reason: 'not_found' }
  if (tx.failed) return { ok: false, reason: 'tx_failed' }
  if (tx.blockTimeMs !== null && tx.blockTimeMs < intent.createdAt - SKEW_MS) return { ok: false, reason: 'too_old' }
  if (opts.requireReference && !tx.accountKeys.includes(intent.reference)) return { ok: false, reason: 'missing_reference' }
  const received = tokenDelta(tx, intent.merchant, intent.settlementMint)
  const prevOk =
    intent.previous !== null &&
    received >= intent.previous.tokenAmountAtomic &&
    (tx.blockTimeMs ?? Number.POSITIVE_INFINITY) <= intent.previous.acceptUntil
  if (received < intent.tokenAmountAtomic && !prevOk) return { ok: false, reason: 'underpaid' }
  return { ok: true, received, payer: tx.signers[0] ?? null }
}

export const newReference = () => getAddressDecoder().decode(randomBytes(32))
export const newIntentId = () => getBase58Decoder().decode(randomBytes(16))

type Listener = (intent: Intent) => void
type Timer = ReturnType<typeof setTimeout>

export type IntentStoreOptions = {
  chain: ChainReader
  now?: () => number
  ttlMs?: number
  quoteLockMs?: number
  pollMs?: number
  maxIntents?: number
  maxOpenPerMerchant?: number
  setTimer?: (fn: () => void, ms: number) => Timer
  clearTimer?: (t: Timer) => void
  sleep?: (ms: number) => Promise<void>
  logger?: Pick<Console, 'warn'>
}

/**
 * In-memory payment intent registry. Never trusts a client's word that something was paid:
 * every transition to `paid` comes from an on-chain read. While a merchant screen is
 * listening, the reference key is polled so payments from any Solana Pay wallet are detected.
 */
export class IntentStore {
  readonly ttlMs: number
  readonly quoteLockMs: number
  private readonly intents = new Map<string, Intent>()
  private readonly listeners = new Map<string, Set<Listener>>()
  private readonly pollers = new Map<string, Timer>()
  private readonly checked = new Map<string, Set<string>>()
  private readonly usedSignatures = new Set<string>()
  private readonly now: () => number
  private readonly setTimer: (fn: () => void, ms: number) => Timer
  private readonly clearTimer: (t: Timer) => void
  private readonly sleep: (ms: number) => Promise<void>

  constructor(private readonly opts: IntentStoreOptions) {
    this.now = opts.now ?? Date.now
    this.ttlMs = opts.ttlMs ?? 10 * 60_000
    this.quoteLockMs = opts.quoteLockMs ?? 30_000
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms))
    this.clearTimer = opts.clearTimer ?? ((t) => clearTimeout(t))
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)))
  }

  create(input: Omit<Intent, 'id' | 'reference' | 'createdAt' | 'expiresAt' | 'quoteExpiresAt' | 'previous' | 'status' | 'signature' | 'payer' | 'paidAt' | 'lockRequestIds' | 'cancelToken'>): Intent {
    this.prune()
    const now = this.now()
    const intent: Intent = {
      ...input,
      id: newIntentId(),
      reference: newReference(),
      createdAt: now,
      expiresAt: now + this.ttlMs,
      quoteExpiresAt: now + this.quoteLockMs,
      previous: null,
      status: 'open',
      signature: null,
      payer: null,
      paidAt: null,
      lockRequestIds: new Set(),
      cancelToken: randomBytes(16).toString('hex'),
    }
    this.intents.set(intent.id, intent)
    return intent
  }

  get(id: string): Intent | null {
    const i = this.intents.get(id)
    if (!i) return null
    if (i.status === 'open' && this.now() > i.expiresAt) this.transition(i, 'expired')
    return i
  }

  /** Re-price an open intent; a payment for the old amount is still honoured for 60 s. */
  reprice(intent: Intent, tokenAmountAtomic: bigint) {
    if (intent.status !== 'open') return
    const now = this.now()
    if (tokenAmountAtomic !== intent.tokenAmountAtomic) {
      intent.previous = { tokenAmountAtomic: intent.tokenAmountAtomic, acceptUntil: now + 60_000 }
      intent.tokenAmountAtomic = tokenAmountAtomic
    }
    intent.quoteExpiresAt = now + this.quoteLockMs
    this.emit(intent)
  }

  subscribe(id: string, fn: Listener): () => void {
    let set = this.listeners.get(id)
    if (!set) this.listeners.set(id, (set = new Set()))
    set.add(fn)
    this.ensurePolling(id)
    return () => {
      set.delete(fn)
      if (set.size === 0) {
        this.listeners.delete(id)
        this.stopPolling(id)
      }
    }
  }

  /**
   * Verify `signature` against the intent, retrying while the transaction is not yet visible
   * at `confirmed`. Marks the intent paid on success.
   */
  async verifySignature(intent: Intent, signature: string, opts: { requireReference: boolean; attempts?: number; gapMs?: number }): Promise<VerifyResult> {
    if (intent.status === 'paid') {
      return intent.signature === signature ? { ok: true, received: intent.tokenAmountAtomic, payer: intent.payer } : { ok: false, reason: 'already_used' }
    }
    if (this.usedSignatures.has(signature)) return { ok: false, reason: 'already_used' }
    const attempts = opts.attempts ?? 6
    if (intent.status === 'open') this.transition(intent, 'pending')
    let result: VerifyResult = { ok: false, reason: 'not_found' }
    try {
      result = await this.verifyLoop(intent, signature, opts, attempts)
    } catch (e) {
      if (intent.status === 'pending') this.transition(intent, 'open')
      throw e
    }
    if (result.ok) this.markPaid(intent, signature, result.payer)
    else if (intent.status === 'pending') this.transition(intent, this.now() > intent.expiresAt ? 'expired' : 'open')
    return result
  }

  private async verifyLoop(intent: Intent, signature: string, opts: { requireReference: boolean; gapMs?: number }, attempts: number): Promise<VerifyResult> {
    let result: VerifyResult = { ok: false, reason: 'not_found' }
    for (let i = 0; i < attempts; i++) {
      if (i > 0) await this.sleep(opts.gapMs ?? 1_500)
      // Status can change while awaiting (e.g. the reference poller settled it).
      if ((intent.status as IntentStatus) === 'paid') {
        return intent.signature === signature ? { ok: true, received: intent.tokenAmountAtomic, payer: intent.payer } : { ok: false, reason: 'already_used' }
      }
      const tx = await this.opts.chain.getTransaction(signature, intent.cluster)
      result = verifyPayment(intent, tx, { requireReference: opts.requireReference })
      if (result.ok || result.reason !== 'not_found') break
    }
    return result
  }

  /**
   * Merchant cancels an open request: it expires now, so the QR can no longer be paid through TapSettle.
   * Requires the creator's cancel token. A payment already in flight (pending) is not cancelled.
   */
  cancel(intent: Intent, token: string): 'ok' | 'bad_token' | 'not_open' {
    const a = Buffer.from(intent.cancelToken)
    const b = Buffer.from(token)
    if (a.length !== b.length || !timingSafeEqual(a, b)) return 'bad_token'
    if (intent.status !== 'open') return 'not_open'
    this.transition(intent, 'expired')
    return 'ok'
  }

  /** Demo Mode only: settle a devnet demo request without a payment (never for real requests). */
  demoSettle(intent: Intent): boolean {
    if (!intent.demo || intent.cluster !== 'devnet' || intent.status === 'paid') return false
    this.markPaid(intent, `demo-${intent.id}`, null)
    return true
  }

  private markPaid(intent: Intent, signature: string, payer: string | null) {
    if (this.usedSignatures.has(signature) || intent.status === 'paid') return
    this.usedSignatures.add(signature)
    intent.signature = signature
    intent.payer = payer
    intent.paidAt = this.now()
    this.transition(intent, 'paid')
  }

  private transition(intent: Intent, status: IntentStatus) {
    if (intent.status === status) return
    intent.status = status
    this.emit(intent)
    if (status === 'paid' || status === 'expired') this.stopPolling(intent.id)
  }

  private emit(intent: Intent) {
    for (const fn of this.listeners.get(intent.id) ?? []) fn(intent)
  }

  // ----- reference polling (third-party Solana Pay wallets) -----

  private ensurePolling(id: string) {
    if (this.pollers.has(id)) return
    const intent = this.intents.get(id)
    if (!intent || intent.status === 'paid' || intent.status === 'expired') return
    this.pollers.set(id, this.setTimer(() => void this.pollOnce(id), this.opts.pollMs ?? 3_000))
  }

  private stopPolling(id: string) {
    const t = this.pollers.get(id)
    if (t) this.clearTimer(t)
    this.pollers.delete(id)
  }

  /** One poll of getSignaturesForAddress(reference). Exposed for tests. */
  async pollOnce(id: string): Promise<void> {
    this.pollers.delete(id)
    const intent = this.get(id)
    if (!intent || intent.status === 'paid' || intent.status === 'expired') return
    try {
      const sigs = await this.opts.chain.signaturesForAddress(intent.reference, intent.cluster, 10)
      let seen = this.checked.get(id)
      if (!seen) this.checked.set(id, (seen = new Set()))
      for (const s of sigs) {
        if (s.failed || seen.has(s.signature) || this.usedSignatures.has(s.signature)) continue
        seen.add(s.signature)
        const tx = await this.opts.chain.getTransaction(s.signature, intent.cluster)
        if (!tx) {
          seen.delete(s.signature) // not visible yet at `confirmed`; retry next poll
          continue
        }
        const r = verifyPayment(intent, tx, { requireReference: true })
        if (r.ok) {
          this.markPaid(intent, s.signature, r.payer)
          return
        }
      }
    } catch (e) {
      this.opts.logger?.warn(`reference poll failed: ${(e as Error).message}`)
    }
    if (this.listeners.has(id)) this.ensurePolling(id)
  }

  private prune() {
    const now = this.now()
    for (const [id, i] of this.intents) {
      if (now > i.expiresAt + 60 * 60_000 && !this.listeners.has(id)) {
        this.intents.delete(id)
        this.checked.delete(id)
      }
    }
    const max = this.opts.maxIntents ?? 20_000
    while (this.intents.size >= max) {
      const oldest = this.intents.keys().next().value!
      this.stopPolling(oldest)
      this.intents.delete(oldest)
    }
  }

  /** Caps open intents per merchant by expiring the oldest. */
  enforceMerchantCap(merchant: string) {
    const max = this.opts.maxOpenPerMerchant ?? 20
    const open = [...this.intents.values()].filter((i) => i.merchant === merchant && i.status === 'open')
    for (const i of open.slice(0, Math.max(0, open.length - max + 1))) this.transition(i, 'expired')
  }

  size() {
    return this.intents.size
  }

  shutdown() {
    for (const t of this.pollers.values()) this.clearTimer(t)
    this.pollers.clear()
  }
}
