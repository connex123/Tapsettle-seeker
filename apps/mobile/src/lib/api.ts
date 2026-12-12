// Typed client for apps/api. The app holds NO market-data keys: everything CoinGecko/Jupiter
// goes through this backend.

import type { FiatCode } from './constants'

export const API_BASE_URL = (process.env.EXPO_PUBLIC_API_BASE_URL ?? 'https://tapsettle-api.fly.dev').replace(/\/$/, '')

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export type SgtStatus = { verified: boolean; memberNumber: number | null; devPreview: boolean }
export type MerchantIdentity = { address: string; skr: string | null; sgt: SgtStatus; label: string }

export type IntentView = {
  intentId: string
  status: 'open' | 'pending' | 'paid' | 'expired'
  reference: string
  cluster: 'mainnet' | 'devnet'
  merchant: MerchantIdentity
  label: string
  settlementAsset: 'USDC' | 'SKR'
  settlementMint: string
  decimals: number
  tokenAmount: string
  tokenAmountAtomic: string
  fiat: FiatCode
  fiatAmount: string
  fiatDisplay: string
  uri: string
  createdAt: number
  expiresAt: number
  quoteExpiresAt: number
  signature: string | null
  payer: string | null
  paidAt: number | null
  demo?: boolean
  /** A shared payment link: payable for 24 hours instead of 10 minutes. */
  link?: boolean
  attribution: string
}

/** Mirrors apps/api tokenClassifier.PayableToken. */
export type PayableToken = {
  mint: string
  symbol: string
  name: string
  decimals: number
  imageUrl: string | null
  balance: number
  spendableUsd: number
  valueUsd: number
  priceUsd: number
  isCore: boolean
  isSettlementAsset: boolean
  liquidity: 'deep' | 'ok' | 'thin'
  gtScore: number | null
  pnlPct: number | null
  pnlUsd: number | null
  profitRatio: number | null
  coversTarget: boolean
  bucket: 'profit' | 'ready' | 'blocked'
  blockReason: 'impostor' | 'honeypot' | 'illiquid' | 'low_trust' | 'unverified' | null
  headline: string
}

export type PayableTokens = {
  buckets: { profit: PayableToken[]; ready: PayableToken[]; blocked: PayableToken[] }
  featured: PayableToken | null
  pnlAvailable: boolean
  anyCoversTarget: boolean
  hiddenCount: number
  dustCount: number
  attribution: string
}

export type MarketAsset = {
  key: 'SOL' | 'USDC' | 'SKR'
  mint: string
  coingeckoId: string | null
  name: string
  symbol: string
  imageUrl: string | null
  priceUsd: number | null
  change24hPct: number | null
  marketCapUsd: number | null
  volume24hUsd: number | null
  sparkline7d: number[]
}

export type Markets = { assets: MarketAsset[]; asOf: number; attribution: string }

export type TokenSafety = {
  mint: string
  name: string | null
  symbol: string | null
  imageUrl: string | null
  gtScore: number | null
  gtVerified: boolean
  isHoneypot: boolean
  hasMintAuthority: boolean | null
  hasFreezeAuthority: boolean | null
  holdersCount: number | null
  priceUsd: number | null
  totalReserveUsd: number | null
  topPools: { name: string; reserveUsd: number | null }[]
  attribution: string
}

/** One live price tick from the backend's CoinGecko WebSocket hub. */
export type PriceTick = {
  mint: string
  usd: number
  change24hPct: number | null
  ts: number
  source: 'ws' | 'rest'
}

export type BurnVerdictView = {
  mint: string
  verdict: 'SAFE_TO_BURN' | 'UNINDEXED_MANUAL_ONLY' | 'PROTECTED_DO_NOT_BURN'
  reason: string
  symbol?: string | null
  balanceUsd?: number | null
}

export type QuoteLock = {
  intentId: string
  requestId: string
  transaction: string
  inputMint: string
  inAmount: string
  inAmountUi: string
  inAmountUsd: number
  outAmountMin: string
  outAmountTarget: string
  overshootBps: number
  priceImpactPct: number
  slippageBps: number
  gasless: boolean
  router: string | null
  referralFeeBps: number
  lockExpiresAt: number
  attribution: string
}

/** One transaction of the wallet, reduced to what changed for it (from the chain, via the backend). */
export type ActivityItem = {
  signature: string
  at: number | null
  failed: boolean
  direction: 'in' | 'out' | 'swap' | 'other'
  solLamports: string
  solMovedLamports: string
  feeLamports: string | null
  tokens: { mint: string; amount: string; decimals: number | null; symbol: string | null }[]
  counterparty: string | null
  tapsettle: boolean
}

export type FxSnapshot = {
  fiat: FiatCode
  fiatPerUsd: number
  prices: { USDC: number; SKR: number; SOL: number }
  pricesUsd: { USDC: number; SKR: number; SOL: number }
  asOf: number
  attribution: string
}

type FetchLike = typeof fetch

export const REQUEST_TIMEOUT_MS = 12_000

