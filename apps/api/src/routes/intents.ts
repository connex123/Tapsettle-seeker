import { Hono } from 'hono'
import { isSignature } from '@solana/kit'
import { z } from 'zod'

import { ATTRIBUTION, DEVNET_USDC_MINT, NATIVE_SOL_ID, SETTLEMENT_DECIMALS, SETTLEMENT_MINTS, WSOL_MINT } from '../constants.js'
import type { Deps } from '../deps.js'
import type { MerchantIdentity } from '../services/identity.js'
import { shortAddress } from '../services/identity.js'
import type { Intent, VerifyFailure } from '../services/intents.js'
import { encodePaymentUri, formatFiat } from '../services/paymentUri.js'
import { atomicToDecimal, fiatToTokenAtomic } from '../services/quoteMath.js'
import { sseQueue } from '../util/sse.js'
import { DecimalString, Fiat, HttpError, SolanaAddress, parseOr400 } from '../util/validate.js'
import { getFxSnapshot } from './fx.js'

const CreateBody = z.object({
  merchant: SolanaAddress,
  settlementAsset: z.enum(['USDC', 'SKR']),
  fiat: Fiat,
  fiatAmount: DecimalString,
  label: z.string().trim().min(1).max(40).optional(),
  cluster: z.enum(['mainnet', 'devnet']).default('mainnet'),
  demo: z.boolean().default(false),
  /** A payment link to share in a message: payable for 24 hours rather than 10 minutes. */
  link: z.boolean().default(false),
})
const Signature = z.string().refine((s) => isSignature(s), { message: 'Invalid transaction signature' })
const ClaimBody = z.object({ signature: Signature })
const CancelBody = z.object({ cancelToken: z.string().min(1).max(64) })
const LockBody = z.object({ intentId: z.string().min(1).max(64), inputMint: SolanaAddress, taker: SolanaAddress })
const ExecuteBody = z.object({
  intentId: z.string().min(1).max(64),
  requestId: z.string().min(1).max(128),
  signedTransaction: z.string().min(1).max(4096).regex(/^[A-Za-z0-9+/]+={0,2}$/, 'base64'),
})

/** Non-verified merchants' swaps carry this Jupiter referral fee when a referral account is set (D6). */
const REFERRAL_FEE_BPS = 50
/** Upper bound on a single bill, as a guard against typos (USD-equivalent). */
const MAX_BILL_USD = 10_000

const FAILURE_MESSAGES: Record<VerifyFailure, string> = {
  not_found: 'Transaction not visible yet — still confirming',
  tx_failed: 'That transaction failed on-chain',
  too_old: 'That transaction is older than this payment request',
  missing_reference: 'That transaction is not for this payment request',
  underpaid: 'That transaction did not pay the full amount to the merchant',
  already_used: 'That transaction was already used for another payment',
}

export function settlementMintFor(asset: 'USDC' | 'SKR', cluster: 'mainnet' | 'devnet') {
  if (cluster === 'devnet') {
    if (asset !== 'USDC') throw new HttpError(400, 'unsupported_asset', 'Devnet payments settle in USDC only')
    return DEVNET_USDC_MINT
  }
  return SETTLEMENT_MINTS[asset]
}

export function intentView(i: Intent) {
  const tokenAmount = atomicToDecimal(i.tokenAmountAtomic, i.decimals)
  const fiatDisplay = formatFiat(i.fiat, i.fiatAmount)
  return {
    intentId: i.id,
    status: i.status,
    reference: i.reference,
    cluster: i.cluster,
    merchant: i.merchantIdentity,
    label: i.label,
    settlementAsset: i.settlementAsset,
    settlementMint: i.settlementMint,
    decimals: i.decimals,
    tokenAmount,
    tokenAmountAtomic: i.tokenAmountAtomic.toString(),
    fiat: i.fiat,
    fiatAmount: i.fiatAmount,
    fiatDisplay,
    uri: encodePaymentUri({
      merchant: i.merchant,
      amount: tokenAmount,
      splToken: i.settlementMint,
      reference: i.reference,
      label: i.label,
      message: `${fiatDisplay} · TapSettle`,
      fiat: i.fiat,
      fiatAmount: i.fiatAmount,
      intentId: i.id,
    }),
    createdAt: i.createdAt,
    expiresAt: i.expiresAt,
    quoteExpiresAt: i.quoteExpiresAt,
    signature: i.signature,
    payer: i.payer,
    paidAt: i.paidAt,
    demo: i.demo,
    link: !!i.link,
    attribution: ATTRIBUTION,
  }
}

async function priceIntent(deps: Deps, asset: 'USDC' | 'SKR', fiat: z.infer<typeof Fiat>, fiatAmount: string) {
  const snap = await getFxSnapshot(deps, fiat)
  const atomic = fiatToTokenAtomic(fiatAmount, snap.prices[asset], SETTLEMENT_DECIMALS[asset])
  if (atomic <= 0n) throw new HttpError(400, 'amount_too_small', 'Amount is too small')
  if (Number(fiatAmount) / snap.fiatPerUsd > MAX_BILL_USD) throw new HttpError(400, 'amount_too_large', 'Amount is above the per-bill limit')
  return atomic
}

