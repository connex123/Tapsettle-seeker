import Ionicons from '@expo/vector-icons/Ionicons'
import { LinearGradient } from 'expo-linear-gradient'
import { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  interpolateColor,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  ZoomIn,
  ZoomOut,
} from 'react-native-reanimated'

import type { PayableToken, PayableTokens } from '@/lib/api'
import { formatUsd } from '@/lib/format'
import { Pill, Row, SectionLabel, T, TokenAvatar } from '@/ui/kit'
import { PressableScale } from '@/ui/motion'
import { colors, fonts, gradients, shadows, space } from '@/ui/theme'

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
        <Animated.View entering={ZoomIn.springify().damping(11)} exiting={ZoomOut.duration(120)} style={s.checkOn}>
          <LinearGradient
            colors={gradients.brand}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <Ionicons name="checkmark" size={15} color="#fff" />
        </Animated.View>
      ) : (
        <View style={s.checkOff} />
      )}
    </View>
  )
}

function TokenRow({ t, selected, onPress, i }: { t: PayableToken; selected: boolean; onPress: () => void; i: number }) {
  const disabled = !t.coversTarget
  const p = useSharedValue(selected ? 1 : 0)
  useEffect(() => {
    p.value = withTiming(selected ? 1 : 0, { duration: 200 })
  }, [selected, p])
  const ring = useAnimatedStyle(() => ({
    borderColor: interpolateColor(p.value, [0, 1], [colors.glassEdge, colors.brand]),
    backgroundColor: interpolateColor(p.value, [0, 1], ['rgba(255,255,255,0.62)', 'rgba(255,255,255,0.92)']),
  }))
  return (
    <Animated.View
      entering={FadeInDown.delay(60 + i * 45)
        .springify()
        .damping(16)}
      layout={LinearTransition}
    >
      <PressableScale
        onPress={onPress}
        disabled={disabled}
        sound="select"
        scaleTo={0.98}
        accessibilityRole="radio"
        accessibilityState={{ selected, disabled }}
      >
        <Animated.View
          style={[
            s.row,
            ring,
            selected && { boxShadow: '0px 8px 24px rgba(91,77,255,0.18)' },
            disabled && { opacity: 0.5 },
          ]}
        >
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
              {disabled ? 'Not enough for this bill' : t.headline}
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
    </Animated.View>
  )
}

/** The hero option: a token you're in profit on. */
function FeaturedCard({ t, selected, onPress }: { t: PayableToken; selected: boolean; onPress: () => void }) {
  return (
    <Animated.View entering={FadeInDown.springify().damping(15)}>
      <PressableScale
        onPress={onPress}
        sound="select"
        scaleTo={0.98}
        accessibilityRole="radio"
        accessibilityState={{ selected }}
      >
        <View style={[s.featured, selected && { boxShadow: shadows.glowSuccess }]}>
          <LinearGradient
            colors={['#ECFDF5', '#D1FAE5', '#CCFBF1']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={s.featuredGlow} />
          <Row style={{ justifyContent: 'space-between' }}>
            <Row gap={8}>
              <Ionicons name="sparkles" size={14} color={colors.profitText} />
              <Text style={s.featuredKicker}>PAY FROM PROFITS</Text>
            </Row>
            <Check on={selected} />
          </Row>
          <Row>
            <TokenAvatar symbol={t.symbol} imageUrl={t.imageUrl} size={48} />
            <View style={{ flex: 1 }}>
              <Text style={s.featuredSymbol}>{t.symbol}</Text>
              <T variant="small" style={{ color: colors.profitText }}>
                Spend gains, keep your stack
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
    </Animated.View>
  )
}

export function TokenPicker({
  data,
  selected,
  onSelect,
}: {
  data: PayableTokens
  selected: string | null
  onSelect: (mint: string) => void
}) {
  const [showBlocked, setShowBlocked] = useState(false)
  const featured = data.featured && data.featured.coversTarget ? data.featured : null
  const rest = [...data.buckets.profit, ...data.buckets.ready].filter((t) => t.mint !== featured?.mint)
  return (
    <View style={{ gap: space.sm }}>
      <SectionLabel>Pay with</SectionLabel>
      {featured ? (
        <FeaturedCard t={featured} selected={selected === featured.mint} onPress={() => onSelect(featured.mint)} />
      ) : null}
      {rest.map((t, i) => (
        <TokenRow key={t.mint} i={i} t={t} selected={selected === t.mint} onPress={() => onSelect(t.mint)} />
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
            <Animated.View key={t.mint} entering={FadeIn} exiting={FadeOut}>
              <Row style={{ paddingHorizontal: space.sm }}>
                <Pill tone="red" icon="warning-outline">
                  {t.symbol}
                </Pill>
                <T variant="small" style={{ flex: 1 }}>
                  {t.blockReason ? BLOCK_COPY[t.blockReason] : t.headline}
                </T>
              </Row>
            </Animated.View>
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
  },
  checkOff: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: 'rgba(15,23,42,0.18)' },
  featured: {
    borderRadius: 24,
    overflow: 'hidden',
    padding: space.lg,
    gap: space.md,
    borderWidth: 1.5,
    borderColor: 'rgba(16,185,129,0.35)',
  },
  featuredGlow: {
    position: 'absolute',
    right: -50,
    top: -50,
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: 'rgba(16,185,129,0.18)',
  },
  featuredKicker: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 1.4, color: colors.profitText },
  featuredSymbol: { fontFamily: fonts.display, fontSize: 22, color: colors.text, letterSpacing: -0.4 },
  featuredPct: { fontFamily: fonts.display, fontSize: 22, color: colors.profitText, letterSpacing: -0.4 },
})
