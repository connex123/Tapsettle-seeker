import Ionicons from '@expo/vector-icons/Ionicons'
import { useEffect, useRef, useState } from 'react'
import { StyleSheet, Text, View, type TextStyle } from 'react-native'
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated'

import type { MarketAsset } from '@/lib/api'
import { formatPct, formatPrice } from '@/lib/format'
import { Sparkline } from '@/ui/illustrations'
import { TokenAvatar } from '@/ui/kit'
import { PressableScale, Skeleton } from '@/ui/motion'
import { colors, fonts, radius, shadows, space } from '@/ui/theme'

const UP = '#10B981'
const DOWN = '#EF4444'

/** A price that flashes green/red and nudges when a live tick moves it. */
export function LivePrice({ usd, style, dark }: { usd: number; style?: TextStyle; dark?: boolean }) {
  const prev = useRef(usd)
  const flash = useSharedValue(0)
  const dir = useSharedValue(0)
  useEffect(() => {
    if (usd === prev.current) return
    dir.set(usd > prev.current ? 1 : -1)
    prev.current = usd
    flash.set(withSequence(withTiming(1, { duration: 120 }), withTiming(0, { duration: 900 })))
  }, [usd, flash, dir])
  const base = dark ? '#FFFFFF' : colors.text
  const a = useAnimatedStyle(() => ({
    color: interpolateColor(flash.value, [0, 1], [base, dir.value > 0 ? UP : DOWN]),
    transform: [{ translateY: -flash.value * dir.value * 1.5 }],
  }))
  return <Animated.Text style={[style, a]}>{formatPrice(usd)}</Animated.Text>
}

export function ChangeChip({ pct, small }: { pct: number | null; small?: boolean }) {
  if (pct === null) return null
  const up = pct >= 0
  return (
    <View
      style={[st.chip, { backgroundColor: up ? colors.profitSoft : colors.redSoft }, small && { paddingHorizontal: 6 }]}
    >
      <Ionicons
        name={up ? 'caret-up' : 'caret-down'}
        size={small ? 9 : 10}
        color={up ? colors.profitText : colors.redText}
      />
      <Text style={[st.chipText, { color: up ? colors.profitText : colors.redText }, small && { fontSize: 11 }]}>
        {formatPct(pct).replace(/^[+−]/, '')}
      </Text>
    </View>
  )
}

/** One settlement asset: logo, live price, 24h change and a self-drawing 7-day line. */
export function MarketCard({ asset, width, onPress }: { asset: MarketAsset; width: number; onPress?: () => void }) {
  const [w, setW] = useState(0)
  const series = asset.sparkline7d
  const trendUp = series.length > 1 ? series[series.length - 1]! >= series[0]! : (asset.change24hPct ?? 0) >= 0
  return (
    <PressableScale onPress={onPress} scaleTo={0.96} style={[st.card, { width }]} accessibilityRole="button">
      <View style={st.head}>
        <TokenAvatar symbol={asset.symbol} imageUrl={asset.imageUrl} size={28} />
        <Text style={st.sym}>{asset.symbol}</Text>
      </View>
      {asset.priceUsd !== null ? (
        <LivePrice usd={asset.priceUsd} style={st.price} />
      ) : (
        <Skeleton height={20} width={70} />
      )}
      <ChangeChip pct={asset.change24hPct} small />
      <View style={{ height: 34, marginTop: 2 }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {w && series.length > 1 ? (
          <Sparkline
            values={series}
            width={w}
            height={34}
            color={trendUp ? UP : DOWN}
            fit
            id={`mk-${asset.key}`}
            strokeWidth={1.8}
          />
        ) : (
          <Text style={st.noChart}>{series.length ? '' : 'Live onchain price'}</Text>
        )}
      </View>
    </PressableScale>
  )
}

export function MarketCardSkeleton({ width }: { width: number }) {
  return (
    <View style={[st.card, { width, gap: 10 }]}>
      <Skeleton height={28} width={28} radius={14} />
      <Skeleton height={20} width={70} />
      <Skeleton height={34} />
    </View>
  )
}

const st = StyleSheet.create({
  card: {
    padding: space.md,
    gap: 6,
    borderRadius: radius.tile,
    backgroundColor: 'rgba(255,255,255,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
    boxShadow: shadows.card,
    overflow: 'hidden',
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sym: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  price: { fontFamily: fonts.displaySemi, fontSize: 17, letterSpacing: -0.3 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 2,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
  },
  chipText: { fontFamily: fonts.semibold, fontSize: 12 },
  noChart: { fontFamily: fonts.medium, fontSize: 11, color: colors.textMuted, marginTop: 12 },
})