async function describeMerchant(deps: Deps, merchant: string): Promise<MerchantIdentity> {
  try {
    return await deps.identity.describe(merchant)
  } catch {
    // RPC trouble must not block taking a payment; the badge simply isn't shown.
    return { address: merchant, skr: null, sgt: { verified: false, memberNumber: null, devPreview: false }, label: shortAddress(merchant) }
  }
}

function mustGet(deps: Deps, id: string): Intent {
  const i = deps.intents.get(id)
  if (!i) throw new HttpError(404, 'not_found', 'Payment request not found')
  return i
}

export function intentRoutes(deps: Deps) {
  return new Hono()
    .post('/api/intents', async (c) => {
      const body = parseOr400(CreateBody, await c.req.json().catch(() => null), 'body')
      if (body.demo && body.cluster !== 'devnet') throw new HttpError(400, 'demo_devnet_only', 'Demo requests are devnet only')
      const settlementMint = settlementMintFor(body.settlementAsset, body.cluster)
      const [atomic, identity] = await Promise.all([
        priceIntent(deps, body.settlementAsset, body.fiat, body.fiatAmount),
        describeMerchant(deps, body.merchant),
      ])
      deps.intents.enforceMerchantCap(body.merchant, body.link)
      const intent = deps.intents.create({
        merchant: body.merchant,
        merchantIdentity: identity,
        cluster: body.cluster,
        settlementAsset: body.settlementAsset,
        settlementMint,
        decimals: SETTLEMENT_DECIMALS[body.settlementAsset],
        tokenAmountAtomic: atomic,
        fiat: body.fiat,
        fiatAmount: body.fiatAmount,
        label: body.label ?? identity.label,
        demo: body.demo,
        link: body.link,
      })
      // The cancel token goes to the creator only, never into the public view or the QR.
      return c.json({ ...intentView(intent), cancelToken: intent.cancelToken }, 201)
    })
    .get('/api/intents/:id', (c) => c.json(intentView(mustGet(deps, c.req.param('id')))))
    .post('/api/intents/:id/refresh', async (c) => {
      const i = mustGet(deps, c.req.param('id'))
      if (i.status !== 'open') throw new HttpError(409, 'not_open', `Payment request is ${i.status}`)
      if (Date.now() < i.quoteExpiresAt - 5_000) return c.json(intentView(i))
      deps.intents.reprice(i, await priceIntent(deps, i.settlementAsset, i.fiat, i.fiatAmount))
      return c.json(intentView(i))
    })
    .get('/api/intents/:id/stream', (c) => {
      const i = mustGet(deps, c.req.param('id'))
      return sseQueue(c, (push) => {
        const send = (x: Intent) => push('status', intentView(x), x.status === 'paid' || x.status === 'expired')
        send(i)
        if (i.status === 'paid' || i.status === 'expired') return () => {}
        const unsub = deps.intents.subscribe(i.id, send)
        // Expiry is lazy; nudge it so the merchant screen flips to "expired" on time.
        const expiry = setTimeout(() => deps.intents.get(i.id), Math.max(0, i.expiresAt - Date.now() + 50))
        return () => {
          clearTimeout(expiry)
          unsub()
        }
      })
    })
    .post('/api/intents/:id/cancel', async (c) => {
      const i = mustGet(deps, c.req.param('id'))
      const { cancelToken } = parseOr400(CancelBody, await c.req.json().catch(() => null), 'body')
      const r = deps.intents.cancel(i, cancelToken)
      if (r === 'bad_token') throw new HttpError(403, 'bad_token', 'Only the merchant who created this request can cancel it')
      if (r === 'not_open') throw new HttpError(409, 'not_open', `Payment request is ${i.status}`)
      return c.json(intentView(i))
    })
    .post('/api/intents/:id/demo-settle', (c) => {
      const i = mustGet(deps, c.req.param('id'))
      if (!deps.intents.demoSettle(i)) throw new HttpError(403, 'not_demo', 'Only devnet demo requests can be settled this way')
      return c.json(intentView(i))
    })
    .post('/api/intents/:id/claim', async (c) => {
      const i = mustGet(deps, c.req.param('id'))
      const { signature } = parseOr400(ClaimBody, await c.req.json().catch(() => null), 'body')
      const r = await chainGuard(() => deps.intents.verifySignature(i, signature, { requireReference: true }))
      if (r.ok) return c.json(intentView(i))
      if (r.reason === 'not_found') return c.json({ ...intentView(i), reason: r.reason, message: FAILURE_MESSAGES[r.reason] }, 202)
      throw new HttpError(422, r.reason, FAILURE_MESSAGES[r.reason])
    })
    .post('/api/quote/lock', async (c) => {
      const body = parseOr400(LockBody, await c.req.json().catch(() => null), 'body')
      const i = mustGet(deps, body.intentId)
      if (i.status !== 'open') throw new HttpError(409, 'not_open', `Payment request is ${i.status}`)
      if (i.cluster !== 'mainnet') throw new HttpError(400, 'unsupported_cluster', 'Swaps are mainnet only; pay devnet requests in USDC directly')
      const inputMint = body.inputMint === NATIVE_SOL_ID ? WSOL_MINT : body.inputMint
      if (inputMint === i.settlementMint) throw new HttpError(400, 'use_direct_transfer', 'Same token: send a direct transfer instead of a swap')
      if (body.taker === i.merchant) throw new HttpError(400, 'self_payment', 'Payer and merchant are the same wallet')

      const [info, prices] = await Promise.all([
        inputMint === WSOL_MINT ? Promise.resolve({ decimals: 9 }) : deps.coingecko.tokenInfo(inputMint),
        deps.coingecko.tokenPrices([inputMint, i.settlementMint]),
      ])
      const inDecimals = info?.decimals
      const inPrice = prices.get(inputMint)
      const outPrice = prices.get(i.settlementMint)
      if (typeof inDecimals !== 'number') throw new HttpError(422, 'unsupported_token', 'This token is not indexed, so it cannot be priced safely')
      if (typeof inPrice !== 'number' || typeof outPrice !== 'number' || !(inPrice > 0) || !(outPrice > 0)) {
        throw new HttpError(422, 'unpriced', 'No live price for this token right now')
      }
      const referral =
        !i.merchantIdentity.sgt.verified && deps.config.jupiterReferralAccount
          ? { referralAccount: deps.config.jupiterReferralAccount, referralFeeBps: REFERRAL_FEE_BPS }
          : {}
      const { order, attempts, overshootBps } = await deps.jupiter.lockExactOut({
        inputMint,
        outputMint: i.settlementMint,
        targetOut: i.tokenAmountAtomic,
        taker: body.taker,
        receiver: i.merchant,
        inDecimals,
        outDecimals: i.decimals,
        inPriceUsd: inPrice,
        outPriceUsd: outPrice,
        ...referral,
      })
      if (i.lockRequestIds.size >= 20) i.lockRequestIds.delete(i.lockRequestIds.values().next().value!)
      i.lockRequestIds.add(order.requestId)
      return c.json({
        intentId: i.id,
        requestId: order.requestId,
        transaction: order.transaction,
        inputMint,
        inAmount: order.inAmount.toString(),
        inAmountUi: atomicToDecimal(order.inAmount, inDecimals),
        inAmountUsd: Number(atomicToDecimal(order.inAmount, inDecimals)) * inPrice,
        outAmountMin: order.minOut.toString(),
        outAmountTarget: i.tokenAmountAtomic.toString(),
        overshootBps,
        priceImpactPct: order.priceImpactPct,
        slippageBps: order.slippageBps,
        gasless: order.gasless,
        router: order.router,
        referralFeeBps: referral.referralFeeBps ?? 0,
        attempts,
        lockExpiresAt: order.expireAtMs ?? Date.now() + 30_000,
        attribution: ATTRIBUTION,
      })
    })
    .post('/api/quote/execute', async (c) => {
      const body = parseOr400(ExecuteBody, await c.req.json().catch(() => null), 'body')
      const i = mustGet(deps, body.intentId)
      if (i.status === 'paid') throw new HttpError(409, 'already_paid', 'This payment request is already paid')
      if (!i.lockRequestIds.has(body.requestId)) throw new HttpError(409, 'unknown_quote', 'Quote not issued for this payment request')
      i.lockRequestIds.delete(body.requestId)
      const res = await deps.jupiter.execute({ requestId: body.requestId, signedTransaction: body.signedTransaction })
      if (res.status !== 'Success' || !res.signature) {
        throw new HttpError(422, 'swap_failed', res.error ?? `Swap failed${res.code !== null ? ` (code ${res.code})` : ''}`)
      }
      // The swap pays the merchant via Jupiter's `receiver`, so no reference key; the signature
      // came from our own /execute call for a quote we issued for this intent.
      // The swap ran: from here on, always hand back its signature. An RPC failure only means
      // "still confirming" (the request stays pending and keeps checking), never an error.
      const r = await deps.intents.verifySignature(i, res.signature, { requireReference: false }).catch((e: Error) => {
        console.warn(`chain read failed after execute: ${e.message}`)
        return { ok: false as const, reason: 'not_found' as const }
      })
      return c.json(
        { ...intentView(i), signature: res.signature, verified: r.ok, reason: r.ok ? null : r.reason, totalInputAmount: res.totalInputAmount, totalOutputAmount: res.totalOutputAmount },
        // Always 200 once the swap ran: the client must learn the signature either way.
        200,
      )
    })
}

async function chainGuard<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    if (e instanceof HttpError) throw e
    console.warn(`chain read failed: ${(e as Error).message}`)
    throw new HttpError(503, 'rpc_unavailable', 'Solana RPC unavailable, retry shortly')
  }
}
