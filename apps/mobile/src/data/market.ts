import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import EventSource from 'react-native-sse'

import { useFx } from '@/data/hooks'
import { loadDevnetHoldings } from '@/data/devnet-holdings'
import { DEMO_PAYER, demoPayableTokens } from '@/demo/fixtures'
import { api, type PriceTick } from '@/lib/api'
import { SETTLEMENT_MINTS } from '@/lib/constants'
import { useSettings } from '@/state/settings'
import { useWallet } from '@/state/wallet'

/** SOL / USDC / SKR market rows from CoinGecko /coins/markets (via the backend). */
export function useMarkets() {
  return useQuery({ queryKey: ['markets'], queryFn: () => api.markets(), refetchInterval: 60_000, staleTime: 45_000 })
}

/**
 * Live USD prices from the backend's single CoinGecko WebSocket, fanned out over SSE.
 * Pass `enabled = false` when the screen is hidden so the socket can sleep.
 */
export function useLivePrices(mints: string[], enabled = true) {
  const [ticks, setTicks] = useState<Record<string, PriceTick>>({})
  const [live, setLive] = useState(false)
  const key = [...new Set(mints)].sort().join(',')
  useEffect(() => {
    if (!enabled || !key) return
    const es = new EventSource<'price'>(api.priceStreamUrl(key.split(',')), { pollingInterval: 5_000 })
    es.addEventListener('open', () => setLive(true))
    es.addEventListener('error', () => setLive(false))
    es.addEventListener('price', (e) => {
      if (!e.data) return
      try {
        const t = JSON.parse(e.data) as PriceTick
        setTicks((prev) => (prev[t.mint]?.usd === t.usd ? prev : { ...prev, [t.mint]: t }))
      } catch {
        // ignore malformed frames
      }
    })
    return () => {
      es.removeAllEventListeners()
      es.close()
      setLive(false)
    }
  }, [key, enabled])
  return { ticks, live }
}

/**
 * Whole-wallet holdings. Mainnet: CoinGecko holdings, PnL and safety buckets (via the backend).
 * Devnet: balances read straight from the devnet chain. Demo mode uses the sample wallet.
 */
export function usePortfolio() {
  const settings = useSettings()
  const wallet = useWallet()
  const fx = useFx(settings.fiat)
  // Sample holdings only fill in when no wallet is connected. A connected wallet always shows
  // its real holdings, even with Demo mode on.
  const sample = settings.demo && !wallet.address
  const owner = wallet.address ?? (sample ? DEMO_PAYER : null)
  const devnet = !sample && settings.cluster === 'devnet'
  const settlementMint = SETTLEMENT_MINTS[settings.settlementAsset]
  const q = useQuery({
    queryKey: ['portfolio', owner, sample, devnet ? 'devnet' : settlementMint],
    enabled: !!owner && (sample || devnet ? !!fx.data : true),
    queryFn: () =>
      sample
        ? Promise.resolve(demoPayableTokens(25, fx.data!.pricesUsd.SOL, fx.data!.pricesUsd.SKR))
        : devnet
          ? loadDevnetHoldings(owner!, { solUsd: fx.data!.pricesUsd.SOL })
          : api.portfolio(owner!, settlementMint),
    staleTime: 30_000,
    refetchInterval: 60_000,
  })
  // Sample and devnet values need the exchange rate: if it fails, say so instead of loading forever.
  const fxFailed = (sample || devnet) && fx.isError && !fx.data
  return {
    ...q,
    isError: q.isError || fxFailed,
    refetch: () => {
      if (fxFailed) void fx.refetch()
      return q.refetch()
    },
    owner,
    demo: sample,
    devnet,
  }
}

export function useTokenSafety(mint: string | null) {
  return useQuery({
    queryKey: ['safety', mint],
    enabled: !!mint,
    queryFn: () => api.tokenSafety(mint!),
    staleTime: 5 * 60_000,
    retry: false,
  })
}
