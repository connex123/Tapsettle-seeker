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
  /**
   * Every amount this request has asked for, oldest first (`until` is when it was replaced).
   * A payer may have read any of them: a payment of a recently quoted amount still counts.
   */
  quotes: { tokenAmountAtomic: bigint; from: number; until: number | null }[]
  /** A payment signature is known but not yet confirmed: the request stays pending until then. */
  pendingSignature: string | null
  pendingUntil: number | null
  status: IntentStatus
  signature: string | null
  payer: string | null
  paidAt: number | null
  /** Demo Mode request (devnet only): may be settled by /demo-settle without a payment. */
  demo: boolean
  /** A shareable payment link: stays payable for LINK_TTL_MS instead of a few minutes. */
  link?: boolean
  /** Swap path: Jupiter requestIds issued for this intent, so /execute can't be pointed at another intent. */
  lockRequestIds: Set<string>
  /** Secret returned only to the creator: lets the merchant cancel. Never part of the public view. */
  cancelToken: string
}

export type VerifyResult = { ok: true; received: bigint; payer: string | null } | { ok: false; reason: VerifyFailure }
export type VerifyFailure = 'not_found' | 'tx_failed' | 'too_old' | 'missing_reference' | 'underpaid' | 'already_used'

/** Clock skew allowance between our clock and validator block times. */
const SKEW_MS = 60_000
/** A payment of a replaced amount still counts this long after it was replaced. */
export const QUOTE_GRACE_MS = 3 * 60_000
/** How long a submitted payment holds the request as pending while it confirms. */
export const PENDING_HOLD_MS = 2 * 60_000

/** The smallest amount that counts as paid at `at`: the cheapest quote still in its grace window. */
export function minimumAccepted(intent: Pick<Intent, 'tokenAmountAtomic' | 'quotes'>, at: number): bigint {
  let min = intent.tokenAmountAtomic
  for (const q of intent.quotes) {
    if (q.until !== null && at > q.until + QUOTE_GRACE_MS) continue
    if (at < q.from - SKEW_MS) continue
    if (q.tokenAmountAtomic < min) min = q.tokenAmountAtomic
  }
  return min
}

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
  // No block time yet: judge against the current amount only.
  const floor = tx.blockTimeMs === null ? intent.tokenAmountAtomic : minimumAccepted(intent, tx.blockTimeMs)
  if (received < floor) return { ok: false, reason: 'underpaid' }
  return { ok: true, received, payer: tx.signers[0] ?? null }
}

