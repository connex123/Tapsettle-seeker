import Ionicons from '@expo/vector-icons/Ionicons'
import { LinearGradient } from 'expo-linear-gradient'
import { useEffect, useMemo, type ComponentProps, type ReactNode } from 'react'
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import Animated, {
  Easing,
  FadeInDown,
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
import { useCountUp } from './motion'
import { colors, fonts, space, TAB_BAR_SPACE, type AuroraName } from './theme'

const APath = Animated.createAnimatedComponent(Path)
const CONFETTI = ['#5B4DFF', '#8B5CF6', '#C26BFF', '#22C3EE', '#10B981', '#F59E0B', '#F472B6']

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
    t.value = withDelay(delay, withRepeat(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), 3, false))
  }, [t, delay])
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(t.value, [0, 0.1, 1], [0, 0.45, 0]),
    transform: [{ scale: interpolate(t.value, [0, 1], [0.9, 2.3]) }],
  }))
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { borderRadius: 999, borderWidth: 2, borderColor: color }, style]}
    />
  )
}

export type CelebrationTone = 'success' | 'teal' | 'brand'
const TONE: Record<
  CelebrationTone,
  { gradient: [string, string, string]; glow: string; ring: string; aurora: AuroraName }
> = {
  success: {
    gradient: ['#10B981', '#22C3A6', '#22C3EE'],
    glow: 'rgba(16,185,129,0.55)',
    ring: '#10B981',
    aurora: 'success',
  },
  teal: {
    gradient: ['#0EA5A4', '#14B8A6', '#22C3EE'],
    glow: 'rgba(14,165,164,0.55)',
    ring: '#0EA5A4',
    aurora: 'recover',
  },
  brand: {
    gradient: ['#5B4DFF', '#8B5CF6', '#C26BFF'],
    glow: 'rgba(91,77,255,0.55)',
    ring: '#8B5CF6',
    aurora: 'onboarding',
  },
}

/** The check badge: springs in, glows, then the tick draws itself. */
export function SuccessBadge({
  tone = 'success',
  size = 124,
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
    scale.value = withSpring(1, { damping: 9, stiffness: 180 })
    draw.value = withDelay(220, withTiming(1, { duration: 480, easing: Easing.out(Easing.cubic) }))
  }, [scale, draw])
  const disc = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }))
  const LEN = 70
  const tick = useAnimatedProps(() => ({ strokeDashoffset: LEN * (1 - draw.value) }))
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Ripple delay={250} color={tn.ring} />
      <Ripple delay={850} color={tn.ring} />
      <Animated.View
        style={[
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            overflow: 'hidden',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: `0px 18px 50px ${tn.glow}`,
          },
          disc,
        ]}
      >
        <LinearGradient
          colors={tn.gradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={['rgba(255,255,255,0.45)', 'rgba(255,255,255,0)']}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.5, y: 0.7 }}
          style={StyleSheet.absoluteFill}
        />
        {icon ? (
          <Ionicons name={icon} size={size * 0.46} color="#fff" />
        ) : (
          <Svg width={size * 0.5} height={size * 0.5} viewBox="0 0 64 64">
            <APath
              d="M16 33 L28 45 L49 21"
              stroke="#fff"
              strokeWidth={7}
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
  const { width } = useWindowDimensions()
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
          paddingBottom: tabbed ? TAB_BAR_SPACE : insets.bottom + space.lg,
        }}
      >
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg }}>
          <View style={{ alignItems: 'center', justifyContent: 'center' }}>
            <Confetti seed={Math.round(width)} />
            <SuccessBadge tone={tone} icon={icon} />
          </View>
          <Animated.View
            entering={FadeInDown.delay(240).springify().damping(16)}
            style={{ alignItems: 'center', gap: 6 }}
          >
            <Text style={st.title}>{title}</Text>
            {shown ? (
              <Text style={st.amount} numberOfLines={1} adjustsFontSizeToFit>
                {shown}
              </Text>
            ) : null}
            {subtitle ? <Text style={st.subtitle}>{subtitle}</Text> : null}
          </Animated.View>
          {children ? (
            <Animated.View
              entering={FadeInDown.delay(420).springify().damping(16)}
              style={{ alignItems: 'center', gap: space.sm, alignSelf: 'stretch' }}
            >
              {children}
            </Animated.View>
          ) : null}
        </View>
        {actions ? (
          <Animated.View entering={FadeInDown.delay(560).springify().damping(18)} style={{ gap: space.sm }}>
            {actions}
          </Animated.View>
        ) : null}
      </View>
    </View>
  )
}

const st = StyleSheet.create({
  title: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: colors.textSecondary,
  },
  amount: {
    fontFamily: fonts.display,
    fontSize: 50,
    lineHeight: 56,
    letterSpacing: -1.5,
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
