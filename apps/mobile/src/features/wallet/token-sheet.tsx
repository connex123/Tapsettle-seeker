import Ionicons from '@expo/vector-icons/Ionicons'
import { useEffect, type ComponentProps } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import Animated, { useAnimatedProps, useSharedValue, withDelay, withSpring } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg'

import { useMoney } from '@/data/hooks'
import { useTokenSafety } from '@/data/market'
import type { PayableToken } from '@/lib/api'
import { formatCompactUsd, formatPct, formatPrice, formatToken } from '@/lib/format'
import { feel } from '@/ui/feedback'
import { Attribution, IconButton, Pill, Row, T, TokenAvatar } from '@/ui/kit'
import { Skeleton, Enter } from '@/ui/motion'
import { colors, fonts, radius, space } from '@/ui/theme'

import { LivePrice } from './market-card'
import { SHIELD_REASON, trustBand } from './portfolio'

const APath = Animated.createAnimatedComponent(Path)
const BAND = {
  high: { color: colors.profit, label: 'High trust' },
  mid: { color: colors.amber, label: 'Medium trust' },
  low: { color: colors.red, label: 'Low trust' },
  unknown: { color: colors.textMuted, label: 'Not scored' },
} as const

/** Semicircle gauge that sweeps to the GeckoTerminal trust score. */
function TrustGauge({ score }: { score: number | null }) {
  const W = 168
  const R = 70
  const len = Math.PI * R
  const p = useSharedValue(0)
  useEffect(() => {
    p.set(withDelay(200, withSpring((score ?? 0) / 100, { damping: 18, stiffness: 70 })))
  }, [score, p])
  const arc = `M ${W / 2 - R} ${R + 10} A ${R} ${R} 0 0 1 ${W / 2 + R} ${R + 10}`
  const props = useAnimatedProps(() => ({ strokeDashoffset: len * (1 - p.value) }))
  const band = BAND[trustBand(score)]
  return (
    <View style={{ alignItems: 'center' }}>
      <Svg width={W} height={R + 18}>
        <Defs>
          <LinearGradient id="gauge" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={colors.red} />
            <Stop offset="0.5" stopColor={colors.amber} />
            <Stop offset="1" stopColor={colors.profit} />
          </LinearGradient>
        </Defs>
        <Path d={arc} stroke="rgba(15,23,42,0.08)" strokeWidth={12} strokeLinecap="round" fill="none" />
        <APath
          d={arc}
          stroke="url(#gauge)"
          strokeWidth={12}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={len}
          animatedProps={props}
        />
      </Svg>
      <View style={{ position: 'absolute', bottom: 0, alignItems: 'center' }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 34, color: colors.text, letterSpacing: -1 }}>
          {score === null ? '—' : Math.round(score)}
        </Text>
        <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: band.color }}>{band.label}</Text>
      </View>
    </View>
  )
}

function Check({
  ok,
  label,
  detail,
  icon,
}: {
  ok: boolean | null
  label: string
  detail?: string
  icon?: ComponentProps<typeof Ionicons>['name']
}) {
  const c = ok === null ? colors.textMuted : ok ? colors.profitText : colors.redText
  const bg = ok === null ? colors.fill : ok ? colors.profitSoft : colors.redSoft
  return (
    <Row style={{ paddingVertical: 10 }}>
      <View style={[st.checkIcon, { backgroundColor: bg }]}>
        <Ionicons name={icon ?? (ok === null ? 'help' : ok ? 'checkmark' : 'close')} size={14} color={c} />
      </View>
      <T variant="label" style={{ flex: 1 }}>
        {label}
      </T>
      {detail ? <T variant="small">{detail}</T> : null}
    </Row>
  )
}