export function createApi(base = API_BASE_URL, fetchImpl: FetchLike = fetch) {
  async function call<T>(path: string, init?: { method?: string; body?: unknown; token?: string }): Promise<T> {
    const headers: Record<string, string> = { accept: 'application/json' }
    if (init?.body !== undefined) headers['content-type'] = 'application/json'
    if (init?.token) headers.authorization = `Bearer ${init.token}`
    let res: Response
    // A hung connection must fail, not spin forever: every call gives up after REQUEST_TIMEOUT_MS.
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS)
    try {
      res = await fetchImpl(`${base}${path}`, {
        method: init?.method ?? (init?.body !== undefined ? 'POST' : 'GET'),
        headers,
        body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
        signal: ctrl.signal,
      })
    } catch {
      throw new ApiError(0, 'offline', 'Can’t reach TapSettle. Check your connection.')
    } finally {
      clearTimeout(timer)
    }
    const json = (await res.json().catch(() => null)) as { error?: { code: string; message: string } } | null
    if (!res.ok && res.status !== 202) {
      throw new ApiError(
        res.status,
        json?.error?.code ?? 'http_error',
        json?.error?.message ?? `Request failed (${res.status})`,
      )
    }
    return json as T
  }
  const enc = encodeURIComponent
  return {
    fx: (fiat: FiatCode) => call<FxSnapshot>(`/api/fx?fiat=${fiat}`),
    payableTokens: (wallet: string, targetUsd: number, settlementMint: string) =>
      call<PayableTokens>(
        `/api/wallet/${enc(wallet)}/payable-tokens?targetUsd=${targetUsd.toFixed(2)}&settlementMint=${enc(settlementMint)}`,
      ),
    activity: (wallet: string, cluster: 'mainnet' | 'devnet') =>
      call<{ address: string; cluster: string; items: ActivityItem[] }>(
        `/api/wallet/${enc(wallet)}/activity?cluster=${cluster}`,
      ),
    /** Whole-wallet view (no bill amount): holdings, PnL and safety buckets. */
    portfolio: (wallet: string, settlementMint: string) =>
      call<PayableTokens>(`/api/wallet/${enc(wallet)}/payable-tokens?settlementMint=${enc(settlementMint)}`),
    markets: () => call<Markets>('/api/markets'),
    tokenSafety: (mint: string) => call<TokenSafety>(`/api/token/${enc(mint)}/safety`),
    /** Burn Safety Oracle, chunked to the backend's 20-per-call limit. */
    async burnVerdicts(
      candidates: { mint: string; uiAmount: number; recoverableRentUsd: number }[],
    ): Promise<BurnVerdictView[]> {
      const out: BurnVerdictView[] = []
      for (let i = 0; i < candidates.length; i += 20) {
        const r = await call<{ results: BurnVerdictView[] }>('/api/shortfall/evaluate-burn-candidates', {
          body: { candidates: candidates.slice(i, i + 20) },
        })
        out.push(...r.results)
      }
      return out
    },
    createIntent: (body: {
      merchant: string
      settlementAsset: 'USDC' | 'SKR'
      fiat: FiatCode
      fiatAmount: string
      label?: string
      cluster?: 'mainnet' | 'devnet'
      demo?: boolean
      link?: boolean
    }) => call<IntentView & { cancelToken?: string }>('/api/intents', { body }),
    /** Merchant only: the token comes back from createIntent and never appears in the QR. */
    cancelIntent: (id: string, cancelToken: string) =>
      call<IntentView>(`/api/intents/${enc(id)}/cancel`, { body: { cancelToken } }),
    intent: (id: string) => call<IntentView>(`/api/intents/${enc(id)}`),
    refreshIntent: (id: string) => call<IntentView>(`/api/intents/${enc(id)}/refresh`, { method: 'POST' }),
    claim: (id: string, signature: string) =>
      call<IntentView & { reason?: string; message?: string }>(`/api/intents/${enc(id)}/claim`, {
        body: { signature },
      }),
    lockQuote: (body: { intentId: string; inputMint: string; taker: string }) =>
      call<QuoteLock>('/api/quote/lock', { body }),
    executeQuote: (body: { intentId: string; requestId: string; signedTransaction: string }) =>
      call<IntentView & { verified: boolean; reason: string | null }>('/api/quote/execute', { body }),
    resolveSkr: (handle: string) =>
      call<{ handle: string; owner: string; expiresAt: number | null; sgt: SgtStatus }>(
        `/api/identity/resolve/${enc(handle)}`,
      ),
    reverse: (addr: string) => call<MerchantIdentity>(`/api/identity/reverse/${enc(addr)}`),
    /**
     * With an address, the server also returns `message`: the exact sign-in text to sign. `cluster`
     * names the network the wallet is authorized for, so wallets don't refuse a mismatched chain.
     */
    siwsNonce: (opts: { address?: string; cluster: 'mainnet' | 'devnet' }) =>
      call<{
        domain: string
        uri: string
        statement: string
        version: '1'
        chainId: 'solana:mainnet' | 'solana:devnet'
        nonce: string
        issuedAt: string
        expirationTime: string
        message?: string
      }>('/api/siws/nonce', { body: opts }),
    siwsVerify: (body: { address: string; nonce: string; signature: number[]; signedMessage: number[] }) =>
      call<{ address: string; token: string; sgt: SgtStatus; badge: string | null }>('/api/siws/verify', { body }),
    demoSettle: (id: string) => call<IntentView>(`/api/intents/${enc(id)}/demo-settle`, { method: 'POST' }),
    intentStreamUrl: (id: string) => `${base}/api/intents/${enc(id)}/stream`,
    priceStreamUrl: (mints: string[]) => `${base}/api/stream/prices?mints=${mints.map(enc).join(',')}`,
  }
}

export type Api = ReturnType<typeof createApi>
export const api = createApi()
