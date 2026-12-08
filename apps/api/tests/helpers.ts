import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { loadConfig } from '../src/config.js'
import type { Deps } from '../src/deps.js'
import { CoinGeckoRest } from '../src/services/coingeckoRest.js'
import { PriceHub } from '../src/services/coingeckoWs.js'
import { IdentityService, type SeekerReader } from '../src/services/identity.js'
import type { ChainReader, ParsedTx } from '../src/services/chain.js'
import { IntentStore } from '../src/services/intents.js'
import { JupiterV2 } from '../src/services/jupiterV2.js'
import { SgtAuth } from '../src/services/sgtAuth.js'

const here = dirname(fileURLToPath(import.meta.url))
export const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(join(here, 'fixtures', 'coingecko', `${name}.json`), 'utf8'))

export const fixtureJupiter = (name: string): unknown =>
  JSON.parse(readFileSync(join(here, 'fixtures', 'jupiter', `${name}.json`), 'utf8'))

export const PAYER = 'US517G5965aydkZ46HS38QLi7UQiSojurfbQfKCELFx'
export const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
export const FAKE_SKR = 'DwqSMh7ooJp6qcFNumDEAvb69xAKMbutQoiAvNEpAPmU'
export const UNKNOWN_MINT = 'BFbSg8tr4eyjfVHVb2a3T8aZKRkmhNdqsdWmeQBtXg9Y'

export const FX_FIXTURE = {
  'usd-coin': { usd: 0.999722, eur: 0.9213, gbp: 0.7871, ngn: 1367.23, php: 64.14, brl: 5.76, cad: 1.39, aud: 1.52 },
  solana: { usd: 59.07, eur: 54.43, gbp: 46.5, ngn: 80783, php: 3789.89, brl: 340.22, cad: 82.1, aud: 89.8 },
}

export type Route = (url: URL) => { status: number; body: unknown; headers?: Record<string, string> } | undefined

export function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return { status, body, headers }
}

/** Fake fetch that records calls and answers from routes (first match wins). */
export function fakeFetch(routes: Route[]) {
  const calls: { url: URL; headers: Record<string, string> }[] = []
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    calls.push({ url, headers: Object.fromEntries(new Headers(init?.headers).entries()) })
    for (const r of routes) {
      const hit = r(url)
      if (hit) {
        return new Response(JSON.stringify(hit.body), {
          status: hit.status,
          headers: { 'content-type': 'application/json', ...hit.headers },
        })
      }
    }
    return new Response(JSON.stringify({ status: { error_code: 404 } }), { status: 404 })
  }) as typeof fetch
  return { impl, calls }
}

/** Routes that serve the recorded CoinGecko fixtures. */
export const coingeckoFixtureRoutes: Route[] = [
  (u) => (u.pathname.endsWith(`/wallets/${PAYER}/balances`) ? json(200, fixture('wallet-balances')) : undefined),
  (u) => (u.pathname.endsWith(`/wallets/${PAYER}/pnl`) ? json(200, fixture('wallet-pnl')) : undefined),
  (u) => (u.pathname.endsWith(`/tokens/${JUP}/info`) ? json(200, fixture('info-jup')) : undefined),
  (u) => (u.pathname.endsWith(`/tokens/${FAKE_SKR}/info`) ? json(200, fixture('info-fake')) : undefined),
  (u) => (u.pathname.endsWith(`/tokens/${JUP}`) && u.searchParams.get('include') === 'top_pools' ? json(200, fixture('tok-jup')) : undefined),
  (u) =>
    u.pathname.endsWith(`/tokens/${FAKE_SKR}`) && u.searchParams.get('include') === 'top_pools' ? json(200, fixture('tok-fake')) : undefined,
  (u) => {
    if (!u.pathname.includes('/onchain/simple/networks/solana/token_price/')) return undefined
    const known: Record<string, string | null> = {
      So11111111111111111111111111111111111111112: '59.02',
      SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3: '0.00878845',
      [JUP]: '0.4127',
      [FAKE_SKR]: null,
      EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: '0.9997',
    }
    const asked = decodeURIComponent(u.pathname.split('/token_price/')[1]!).split(',')
    const token_prices = Object.fromEntries(asked.filter((a) => a in known).map((a) => [a, known[a]]))
    return json(200, { data: { attributes: { token_prices } } })
  },
  (u) => (u.pathname.endsWith('/simple/price') ? json(200, FX_FIXTURE) : undefined),
]

export function testDeps(overrides: Partial<Deps> = {}, routes: Route[] = coingeckoFixtureRoutes) {
  const config = loadConfig({ COINGECKO_API_KEY: 'CG-test-key' })
  const ff = fakeFetch(routes)
  const coingecko = new CoinGeckoRest({ apiKey: config.coingeckoApiKey, fetch: ff.impl })
  const priceHub = new PriceHub({ apiKey: null, rest: coingecko, logger: { info: () => {}, warn: () => {} } })
  const identity = new IdentityService(fakeSeekerReader())
  const auth = new SgtAuth({ domain: config.siwsDomain, uri: config.siwsUri, sessionSecret: config.sessionSecret, identity })
  const chain = overrides.chain ?? fakeChain()
  const intents = new IntentStore({ chain, sleep: async () => {}, setTimer: () => 0 as unknown as ReturnType<typeof setTimeout>, clearTimer: () => {} })
  const jupiter = new JupiterV2({ apiKey: null, fetch: ff.impl, sleep: async () => {}, minIntervalMs: 0 })
  const deps: Deps = { config, coingecko, priceHub, identity, auth, chain, intents, jupiter, ...overrides } as Deps
  return { deps, calls: ff.calls }
}

/** In-memory stand-in for mainnet .skr + SGT reads. */
export function fakeSeekerReader(
  names: Record<string, string> = {},
  primary: Record<string, string> = {},
  sgt: Record<string, bigint[]> = {},
  fail = false,
): SeekerReader {
  const boom = () => {
    if (fail) throw new Error('rpc down')
  }
  return {
    async resolveName(h) {
      boom()
      return names[h] ? { owner: names[h]!, expiresAt: null } : null
    },
    async primaryName(o) {
      boom()
      return primary[o] ?? null
    },
    async sgtMemberNumbers(o) {
      boom()
      return sgt[o] ?? []
    },
  }
}

/** In-memory chain: transactions by signature, signatures by address (newest first). */
export function fakeChain(txs: Record<string, ParsedTx> = {}, byAddress: Record<string, string[]> = {}): ChainReader & {
  txs: Record<string, ParsedTx>
  byAddress: Record<string, string[]>
} {
  return {
    txs,
    byAddress,
    async getTransaction(sig) {
      return txs[sig] ?? null
    },
    async signaturesForAddress(addr) {
      return (byAddress[addr] ?? []).map((signature) => ({ signature, failed: txs[signature]?.failed ?? false, blockTimeMs: txs[signature]?.blockTimeMs ?? null }))
    },
  }
}