export function TokenSheet({ token, onClose }: { token: PayableToken | null; onClose: () => void }) {
  const insets = useSafeAreaInsets()
  const safety = useTokenSafety(token && !token.isCore ? token.mint : null)
  const money = useMoney()
  useEffect(() => {
    if (token) feel.sheet()
  }, [token])
  if (!token) return null
  const s = safety.data
  const shielded = token.bucket === 'blocked'
  const score = s?.gtScore ?? token.gtScore

  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Enter variant="fade" style={st.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
      </Enter>
      <Enter variant="slide" style={[st.sheet, { paddingBottom: insets.bottom + space.lg }]}>
        <View style={st.grabber} />
        <ScrollView
          contentContainerStyle={{ gap: space.lg, paddingBottom: space.sm }}
          showsVerticalScrollIndicator={false}
        >
          <Row style={{ alignItems: 'center' }}>
            <TokenAvatar symbol={token.symbol} imageUrl={token.imageUrl ?? s?.imageUrl} size={48} />
            <View style={{ flex: 1, gap: 2 }}>
              <T variant="h2">{token.symbol}</T>
              <T variant="small" numberOfLines={1}>
                {token.name}
              </T>
            </View>
            <IconButton icon="close" onPress={onClose} label="Close" />
          </Row>

          <Enter variant="up" delay={80} style={st.panel}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
              <View style={{ gap: 2 }}>
                <T variant="overline">Your balance</T>
                <Text style={st.big}>{money(token.valueUsd)}</Text>
                <T variant="small">{formatToken(token.balance, token.symbol)}</T>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                <T variant="overline">Price</T>
                <LivePrice
                  usd={s?.priceUsd ?? token.priceUsd}
                  style={{ fontFamily: fonts.displaySemi, fontSize: 17 }}
                />
              </View>
            </Row>
            {token.pnlUsd !== null ? (
              <Row style={{ justifyContent: 'space-between' }}>
                <T variant="label">Profit if you sold now</T>
                <Pill
                  tone={token.pnlUsd >= 0 ? 'profit' : 'red'}
                  icon={token.pnlUsd >= 0 ? 'trending-up' : 'trending-down'}
                >
                  {`${token.pnlUsd >= 0 ? '+' : '−'}${money(Math.abs(token.pnlUsd))}${token.pnlPct !== null ? ` · ${formatPct(token.pnlPct, 1)}` : ''}`}
                </Pill>
              </Row>
            ) : null}
            {token.bucket === 'profit' ? (
              <Row gap={6}>
                <Ionicons name="sparkles" size={14} color={colors.profitText} />
                <T variant="small" style={{ flex: 1, color: colors.profitText }}>
                  TapSettle spends this token first, so you pay from gains, not your stack.
                </T>
              </Row>
            ) : null}
          </Enter>

          <Enter variant="up" delay={160} style={st.panel}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T variant="h3">Safety check</T>
              {shielded ? (
                <Pill tone="red" icon="shield">
                  Shielded
                </Pill>
              ) : (
                <Pill tone="profit" icon="shield-checkmark">
                  Payable
                </Pill>
              )}
            </Row>
            {token.isCore ? (
              <T variant="small">A core Solana asset. Always payable.</T>
            ) : (
              <>
                <TrustGauge score={score} />
                <T variant="small" center>
                  Trust score from CoinGecko’s GeckoTerminal
                </T>
                {safety.isLoading ? (
                  <View style={{ gap: 10 }}>
                    <Skeleton height={20} />
                    <Skeleton height={20} />
                    <Skeleton height={20} />
                  </View>
                ) : (
                  <View>
                    {shielded && token.blockReason ? (
                      <Check ok={false} label={SHIELD_REASON[token.blockReason]} icon="alert" />
                    ) : null}
                    <Check ok={s ? s.gtVerified : null} label="Verified on GeckoTerminal" />
                    <Check ok={s ? !s.isHoneypot : null} label="You can sell it (not a honeypot)" />
                    <Check
                      ok={s ? (s.hasMintAuthority === null ? null : !s.hasMintAuthority) : null}
                      label="No one can print more of it"
                    />
                    <Check
                      ok={s ? (s.hasFreezeAuthority === null ? null : !s.hasFreezeAuthority) : null}
                      label="Can’t be frozen"
                    />
                    <Check
                      ok={token.liquidity !== 'thin'}
                      label="Liquidity"
                      detail={s?.totalReserveUsd ? formatCompactUsd(s.totalReserveUsd) : token.liquidity}
                      icon="water"
                    />
                    {s?.holdersCount ? (
                      <Check ok label="Holders" detail={s.holdersCount.toLocaleString('en')} icon="people" />
                    ) : null}
                  </View>
                )}
              </>
            )}
          </Enter>

          {s?.topPools.length ? (
            <Enter variant="up" delay={240} style={st.panel}>
              <T variant="h3">Top pools</T>
              {s.topPools.map((p, i) => (
                <Row key={`${p.name}-${i}`} style={{ justifyContent: 'space-between' }}>
                  <T variant="body" numberOfLines={1} style={{ flex: 1 }}>
                    {p.name || 'Pool'}
                  </T>
                  <T variant="label">{p.reserveUsd ? formatCompactUsd(p.reserveUsd) : '—'}</T>
                </Row>
              ))}
            </Enter>
          ) : null}

          {safety.isError && !token.isCore ? (
            <T variant="small" center>
              Live safety details are unavailable right now. Showing the scan from your last wallet refresh.
            </T>
          ) : null}
          <View style={{ alignItems: 'center' }}>
            <Attribution />
          </View>
          <T variant="small" center>{`Price ${formatPrice(s?.priceUsd ?? token.priceUsd)} · refreshed live`}</T>
        </ScrollView>
      </Enter>
    </Modal>
  )
}

const st = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17,18,20,0.36)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '88%',
    backgroundColor: colors.canvas,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingHorizontal: 20,
    paddingTop: 10,
    boxShadow: '0px -4px 24px rgba(17,18,20,0.10)',
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(15,23,42,0.15)',
    marginBottom: space.md,
  },
  panel: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.card,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  big: { fontFamily: fonts.display, fontSize: 28, color: colors.text, letterSpacing: -0.8 },
  checkIcon: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
})
