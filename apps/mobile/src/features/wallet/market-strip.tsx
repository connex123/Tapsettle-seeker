import Ionicons from '@expo/vector-icons/Ionicons'
import { router, useIsFocused } from 'expo-router'
import { useMemo } from 'react'
import { Text, View } from 'react-native'

import { useLivePrices, useMarkets } from '@/data/market'
import { TokenAvatar } from '@/ui/kit'
import { PressableScale, PulseDot, Skeleton } from '@/ui/motion'
import { colors, fonts, shadows, space } from '@/ui/theme'

import { ChangeChip, LivePrice } from './market-card'
import { withLivePrices } from './portfolio'

/** Compact live ticker for SOL / USDC / SKR. Tap opens the Wallet tab. */
export function MarketStrip() {
  const focused = useIsFocused()
  const markets = useMarkets()
  const mints = useMemo(() => (markets.data?.assets ?? []).map((a) => a.mint), [markets.data])
  const { ticks, live } = useLivePrices(mints, focused)
  const assets = useMemo(() => withLivePrices(markets.data?.assets ?? [], ticks), [markets.data, ticks])
  if (markets.isError) return null

  return (
    <PressableScale
      onPress={() => router.navigate('/wallet')}
      scaleTo={0.98}
      accessibilityRole="button"
      accessibilityLabel="Open live markets"
      style={{
        borderRadius: 22,
        padding: space.md,
        gap: space.sm,
        backgroundColor: 'rgba(255,255,255,0.72)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.9)',
        boxShadow: shadows.card,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {live ? <PulseDot color={colors.profit} size={7} /> : null}
        <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: colors.textSecondary, flex: 1 }}>
          {live ? 'Live prices' : 'Prices'}
        </Text>
        <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.brand }}>Markets</Text>
        <Ionicons name="chevron-forward" size={13} color={colors.brand} />
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {assets.length
          ? assets.map((a) => (
              <View key={a.key} style={{ flex: 1, gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <TokenAvatar symbol={a.symbol} imageUrl={a.imageUrl} size={20} />
                  <Text style={{ fontFamily: fonts.semibold, fontSize: 13, color: colors.text }}>{a.symbol}</Text>
                </View>
                {a.priceUsd !== null ? (
                  <LivePrice usd={a.priceUsd} style={{ fontFamily: fonts.displaySemi, fontSize: 15 }} />
                ) : null}
                <ChangeChip pct={a.change24hPct} small />
              </View>
            ))
          : [0, 1, 2].map((i) => (
              <View key={i} style={{ flex: 1, gap: 6 }}>
                <Skeleton height={20} width={60} />
                <Skeleton height={16} width={70} />
              </View>
            ))}
      </View>
    </PressableScale>
  )
}
