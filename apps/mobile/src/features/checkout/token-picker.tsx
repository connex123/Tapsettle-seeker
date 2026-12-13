import Ionicons from '@expo/vector-icons/Ionicons'
import { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'

import type { PayableToken, PayableTokens } from '@/lib/api'
import { formatUsd } from '@/lib/format'
import { Pill, Row, SectionLabel, T, TokenAvatar } from '@/ui/kit'
import { PressableScale, Enter } from '@/ui/motion'
import { colors, fonts, radius, space } from '@/ui/theme'
import { NO_SWAP_ON_DEVNET } from '@/data/devnet-holdings'

const BLOCK_COPY: Record<NonNullable<PayableToken['blockReason']>, string> = {
  impostor: 'Fake copy of a known token',
  honeypot: 'Can’t be sold (honeypot)',
  illiquid: 'Too little liquidity',
  low_trust: 'Low trust score',
  unverified: 'No safety data',
}

function Check({ on }: { on: boolean }) {
  return (
    <View style={s.checkWrap}>
      {on ? (
        <Enter variant="zoom" style={s.checkOn}>
          <Ionicons name="checkmark" size={15} color="#fff" />
        </Enter>
      ) : (
        <View style={s.checkOff} />
      )}
    </View>
  )
}

function TokenRow({
  t,
  selected,
  onPress,
  i,
  receives,
}: {
  t: PayableToken
  selected: boolean
  onPress: () => void
  i: number
  /** What the merchant receives (USDC / SKR): shown as the swap target. */
  receives: string
}) {
  const disabled = !t.coversTarget
  const p = useSharedValue(selected ? 1 : 0)
  useEffect(() => {
    p.value = withTiming(selected ? 1 : 0, { duration: 200 })
  }, [selected, p])
  const ring = useAnimatedStyle(() => ({
    borderColor: interpolateColor(p.value, [0, 1], [colors.glassEdge, colors.brand]),
    backgroundColor: interpolateColor(p.value, [0, 1], [colors.surface, colors.surface]),
  }))
  return (
    <Enter variant="up" delay={60 + i * 45}>
      <PressableScale
        onPress={onPress}
        disabled={disabled}
        sound="select"
        scaleTo={0.98}
        accessibilityRole="radio"
        accessibilityState={{ selected, disabled }}
      >
        <Animated.View style={[s.row, ring, selected && { borderColor: colors.ink }, disabled && { opacity: 0.5 }]}>
          <TokenAvatar symbol={t.symbol} imageUrl={t.imageUrl} size={42} />
          <View style={{ flex: 1, gap: 3 }}>
            <Row gap={6}>
              <T variant="label">{t.symbol}</T>
              {t.pnlPct !== null && t.pnlPct > 0 ? (
                <Pill tone="profit" icon="trending-up">{`+${t.pnlPct.toFixed(1)}%`}</Pill>
              ) : null}
              {t.isSettlementAsset ? <Pill tone="blue">No swap</Pill> : null}
            </Row>
            <T variant="small" numberOfLines={1}>
              {disabled
                ? t.headline === NO_SWAP_ON_DEVNET
                  ? t.headline
                  : 'Not enough for this bill'
                : t.isSettlementAsset
                  ? t.headline
                  : `Auto-swaps to ${receives} · ${t.headline}`}
            </T>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 6 }}>
            <T variant="number" style={{ fontSize: 15 }}>
              {formatUsd(t.valueUsd)}
            </T>
          </View>
          <Check on={selected} />
        </Animated.View>
      </PressableScale>
    </Enter>
  )
}