/** How long a shared payment link stays payable. */
export const LINK_TTL_MS = 24 * 60 * 60_000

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
  /** Signatures being verified right now, and for which request: one signature pays one request. */
  private readonly inFlight = new Map<string, string>()
  private readonly pendingTimers = new Map<string, Timer>()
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

  create(input: Omit<Intent, 'id' | 'reference' | 'createdAt' | 'expiresAt' | 'quoteExpiresAt' | 'quotes' | 'pendingSignature' | 'pendingUntil' | 'status' | 'signature' | 'payer' | 'paidAt' | 'lockRequestIds' | 'cancelToken'>): Intent {
    this.prune()
    const now = this.now()
    const intent: Intent = {
      ...input,
      id: newIntentId(),
      reference: newReference(),
      createdAt: now,
      expiresAt: now + (input.link ? LINK_TTL_MS : this.ttlMs),
      quoteExpiresAt: now + this.quoteLockMs,
      quotes: [{ tokenAmountAtomic: input.tokenAmountAtomic, from: now, until: null }],
      pendingSignature: null,
      pendingUntil: null,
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
    const now = this.now()
    // A pending hold ends when its time is up: back to open, or expired if the request ran out.
    if (i.status === 'pending' && i.pendingUntil !== null && now > i.pendingUntil) this.releasePending(i)
    if (i.status === 'open' && now > i.expiresAt) this.transition(i, 'expired')
    return i
  }

  /** Re-price an open intent; a payment of a recently quoted amount still counts (QUOTE_GRACE_MS). */
  reprice(intent: Intent, tokenAmountAtomic: bigint) {
    if (intent.status !== 'open') return
    const now = this.now()
    if (tokenAmountAtomic !== intent.tokenAmountAtomic) {
      const last = intent.quotes[intent.quotes.length - 1]
      if (last) last.until = now
      intent.quotes.push({ tokenAmountAtomic, from: now, until: null })
      // Keep only quotes that can still matter.
      intent.quotes = intent.quotes.filter((q) => q.until === null || now <= q.until + QUOTE_GRACE_MS).slice(-50)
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
   *
   * Once a signature is known, money may already have moved. If it can't be confirmed yet (not
   * visible, or the RPC is down) the request stays `pending` for PENDING_HOLD_MS and keeps checking
   * in the background, so nobody can start a second payment for it in the meantime.
   */
  async verifySignature(intent: Intent, signature: string, opts: { requireReference: boolean; attempts?: number; gapMs?: number }): Promise<VerifyResult> {
    if (intent.status === 'paid') {
      return intent.signature === signature ? { ok: true, received: intent.tokenAmountAtomic, payer: intent.payer } : { ok: false, reason: 'already_used' }
    }
    // Reserve the signature for this request before any await: one signature pays one request.
    const holder = this.inFlight.get(signature)
    if (this.usedSignatures.has(signature) || (holder !== undefined && holder !== intent.id)) return { ok: false, reason: 'already_used' }
    this.inFlight.set(signature, intent.id)
    const attempts = opts.attempts ?? 6
    this.hold(intent, signature)
    try {
      let result: VerifyResult
      try {
        result = await this.verifyLoop(intent, signature, opts, attempts)
      } catch (e) {
        this.watchPending(intent, signature, opts.requireReference)
        throw e
      }
      if (result.ok) {
        if (!this.markPaid(intent, signature, result.payer) && intent.signature !== signature) return { ok: false, reason: 'already_used' }
      } else if (result.reason === 'not_found') {
        this.watchPending(intent, signature, opts.requireReference)
      } else if (intent.status === 'pending' && intent.pendingSignature === signature) {
        this.releasePending(intent)
      }
      return result
    } finally {
      if (this.inFlight.get(signature) === intent.id) this.inFlight.delete(signature)
    }
  }

  /** Hold the request as pending for this signature. */
  private hold(intent: Intent, signature: string) {
    if (intent.status === 'paid') return
    intent.pendingSignature = signature
    intent.pendingUntil = this.now() + PENDING_HOLD_MS
    if (intent.status === 'open' || intent.status === 'expired') this.transition(intent, 'pending')
    else this.emit(intent)
  }

  /** End a pending hold: open again, or expired if the request's time ran out meanwhile. */
  private releasePending(intent: Intent) {
    const t = this.pendingTimers.get(intent.id)
    if (t) this.clearTimer(t)
    this.pendingTimers.delete(intent.id)
    intent.pendingSignature = null
    intent.pendingUntil = null
    if (intent.status === 'pending') this.transition(intent, this.now() > intent.expiresAt ? 'expired' : 'open')
  }

  /** Keep checking a submitted signature in the background until it confirms or the hold ends. */
  private watchPending(intent: Intent, signature: string, requireReference: boolean) {
    if (intent.status === 'paid' || this.pendingTimers.has(intent.id)) return
    const tick = async () => {
      this.pendingTimers.delete(intent.id)
      if (intent.status !== 'pending' || intent.pendingSignature !== signature) return
      if (intent.pendingUntil !== null && this.now() > intent.pendingUntil) return this.releasePending(intent)
      try {
        const tx = await this.opts.chain.getTransaction(signature, intent.cluster)
        const r = verifyPayment(intent, tx, { requireReference })
        if (r.ok) return void this.markPaid(intent, signature, r.payer)
        if (r.reason !== 'not_found') return this.releasePending(intent)
      } catch (e) {
        this.opts.logger?.warn(`pending check failed: ${(e as Error).message}`)
      }
      this.pendingTimers.set(intent.id, this.setTimer(() => void tick(), this.opts.pollMs ?? 3_000))
    }
    this.pendingTimers.set(intent.id, this.setTimer(() => void tick(), this.opts.pollMs ?? 3_000))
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

  /** Returns false when nothing changed (the signature was already used, or the request was paid). */
  private markPaid(intent: Intent, signature: string, payer: string | null): boolean {
    if (this.usedSignatures.has(signature) || intent.status === 'paid') return false
    this.usedSignatures.add(signature)
    const t = this.pendingTimers.get(intent.id)
    if (t) this.clearTimer(t)
    this.pendingTimers.delete(intent.id)
    intent.pendingSignature = null
    intent.pendingUntil = null
    intent.signature = signature
    intent.payer = payer
    intent.paidAt = this.now()
    this.transition(intent, 'paid')
    return true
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

  /**
   * Caps open intents per merchant by expiring the oldest. Creating a request needs no sign-in, so
   * a charge a merchant screen is showing right now (it has listeners) is never the one expired:
   * flooding a merchant's address can't cancel the charge their customer is about to pay.
   */
  /** Caps a merchant's open requests; links and on-screen charges are counted separately. */
  enforceMerchantCap(merchant: string, link = false) {
    const max = this.opts.maxOpenPerMerchant ?? 20
    const open = [...this.intents.values()].filter(
      (i) => i.merchant === merchant && i.status === 'open' && !!i.link === link && !this.listeners.has(i.id),
    )
    for (const i of open.slice(0, Math.max(0, open.length - max + 1))) this.transition(i, 'expired')
  }

  size() {
    return this.intents.size
  }

  shutdown() {
    for (const t of this.pollers.values()) this.clearTimer(t)
    this.pollers.clear()
    for (const t of this.pendingTimers.values()) this.clearTimer(t)
    this.pendingTimers.clear()
  }
}
