import { z } from 'zod'

import { HttpError } from '../util/validate.js'
import { initialAmountIn, overshootBps, proportionalAmountIn } from './quoteMath.js'

export const JUPITER_SWAP_V2 = 'https://api.jup.ag/swap/v2'

const Num = z.union([z.string(), z.number()])

const OrderSchema = z.object({
  requestId: z.string(),
  inputMint: z.string(),
  outputMint: z.string(),
  inAmount: Num,
  outAmount: Num,
  otherAmountThreshold: Num,
  slippageBps: z.number().nullish(),
  priceImpactPct: Num.nullish(),
  transaction: z.string().nullish(),
  gasless: z.boolean().nullish(),
  router: z.string().nullish(),
  taker: z.string().nullish(),
  expireAt: Num.nullish(),
  feeBps: z.number().nullish(),
  errorCode: z.number().nullish(),
  errorMessage: z.string().nullish(),
})

export type JupOrder = {
  requestId: string
  inputMint: string
  outputMint: string
  inAmount: bigint
  outAmount: bigint
  /** Guaranteed minimum output after slippage. What exact-out emulation targets. */
  minOut: bigint
  slippageBps: number
  priceImpactPct: number
  transaction: string | null
  gasless: boolean
  router: string | null
  taker: string | null
  expireAtMs: number | null
  errorCode: number | null
  errorMessage: string | null
}

export type JupExecuteResult = {
  status: 'Success' | 'Failed'
  signature: string | null
  code: number | null
  error: string | null
  totalInputAmount: string | null
  totalOutputAmount: string | null
}

export type OrderParams = {
  inputMint: string
  outputMint: string
  amount: bigint
  taker: string
  receiver?: string
  referralAccount?: string
  referralFeeBps?: number
}

/** Jupiter /order errorCode values (returned alongside a null transaction). */
const ORDER_ERRORS: Record<number, [string, string]> = {
  1: ['insufficient_funds', 'Not enough of this token to cover the bill'],
  2: ['insufficient_sol', 'Not enough SOL for network fees'],
  3: ['below_gasless_minimum', 'Amount too small for a no-SOL (gasless) swap'],
}

type Sleep = (ms: number) => Promise<void>

/**
 * Jupiter Swap API v2 (/order + /execute). Calls are serialized with a minimum spacing so the
 * keyless tier (0.5 RPS) is never exceeded; a key relaxes the spacing.
 */
export class JupiterV2 {
  private readonly fetchImpl: typeof fetch
  private readonly now: () => number
  private readonly sleep: Sleep
  private readonly minIntervalMs: number
  private chain: Promise<unknown> = Promise.resolve()
  private lastCallAt = Number.NEGATIVE_INFINITY

