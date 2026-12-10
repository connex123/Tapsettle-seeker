import Ionicons from '@expo/vector-icons/Ionicons'
import { useEffect, useMemo, type ComponentProps, type ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, {
  Easing,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Path } from 'react-native-svg'

import { Aurora } from './aurora'
import { feel, haptic } from './feedback'
import { useCountUp, Enter } from './motion'
import { useTabBarTop } from './layout'
import { colors, fonts, space, type AuroraName } from './theme'

const APath = Animated.createAnimatedComponent(Path)
// Muted set, used only if a screen opts into confetti.
const CONFETTI = ['#111214', '#1F9D55', '#8B8E94', '#1A6FE8']

function Particle({ i, seed }: { i: number; seed: number }) {
  const t = useSharedValue(0)
  const p = useMemo(() => {
    const rnd = (n: number) => {
      const x = Math.sin(seed * 9301 + i * 49297 + n * 233) * 10000
      return x - Math.floor(x)
    }
    const angle = (i / 34) * Math.PI * 2 + rnd(1) * 0.5
    const speed = 150 + rnd(2) * 170
    return {
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 140,
      spin: (rnd(3) - 0.5) * 900,
      color: CONFETTI[i % CONFETTI.length]!,
      w: 6 + rnd(4) * 6,
      h: rnd(5) > 0.5 ? 6 + rnd(6) * 5 : 12 + rnd(6) * 6,
      round: rnd(7) > 0.6,
    }
  }, [i, seed])
  useEffect(() => {
    t.value = withDelay(260, withTiming(1, { duration: 1700, easing: Easing.out(Easing.quad) }))
  }, [t])
  const style = useAnimatedStyle(() => {
    const k = t.value
    return {
      opacity: interpolate(k, [0, 0.05, 0.75, 1], [0, 1, 1, 0]),
      transform: [
        { translateX: p.vx * k },
        { translateY: p.vy * k + 420 * k * k },
        { rotate: `${p.spin * k}deg` },
        { scale: interpolate(k, [0, 0.1, 1], [0.2, 1, 0.8]) },
      ],
    }
  })
  return (
    <Animated.View
      style={[
        { position: 'absolute', width: p.w, height: p.h, borderRadius: p.round ? p.w : 2, backgroundColor: p.color },
        style,
      ]}
    />
  )
}

/** A burst of confetti from a point. */
export function Confetti({ count = 34, seed = 1 }: { count?: number; seed?: number }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', alignItems: 'center', justifyContent: 'center' }}>
      {Array.from({ length: count }, (_, i) => (
        <Particle key={i} i={i} seed={seed} />
      ))}
    </View>
  )
}

function Ripple({ delay, color }: { delay: number; color: string }) {
  const t = useSharedValue(0)
  useEffect(() => {
    t.value = withDelay(delay, withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), 1, false))
  }, [t, delay])
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(t.value, [0, 0.1, 1], [0, 0.25, 0]),
    transform: [{ scale: interpolate(t.value, [0, 1], [0.95, 1.8]) }],
  }))
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { borderRadius: 999, borderWidth: 2, borderColor: color }, style]}
    />
  )
}

export type CelebrationTone = 'success' | 'teal' | 'brand'
const TONE: Record<CelebrationTone, { fill: string; ring: string; aurora: AuroraName }> = {
  success: { fill: colors.profit, ring: colors.profit, aurora: 'success' },
  teal: { fill: colors.ink, ring: colors.ink, aurora: 'recover' },
  brand: { fill: colors.ink, ring: colors.ink, aurora: 'onboarding' },
}

