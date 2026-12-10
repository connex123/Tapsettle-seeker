import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import EventSource from 'react-native-sse'

import { api, type IntentView } from '@/lib/api'
import type { FiatCode } from '@/lib/constants'
import { rpcFor } from '@/lib/rpc'
import { DEMO_PAYER, DEMO_SOL_LAMPORTS } from '@/demo/fixtures'
import { address } from '@solana/kit'
import { formatFiat, formatPrice, formatUsd } from '@/lib/format'
import { useSettings } from '@/state/settings'

/** Settlement prices in the chosen fiat (CoinGecko via the backend), refreshed every 15 s. */
export function useFx(fiat: FiatCode) {
  return useQuery({ queryKey: ['fx', fiat], queryFn: () => api.fx(fiat), refetchInterval: 15_000, staleTime: 10_000 })
}

export function useSolBalance(owner: string | null, cluster: 'mainnet' | 'devnet', demo: boolean) {
  return useQuery({
    queryKey: ['sol', owner, cluster, demo],
    enabled: !!owner,
    queryFn: async () => {
      if (demo && owner === DEMO_PAYER) return DEMO_SOL_LAMPORTS
      const { value } = await rpcFor(cluster).getBalance(address(owner!), { commitment: 'confirmed' }).send()
      return value
    },
    refetchInterval: 20_000,
  })
}

/**
 * Live status of a payment request over SSE. The merchant screen flips to Paid the moment the
 * backend verifies the payment on-chain.
 */
export function useIntentStream(initial: IntentView | null) {
  const [intent, setIntent] = useState<IntentView | null>(initial)
  const [connected, setConnected] = useState(false)
  // Many failed reconnects in a row (e.g. the server no longer knows this request): stop pretending.
  const [failures, setFailures] = useState(0)
  const id = initial?.intentId
  // Reset to the new request during render when the id changes (React's recommended pattern).
  const [trackedId, setTrackedId] = useState(id)
  if (trackedId !== id) {
    setTrackedId(id)
    setIntent(initial)
    setFailures(0)
  }
  useEffect(() => {
    if (!id) return
    const es = new EventSource<'status'>(api.intentStreamUrl(id), { pollingInterval: 3_000 })
    es.addEventListener('open', () => {
      setConnected(true)
      setFailures(0)
    })
    es.addEventListener('error', () => {
      setConnected(false)
      setFailures((n) => n + 1)
    })
    es.addEventListener('status', (e) => {
      if (!e.data) return
      try {
        const next = JSON.parse(e.data) as IntentView
        setIntent(next)
        if (next.status === 'paid' || next.status === 'expired') es.close()
      } catch {
        // ignore malformed frames
      }
    })
    return () => {
      es.removeAllEventListeners()
      es.close()
    }
  }, [id])
  return { intent, setIntent, connected, lost: !connected && failures >= 5 }
}

/** Seconds until `deadline` (ms), ticking every second. */
export function useCountdown(deadline: number | null | undefined) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!deadline) return
    const t = setInterval(() => setNow(Date.now()), 1_000)
    return () => clearInterval(t)
  }, [deadline])
  return deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : 0
}

/**
 * Formats a USD amount in the user's chosen currency, using the live CoinGecko rate from
 * the backend. Falls back to USD until the rate loads. Market prices stay in USD.
 */
export function useMoney() {
  const { fiat } = useSettings()
  const fx = useFx(fiat)
  const rate = fx.data?.fiatPerUsd
  const local = fiat !== 'USD' && !!rate
  const money = (usd: number) => (local ? formatFiat(usd * rate, fiat) : formatUsd(usd))
  /** A token's unit price in the same currency, keeping precision for micro-caps. */
  const price = (usd: number) => (local ? formatPrice(usd * rate, fiat) : formatPrice(usd))
  return Object.assign(money, { price })
}