  constructor(
    private readonly opts: { apiKey: string | null; fetch?: typeof fetch; now?: () => number; sleep?: Sleep; minIntervalMs?: number; baseUrl?: string },
  ) {
    this.fetchImpl = opts.fetch ?? fetch
    this.now = opts.now ?? Date.now
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)))
    this.minIntervalMs = opts.minIntervalMs ?? (opts.apiKey ? 1_100 : 2_100)
  }

  private schedule<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(async () => {
      const wait = this.lastCallAt + this.minIntervalMs - this.now()
      if (wait > 0) await this.sleep(wait)
      this.lastCallAt = this.now()
      return fn()
    })
    this.chain = run.catch(() => undefined)
    return run
  }

  private async call(path: string, init?: RequestInit, retried = false): Promise<unknown> {
    const headers: Record<string, string> = { accept: 'application/json' }
    if (init?.body) headers['content-type'] = 'application/json'
    if (this.opts.apiKey) headers['x-api-key'] = this.opts.apiKey
    let res: Response
    try {
      res = await this.schedule(() =>
        this.fetchImpl(`${this.opts.baseUrl ?? JUPITER_SWAP_V2}${path}`, { ...init, headers, signal: AbortSignal.timeout(12_000) }),
      )
    } catch {
      throw new HttpError(502, 'swap_unavailable', 'Swap service unreachable, retry shortly')
    }
    if (res.status === 429 && !retried) {
      await this.sleep(2_500)
      return this.call(path, init, true)
    }
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null
    if (res.status === 429) throw new HttpError(503, 'swap_busy', 'Swap service is busy, retry shortly')
    if (!res.ok) {
      const msg = typeof body?.error === 'string' ? body.error : `Jupiter ${res.status}`
      if (res.status >= 500) throw new HttpError(502, 'swap_unavailable', msg)
      throw new HttpError(422, 'no_route', `No swap route: ${msg}`)
    }
    return body
  }

  async order(p: OrderParams): Promise<JupOrder> {
    const q = new URLSearchParams({ inputMint: p.inputMint, outputMint: p.outputMint, amount: p.amount.toString(), taker: p.taker })
    if (p.receiver) q.set('receiver', p.receiver)
    if (p.referralAccount && p.referralFeeBps) {
      q.set('referralAccount', p.referralAccount)
      q.set('referralFee', String(p.referralFeeBps))
    }
    const raw = OrderSchema.safeParse(await this.call(`/order?${q}`))
    if (!raw.success) throw new HttpError(502, 'swap_unavailable', 'Unexpected swap quote format')
    const o = raw.data
    return {
      requestId: o.requestId,
      inputMint: o.inputMint,
      outputMint: o.outputMint,
      inAmount: BigInt(o.inAmount),
      outAmount: BigInt(o.outAmount),
      minOut: BigInt(o.otherAmountThreshold),
      slippageBps: o.slippageBps ?? 0,
      priceImpactPct: Number(o.priceImpactPct ?? 0),
      transaction: o.transaction || null,
      gasless: o.gasless ?? false,
      router: o.router ?? null,
      taker: o.taker ?? null,
      expireAtMs: o.expireAt === null || o.expireAt === undefined ? null : Number(o.expireAt) * 1000,
      errorCode: o.errorCode ?? null,
      errorMessage: o.errorMessage ?? null,
    }
  }

  async execute(p: { requestId: string; signedTransaction: string }): Promise<JupExecuteResult> {
    const body = (await this.call('/execute', { method: 'POST', body: JSON.stringify(p) })) as Record<string, unknown>
    const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : null)
    return {
      status: body.status === 'Success' ? 'Success' : 'Failed',
      signature: str(body.signature),
      code: typeof body.code === 'number' ? body.code : null,
      error: str(body.error),
      totalInputAmount: str(body.totalInputAmount),
      totalOutputAmount: str(body.totalOutputAmount),
    }
  }

  /**
   * Exact-output emulation (Jupiter v2 is ExactIn only): start from a spot-price estimate and
   * re-quote proportionally until the guaranteed minimum output covers `targetOut`, preferring
   * the smallest input that does. At most `maxOrders` /order calls.
   */
  async lockExactOut(p: {
    inputMint: string
    outputMint: string
    targetOut: bigint
    taker: string
    receiver?: string
    inDecimals: number
    outDecimals: number
    inPriceUsd: number
    outPriceUsd: number
    referralAccount?: string
    referralFeeBps?: number
    maxOrders?: number
    /** Stop refining once overshoot is at or below this. */
    goodEnoughBps?: number
  }): Promise<{ order: JupOrder; attempts: number; overshootBps: number }> {
    const maxOrders = p.maxOrders ?? 3
    const goodEnough = p.goodEnoughBps ?? 60
    let amount = initialAmountIn({
      targetOut: p.targetOut,
      outDecimals: p.outDecimals,
      inDecimals: p.inDecimals,
      inPriceUsd: p.inPriceUsd,
      outPriceUsd: p.outPriceUsd,
      slippageBps: 50,
      marginBps: 20,
    })
    const ceiling = amount * 2n
    let best: JupOrder | null = null
    let attempts = 0
    const tried = new Set<bigint>()

    while (attempts < maxOrders && !tried.has(amount)) {
      tried.add(amount)
      attempts++
      const o = await this.order({ ...p, amount, receiver: p.receiver })
      if (o.inputMint !== p.inputMint || o.outputMint !== p.outputMint) {
        throw new HttpError(502, 'swap_mismatch', 'Swap quote does not match the request')
      }
      if (o.taker && o.taker !== p.taker) throw new HttpError(502, 'swap_mismatch', 'Swap quote is for a different wallet')
      if (o.errorCode) {
        const [code, msg] = ORDER_ERRORS[o.errorCode] ?? ['swap_rejected', o.errorMessage ?? 'Swap rejected']
        throw new HttpError(422, code, msg)
      }
      if (o.minOut >= p.targetOut && (!best || o.inAmount < best.inAmount)) best = o
      if (best && overshootBps(best.minOut, p.targetOut) <= goodEnough) break
      const next = proportionalAmountIn(o.inAmount, o.minOut, p.targetOut)
      if (next > ceiling) break
      amount = next
    }
    if (!best) throw new HttpError(409, 'price_moved', 'Price moved while quoting, please retry')
    if (!best.transaction) throw new HttpError(422, 'swap_rejected', best.errorMessage ?? 'Swap transaction unavailable')
    return { order: best, attempts, overshootBps: overshootBps(best.minOut, p.targetOut) }
  }
}
