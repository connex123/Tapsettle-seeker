import { getBase58Decoder } from '@solana/kit'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'

import { useFx, useSolBalance } from '@/data/hooks'
import { loadDevnetHoldings } from '@/data/devnet-holdings'
import { DEMO_PAYER, demoPayableTokens } from '@/demo/fixtures'
import { payDirect, paySwap } from '@/features/pay/flow'
import { checkAgainstIntent, networkIssue, paymentMode, withModeIssue, type GuardResult } from '@/features/pay/guard'
import { parsePaymentUri, UriError, type PaymentRequest } from '@/features/pay/uri'
import type { ReclaimPlan } from '@/features/shortfall/types'
import { api, ApiError, type IntentView, type PayableToken, type QuoteLock } from '@/lib/api'
import { WSOL_MINT } from '@/lib/constants'
import { formatToken, shortAddress } from '@/lib/format'
import { rpcFor } from '@/lib/rpc'
import { addReceipt } from '@/state/receipts'
import { useSettings } from '@/state/settings'
import { useWallet, walletErrorMessage, walletPort } from '@/state/wallet'

import {
  directTransferCost,
  directTransferWire,
  latestLifetime,
  loadReclaimOptions,
  planReclaim,
  reclaimWires,
  shortfallFor,
  targetFromIntent,
  waitForConfirmed,
  type PaymentTarget,
} from './engine'

const NATIVE_SOL = '11111111111111111111111111111111'

export type StepState = 'todo' | 'doing' | 'done' | 'error'
export type PayResult = {
  signature: string | null
  confirming: boolean
  recoveredLamports: bigint
  profitUsedUsd: number | null
  /** Sent, but not confirmed as settling the request: say so plainly, never offer to pay again. */
  problem: string | null
}

const ERROR_COPY: Record<string, string> = {
  price_moved: 'The price moved. Slide to pay again for a fresh quote.',
  insufficient_funds: 'Not enough of this token to cover the bill.',
  insufficient_sol: 'Not enough SOL for network fees.',
  below_gasless_minimum: 'Too small for a no-SOL swap — pick another token or add a little SOL.',
  no_route: 'No swap route for this token right now.',
  unpriced: 'No live price for this token right now.',
  unsupported_token: 'This token isn’t indexed, so it can’t be priced safely.',
  swap_busy: 'Swaps are busy — try again in a few seconds.',
  not_open: 'This payment request is no longer open.',
  amount_changed: 'The merchant’s amount was updated. Check it and slide to pay again.',
  quote_changed: 'The swap got more expensive while you were paying. Check the new amount and slide again.',
  confirming: 'A payment for this request is already confirming. Wait for it before paying again.',
  offline: 'Can’t reach TapSettle. Check your connection.',
}

export function friendlyError(e: unknown): string | null {
  if (e instanceof ApiError) return ERROR_COPY[e.code] ?? e.message
  if (e instanceof UriError) return e.message
  return walletErrorMessage(e)
}