/** The check badge: springs in, glows, then the tick draws itself. */
export function SuccessBadge({
  tone = 'success',
  size = 88,
  icon,
}: {
  tone?: CelebrationTone
  size?: number
  icon?: ComponentProps<typeof Ionicons>['name']
}) {
  const tn = TONE[tone]
  const scale = useSharedValue(0)
  const draw = useSharedValue(0)
  useEffect(() => {
    scale.set(withSpring(1, { damping: 16, stiffness: 220 }))
    draw.set(withDelay(200, withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) })))
  }, [scale, draw])
  const disc = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }))
  const LEN = 70
  const tick = useAnimatedProps(() => ({ strokeDashoffset: LEN * (1 - draw.value) }))
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Ripple delay={250} color={tn.ring} />
      <Animated.View
        style={[
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: tn.fill,
          },
          disc,
        ]}
      >
        {icon ? (
          <Ionicons name={icon} size={size * 0.46} color="#fff" />
        ) : (
          <Svg width={size * 0.5} height={size * 0.5} viewBox="0 0 64 64">
            <APath
              d="M16 33 L28 45 L49 21"
              stroke="#fff"
              strokeWidth={6}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
              strokeDasharray={LEN}
              animatedProps={tick}
            />
          </Svg>
        )}
      </Animated.View>
    </View>
  )
}

/**
 * Full-screen success moment. Everything sits on the true vertical centre of the screen;
 * actions are pinned to the bottom.
 */
export function Celebration({
  title,
  amount,
  amountValue,
  formatAmount,
  subtitle,
  tone = 'success',
  sound = 'paid',
  children,
  actions,
  icon,
  tabbed,
}: {
  title: string
  /** Static amount text, or use amountValue + formatAmount to count up. */
  amount?: string
  amountValue?: number
  formatAmount?: (v: number) => string
  subtitle?: string
  tone?: CelebrationTone
  sound?: 'paid' | 'received' | 'none'
  children?: ReactNode
  actions?: ReactNode
  icon?: ComponentProps<typeof Ionicons>['name']
  /** Rendered inside a tab: keep clear of the floating tab bar. */
  tabbed?: boolean
}) {
  const insets = useSafeAreaInsets()
  const barTop = useTabBarTop()
  const counted = useCountUp(amountValue ?? 0, 900)
  useEffect(() => {
    if (sound === 'paid') feel.paid()
    else if (sound === 'received') feel.received()
    const t = setTimeout(() => haptic('light'), 380)
    return () => clearTimeout(t)
  }, [sound])
  const shown = amountValue !== undefined && formatAmount ? formatAmount(counted) : amount

  return (
    <View style={{ flex: 1 }}>
      <Aurora name={TONE[tone].aurora} />
      <View
        style={{
          flex: 1,
          paddingTop: insets.top + space.lg,
          paddingHorizontal: 24,
          paddingBottom: tabbed ? barTop + 16 : insets.bottom + space.lg,
        }}
      >
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg }}>
          <View style={{ alignItems: 'center', justifyContent: 'center' }}>
            <SuccessBadge tone={tone} icon={icon} />
          </View>
          <Enter variant="up" delay={240} style={{ alignItems: 'center', gap: 6 }}>
            <Text style={st.title}>{title}</Text>
            {shown ? (
              <Text style={st.amount} numberOfLines={1} adjustsFontSizeToFit>
                {shown}
              </Text>
            ) : null}
            {subtitle ? <Text style={st.subtitle}>{subtitle}</Text> : null}
          </Enter>
          {children ? (
            <Enter variant="up" delay={420} style={{ alignItems: 'center', gap: space.sm, alignSelf: 'stretch' }}>
              {children}
            </Enter>
          ) : null}
        </View>
        {actions ? (
          <Enter variant="up" delay={560} style={{ gap: space.sm }}>
            {actions}
          </Enter>
        ) : null}
      </View>
    </View>
  )
}

const st = StyleSheet.create({
  title: {
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.textSecondary,
  },
  amount: {
    fontFamily: fonts.display,
    fontSize: 44,
    lineHeight: 50,
    letterSpacing: -1.6,
    color: colors.text,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 21,
    color: colors.textSecondary,
    textAlign: 'center',
    maxWidth: 300,
  },
})