/** The hero option: a token you're in profit on. */
function FeaturedCard({
  t,
  selected,
  onPress,
  receives,
}: {
  t: PayableToken
  selected: boolean
  onPress: () => void
  receives: string
}) {
  return (
    <Enter variant="up">
      <PressableScale
        onPress={onPress}
        sound="select"
        scaleTo={0.98}
        accessibilityRole="radio"
        accessibilityState={{ selected }}
      >
        <View style={[s.featured, selected && { borderColor: colors.profit }]}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row gap={8}>
              <Ionicons name="sparkles" size={14} color={colors.profitText} />
              <Text style={s.featuredKicker}>Pay from profits</Text>
            </Row>
            <Check on={selected} />
          </Row>
          <Row>
            <TokenAvatar symbol={t.symbol} imageUrl={t.imageUrl} size={48} />
            <View style={{ flex: 1 }}>
              <Text style={s.featuredSymbol}>{t.symbol}</Text>
              <T variant="small" style={{ color: colors.profitText }}>
                {`Spend gains · swapped to ${receives} automatically`}
              </T>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={s.featuredPct}>{`+${t.pnlPct?.toFixed(1)}%`}</Text>
              <T variant="small" style={{ color: colors.profitText }}>
                {formatUsd(t.valueUsd)}
              </T>
            </View>
          </Row>
        </View>
      </PressableScale>
    </Enter>
  )
}

export function TokenPicker({
  data,
  selected,
  onSelect,
  receives,
  swaps,
}: {
  data: PayableTokens
  selected: string | null
  onSelect: (mint: string) => void
  /** What the merchant receives (USDC / SKR). */
  receives: string
  /** Swaps run on this network (mainnet): explain that any listed token pays. */
  swaps: boolean
}) {
  const [showBlocked, setShowBlocked] = useState(false)
  const featured = data.featured && data.featured.coversTarget ? data.featured : null
  const rest = [...data.buckets.profit, ...data.buckets.ready].filter((t) => t.mint !== featured?.mint)
  return (
    <View style={{ gap: space.sm }}>
      <SectionLabel>Pay with</SectionLabel>
      {swaps ? (
        <Row gap={8} style={{ alignItems: 'flex-start', paddingHorizontal: 4 }}>
          <Ionicons name="swap-horizontal" size={15} color={colors.textMuted} style={{ marginTop: 2 }} />
          <T variant="small" style={{ flex: 1 }}>
            {`Pick SOL or any token below. TapSettle swaps it in the same payment, so the merchant gets exactly the ${receives} they asked for.`}
          </T>
        </Row>
      ) : null}
      {featured ? (
        <FeaturedCard
          t={featured}
          selected={selected === featured.mint}
          onPress={() => onSelect(featured.mint)}
          receives={receives}
        />
      ) : null}
      {rest.map((t, i) => (
        <TokenRow
          key={t.mint}
          i={i}
          t={t}
          selected={selected === t.mint}
          onPress={() => onSelect(t.mint)}
          receives={receives}
        />
      ))}
      {data.buckets.blocked.length ? (
        <PressableScale
          onPress={() => setShowBlocked((v) => !v)}
          style={{ paddingVertical: space.sm, paddingHorizontal: 4 }}
        >
          <Row gap={6}>
            <Ionicons name="shield-checkmark" size={14} color={colors.profit} />
            <T variant="small" style={{ flex: 1 }}>
              {`${data.buckets.blocked.length} token${data.buckets.blocked.length > 1 ? 's' : ''} hidden for your safety`}
            </T>
            <Ionicons name={showBlocked ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
          </Row>
        </PressableScale>
      ) : null}
      {showBlocked
        ? data.buckets.blocked.map((t) => (
            <Enter key={t.mint} variant="fade">
              <Row style={{ paddingHorizontal: space.sm }}>
                <Pill tone="red" icon="warning-outline">
                  {t.symbol}
                </Pill>
                <T variant="small" style={{ flex: 1 }}>
                  {t.blockReason ? BLOCK_COPY[t.blockReason] : t.headline}
                </T>
              </Row>
            </Enter>
          ))
        : null}
    </View>
  )
}

const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: 20,
    borderWidth: 1.5,
  },
  checkWrap: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  checkOn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ink,
  },
  checkOff: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: 'rgba(15,23,42,0.18)' },
  featured: {
    borderRadius: radius.card,
    overflow: 'hidden',
    padding: space.lg,
    gap: space.md,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.hairline,
  },
  featuredKicker: { fontFamily: fonts.medium, fontSize: 13, color: colors.profitText },
  featuredSymbol: { fontFamily: fonts.display, fontSize: 22, color: colors.text, letterSpacing: -0.4 },
  featuredPct: { fontFamily: fonts.display, fontSize: 22, color: colors.profitText, letterSpacing: -0.4 },
})