export function useCheckout(uri: string) {
  const settings = useSettings()
  const wallet = useWallet()
  const queryClient = useQueryClient()

  const parsed = useMemo((): { req: PaymentRequest | null; error: string | null } => {
    try {
      return { req: parsePaymentUri(uri), error: null }
    } catch (e) {
      return { req: null, error: friendlyError(e) ?? 'Invalid payment code' }
    }
  }, [uri])
  const req = parsed.req
  const cluster = req?.cluster ?? settings.cluster

  const intentQ = useQuery({
    queryKey: ['intent', req?.tapsettle?.intentId],
    enabled: !!req?.tapsettle,
    queryFn: () =>
      api
        .intent(req!.tapsettle!.intentId)
        .catch((e) => (e instanceof ApiError && e.status === 404 ? null : Promise.reject(e))),
    // The merchant re-prices every ~30 s: keep the amount the payer sees current.
    refetchInterval: (q) => (q.state.data?.status === 'open' ? 15_000 : false),
  })
  const externalQ = useQuery({
    queryKey: ['reverse', req?.recipient],
    enabled: !!req && !req.tapsettle,
    queryFn: () => api.reverse(req!.recipient).catch(() => null),
  })

  const intent: IntentView | null = intentQ.data ?? null
  // The request decides demo vs real (see paymentMode); a mismatch with this phone blocks payment.
  const mode = paymentMode(settings.demo, intent, !!req && !req.tapsettle)
  const demo = mode.demo
  const guard: GuardResult | null =
    // A failed lookup is a connection problem, not a fake code: no verdict until it loads.
    req && (!req.tapsettle || (intentQ.isFetched && !intentQ.isError))
      ? withModeIssue(checkAgainstIntent(req, intent), mode.issue, networkIssue(demo, req.cluster, settings.cluster))
      : null

  const target: PaymentTarget | null = intent
    ? targetFromIntent(intent)
    : req && !req.tapsettle
      ? {
          intentId: null,
          merchant: req.recipient,
          mint: req.mint,
          amountAtomic: req.amountAtomic,
          decimals: req.decimals,
          reference: req.references[0] ?? null,
          memo: req.memo ?? 'tapsettle',
        }
      : null
  const asset = intent?.settlementAsset ?? req?.asset ?? 'USDC'
  const fiat = intent?.fiat ?? settings.fiat
  const fx = useFx(fiat)
  const tokenAmount = target ? Number(target.amountAtomic) / 10 ** target.decimals : 0
  const targetUsd = fx.data ? tokenAmount * fx.data.pricesUsd[asset] : null
  const fiatDisplay =
    intent?.fiatDisplay ??
    (fx.data
      ? `≈ ${new Intl.NumberFormat('en', { style: 'currency', currency: fiat, currencyDisplay: 'narrowSymbol' }).format(tokenAmount * fx.data.prices[asset])}`
      : '')

  // A demo request is always paid by the sample wallet, never a real one: its holdings are samples,
  // and a real wallet must never be asked to sign for a payment that moves nothing.
  const payer = demo ? DEMO_PAYER : wallet.address
  const isDemoPayer = demo

  const payableQ = useQuery({
    queryKey: ['payable', payer, target?.mint, Math.round((targetUsd ?? 0) * 100), demo, cluster],
    enabled: !!payer && !!target && targetUsd !== null && !!guard && !guard.blocked && !!fx.data,
    queryFn: () =>
      demo
        ? Promise.resolve(demoPayableTokens(targetUsd!, fx.data!.pricesUsd.SOL, fx.data!.pricesUsd.SKR))
        : cluster === 'devnet'
          ? // Devnet: the payer's real devnet balances (CoinGecko holdings are mainnet-only).
            loadDevnetHoldings(payer!, { solUsd: fx.data!.pricesUsd.SOL, targetUsd })
          : api.payableTokens(payer!, targetUsd!, target!.mint),
    staleTime: 30_000,
  })

  const [chosenMint, setChosenMint] = useState<string | null>(null)
  const allTokens = payableQ.data ? [...payableQ.data.buckets.profit, ...payableQ.data.buckets.ready] : []
  const defaultToken = payableQ.data?.featured?.coversTarget
    ? payableQ.data.featured
    : (allTokens.find((t) => t.isSettlementAsset && t.coversTarget) ?? allTokens.find((t) => t.coversTarget) ?? null)
  const token: PayableToken | null = allTokens.find((t) => t.mint === chosenMint) ?? defaultToken
  const isDirect = !!token && (token.isSettlementAsset || token.mint === target?.mint)
  const isExternal = !!req && !req.tapsettle

  const quoteQ = useQuery({
    queryKey: ['quote', intent?.intentId, token?.mint, payer, demo],
    enabled: !!intent && !!token && !isDirect && !!payer && intent.status === 'open',
    queryFn: async (): Promise<QuoteLock> => {
      if (demo || intent!.cluster === 'devnet') {
        const inUsd = targetUsd! * 1.003
        return {
          intentId: intent!.intentId,
          requestId: 'demo',
          transaction: '',
          inputMint: token!.mint,
          inAmount: '0',
          inAmountUi: String(inUsd / token!.priceUsd),
          inAmountUsd: inUsd,
          outAmountMin: intent!.tokenAmountAtomic,
          outAmountTarget: intent!.tokenAmountAtomic,
          overshootBps: 30,
          priceImpactPct: 0.0005,
          slippageBps: 50,
          gasless: false,
          router: 'demo',
          referralFeeBps: 0,
          lockExpiresAt: Date.now() + 30_000,
          attribution: '',
        }
      }
      return api.lockQuote({ intentId: intent!.intentId, inputMint: token!.mint, taker: payer! })
    },
    staleTime: 20_000,
    refetchInterval: 25_000,
    retry: false,
  })
  const quote = quoteQ.data ?? null

  const solQ = useSolBalance(payer, cluster, demo)

  const costQ = useQuery({
    queryKey: ['cost', isDirect, target?.merchant, target?.mint, cluster, quote?.gasless, demo],
    enabled: !!target && !!token && (isDirect || !!quote),
    queryFn: async () => {
      if (isDirect)
        return demo ? 5_000n : directTransferCost({ merchant: target!.merchant, mint: target!.mint, cluster })
      if (quote!.gasless) return 0n
      // Swap: fees + a possible new token account for the merchant (worst case), live rent.
      const rent = await rpcFor(cluster).getMinimumBalanceForRentExemption(165n).send()
      return 15_000n + rent
    },
  })

  const payLamports =
    !isDirect && token && (token.mint === NATIVE_SOL || token.mint === WSOL_MINT) && quote ? BigInt(quote.inAmount) : 0n
  const shortLamports =
    solQ.data !== undefined && costQ.data !== undefined
      ? shortfallFor({
          solLamports: solQ.data,
          payLamports,
          feeLamports: costQ.data,
          gasless: !isDirect && !!quote?.gasless,
        })
      : 0n

  const reclaimQ = useQuery({
    queryKey: ['reclaim', payer, cluster, demo],
    enabled: !!payer && shortLamports > 0n && !!fx.data,
    queryFn: () => loadReclaimOptions({ owner: payer!, cluster, demo, solUsd: fx.data!.pricesUsd.SOL }),
    staleTime: 60_000,
  })
  const [forced, setForced] = useState<Set<string>>(new Set())
  const plan: ReclaimPlan | null = useMemo(
    () =>
      reclaimQ.data && shortLamports > 0n
        ? planReclaim({ options: reclaimQ.data.options, needLamports: shortLamports, forcedIds: forced })
        : null,
    [reclaimQ.data, shortLamports, forced],
  )

  const [steps, setSteps] = useState<{ label: string; state: StepState }[]>([])
  const [paying, setPaying] = useState(false)
  const [payError, setPayError] = useState<string | null>(null)
  const [result, setResult] = useState<PayResult | null>(null)

  const canPay =
    !!target &&
    !!token &&
    !!payer &&
    !!guard &&
    !guard.blocked &&
    (isDirect || !!quote) &&
    (shortLamports === 0n || !!plan?.covered) &&
    !paying &&
    !(isExternal && !isDirect)

  const pay = async () => {
    if (!target || !token || !payer) return
    setPayError(null)
    setPaying(true)
    const reclaim = plan?.selected ?? []
    const labels = [
      ...(reclaim.length ? ['Recovering trapped SOL'] : []),
      demo ? 'Sample wallet approves' : 'Approve in your wallet',
      'Paying the merchant',
      'Verified on-chain',
    ]
    const st = labels.map((label) => ({ label, state: 'todo' as StepState }))
    const set = (i: number, state: StepState) => {
      st[i] = { ...st[i]!, state }
      setSteps([...st])
    }
    setSteps([...st])
    const profitUsedUsd =
      token.bucket === 'profit' && token.profitRatio
        ? (isDirect ? (targetUsd ?? 0) : (quote?.inAmountUsd ?? 0)) * token.profitRatio
        : null
    try {
      let signature: string | null = null
      let confirming = false
      let problem: string | null = null
      let usedQuote = quote
      // The sample wallet signs nothing, so a demo with it never needs the network's blockhash.
      const lifetime = demo ? null : await latestLifetime(cluster)
      const recovered = plan?.netLamports && reclaim.length ? plan.netLamports : 0n

      if (demo) {
        // The sample wallet signs nothing; the server settles the demo request.
        set(0, 'doing')
        for (let i = 0; i < st.length - 1; i++) set(i, 'done')
        set(st.length - 1, 'doing')
        // Never show a demo success for anything but a TapSettle demo request.
        if (!intent?.demo) throw new ApiError(400, 'not_demo', 'Demo mode can only pay TapSettle demo requests.')
        await api.demoSettle(intent.intentId)
        set(st.length - 1, 'done')
      } else if (isDirect) {
        let payTarget = target
        if (target.intentId) {
          // Re-read the request right before signing: it may have been paid, cancelled or re-priced.
          const fresh = await api.intent(target.intentId)
          queryClient.setQueryData(['intent', target.intentId], fresh)
          if (fresh.status === 'pending') throw new ApiError(409, 'confirming', ERROR_COPY.confirming!)
          if (fresh.status !== 'open') throw new ApiError(409, 'not_open', ERROR_COPY.not_open!)
          const now = BigInt(fresh.tokenAmountAtomic)
          // Small re-pricing (the fiat amount is fixed): pay the current amount. A bigger jump: re-confirm.
          if (now * 1000n > target.amountAtomic * 1005n)
            throw new ApiError(409, 'amount_changed', ERROR_COPY.amount_changed!)
          payTarget = { ...target, amountAtomic: now }
        }
        const wires = reclaim.length ? reclaimWires(reclaim, payer, lifetime!) : []
        const paymentTx = await directTransferWire({ payer, target: payTarget, lifetime: lifetime! })
        set(0, 'doing')
        if (!target.intentId) {
          // Third-party Solana Pay code: no TapSettle request to verify against.
          const [sigs = []] = await walletPort.transact([
            {
              method: 'signAndSendTransactions',
              payloads: [...wires, paymentTx],
              options: { commitment: 'confirmed', waitForCommitmentToSendNextTransaction: true },
            },
          ])
          st.forEach((_, i) => set(i, 'done'))
          signature = sigs.length ? getBase58Decoder().decode(sigs[sigs.length - 1]!) : null
        } else {
          const out = await payDirect({
            api,
            wallet: walletPort,
            intentId: target.intentId,
            reclaimTxs: wires,
            paymentTx,
          })
          for (let i = 0; i < st.length - 1; i++) set(i, 'done')
          set(st.length - 1, out.confirming ? 'doing' : 'done')
          signature = out.signature
          confirming = out.confirming
          problem = out.problem
        }
      } else {
        let q = quote!
        if (q.lockExpiresAt < Date.now() + 3_000) {
          q = await api.lockQuote({ intentId: intent!.intentId, inputMint: token.mint, taker: payer })
          queryClient.setQueryData(['quote', intent?.intentId, token.mint, payer, demo], q)
          // Never sign more than the payer saw (beyond a hair of slippage): show the new quote first.
          if (BigInt(q.inAmount) * 1000n > BigInt(quote!.inAmount) * 1005n)
            throw new ApiError(409, 'quote_changed', ERROR_COPY.quote_changed!)
        }
        usedQuote = q
        const wires = reclaim.length ? reclaimWires(reclaim, payer, lifetime!) : []
        set(0, 'doing')
        const out = await paySwap({
          api,
          wallet: walletPort,
          intentId: intent!.intentId,
          taker: payer,
          quote: q,
          reclaimTxs: wires,
          waitForReclaim: async (sigs) => {
            set(0, 'done')
            set(1, 'done')
            await waitForConfirmed(sigs, cluster)
          },
        })
        for (let i = 0; i < st.length - 1; i++) set(i, 'done')
        set(st.length - 1, out.confirming ? 'doing' : 'done')
        signature = out.signature
        confirming = out.confirming
        problem = out.problem
      }

      addReceipt({
        kind: 'paid',
        owner: payer,
        at: Date.now(),
        cluster,
        demo,
        // A third-party code has no fiat amount: record what it was worth when paid.
        fiat: intent?.fiat ?? (fx.data ? fiat : null),
        fiatAmount: intent?.fiatAmount ?? (fx.data ? (tokenAmount * fx.data.prices[asset]).toFixed(2) : null),
        counterparty: intent?.merchant.label ?? externalQ.data?.label ?? shortAddress(target.merchant),
        tokenLabel: isDirect
          ? formatToken(tokenAmount, asset)
          : formatToken(usedQuote?.inAmountUi ?? '0', token.symbol),
        signature,
        recoveredLamports: recovered.toString(),
        profitUsedUsd,
        profitToken: profitUsedUsd ? token.symbol : null,
      })
      // Balances, holdings and trapped SOL all changed: refetch them rather than show stale numbers.
      if (!demo) {
        for (const key of ['sol', 'portfolio', 'payable', 'reclaim'])
          void queryClient.invalidateQueries({ queryKey: [key] })
      } else if (reclaim.length) {
        queryClient.setQueryData(['reclaim', payer, cluster, demo], (d: typeof reclaimQ.data) =>
          d ? { ...d, options: d.options.filter((o) => !reclaim.some((r) => r.id === o.id)) } : d,
        )
      }
      setResult({ signature, confirming, recoveredLamports: recovered, profitUsedUsd, problem })
    } catch (e) {
      const idx = st.findIndex((x) => x.state === 'doing')
      if (idx >= 0) set(idx, 'error')
      const m = friendlyError(e)
      setPayError(m)
      if (!m) setSteps([]) // cancelled: back to the checkout
      if (e instanceof ApiError && e.code === 'price_moved') void quoteQ.refetch()
      if (e instanceof ApiError && (e.code === 'amount_changed' || e.code === 'not_open' || e.code === 'confirming'))
        void intentQ.refetch()
    } finally {
      setPaying(false)
    }
  }

  return {
    parseError: parsed.error,
    req,
    intent,
    intentLoading: intentQ.isLoading,
    /** The request or the exchange rate couldn't load: offer a retry, never a fake-code verdict. */
    loadError: (intentQ.isError || (fx.isError && !fx.data)) as boolean,
    retryLoad: () => {
      if (intentQ.isError) void intentQ.refetch()
      if (fx.isError) void fx.refetch()
    },
    externalIdentity: externalQ.data ?? null,
    guard,
    target,
    asset,
    fiat,
    fiatDisplay,
    tokenAmount,
    targetUsd,
    payer,
    isDemoPayer,
    demo,
    cluster,
    payable: payableQ.data ?? null,
    payableLoading: payableQ.isLoading,
    payableError: payableQ.error ? friendlyError(payableQ.error) : null,
    token,
    setChosenMint,
    isDirect,
    isExternal,
    quote,
    quoteLoading: quoteQ.isFetching && !quote,
    quoteError: quoteQ.error ? friendlyError(quoteQ.error) : null,
    solLamports: solQ.data ?? null,
    shortLamports,
    reclaim: reclaimQ.data ?? null,
    reclaimLoading: reclaimQ.isLoading && shortLamports > 0n,
    plan,
    forced,
    toggleForced: (id: string) =>
      setForced((f) => {
        const n = new Set(f)
        if (n.has(id)) n.delete(id)
        else n.add(id)
        return n
      }),
    solUsd: fx.data?.pricesUsd.SOL ?? null,
    canPay,
    pay,
    paying,
    steps,
    payError,
    result,
  }
}

export type Checkout = ReturnType<typeof useCheckout>
