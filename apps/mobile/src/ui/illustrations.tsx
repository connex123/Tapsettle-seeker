import Ionicons from '@expo/vector-icons/Ionicons'
import { LinearGradient } from 'expo-linear-gradient'
import { useEffect, useMemo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg'

import { Float } from './motion'
import { colors, fonts, gradients, shadows } from './theme'

const APath = Animated.createAnimatedComponent(Path)
const ACircle = Animated.createAnimatedComponent(Circle)

function useLoop(duration: number, delay = 0, reverse = false) {
  const t = useSharedValue(0)
  useEffect(() => {
    t.value = withDelay(delay, withRepeat(withTiming(1, { duration, easing: Easing.inOut(Easing.quad) }), -1, reverse))
    return () => cancelAnimation(t)
  }, [t, duration, delay, reverse])
  return t
}

function GlassTile({ children, style }: { children: React.ReactNode; style?: object }) {
  return (
    <View style={[{ borderRadius: 22, boxShadow: shadows.raised }, style]}>
      <View
        style={{
          borderRadius: 22,
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: colors.glassEdge,
          backgroundColor: 'rgba(255,255,255,0.7)',
        }}
      >
        <LinearGradient
          colors={gradients.glass}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        {children}
      </View>
    </View>
  )
}

function Coin({
  size = 34,
  colors: c = ['#5B4DFF', '#22C3EE'],
  label,
}: {
  size?: number
  colors?: [string, string]
  label?: string
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: `0px 6px 14px ${c[0]}55`,
        borderWidth: 1.5,
        borderColor: 'rgba(255,255,255,0.9)',
      }}
    >
      <LinearGradient colors={c} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {label ? <Text style={{ fontFamily: fonts.display, color: '#fff', fontSize: size * 0.42 }}>{label}</Text> : null}
    </View>
  )
}

// ───────────────────────────────────────── Onboarding 1: pay from profits

export function ProfitIllustration() {
  const draw = useLoop(2600, 300)
  const LEN = 260
  const line = useAnimatedProps(() => ({ strokeDashoffset: LEN * (1 - Math.min(1, draw.value * 1.4)) }))
  const badge = useAnimatedStyle(() => ({
    opacity: interpolate(draw.value, [0.55, 0.7], [0, 1], 'clamp'),
    transform: [{ scale: interpolate(draw.value, [0.55, 0.7, 0.78], [0.6, 1.08, 1], 'clamp') }],
  }))
  return (
    <View style={il.stage}>
      <Float amplitude={7} style={{ position: 'absolute', top: 18, left: 6 }} delay={300}>
        <Coin size={44} colors={['#8B5CF6', '#C26BFF']} label="J" />
      </Float>
      <Float amplitude={5} duration={2800} style={{ position: 'absolute', bottom: 26, right: 4 }}>
        <Coin size={36} colors={['#10B981', '#22C3EE']} label="$" />
      </Float>
      <Float amplitude={5}>
        <GlassTile style={{ width: 250 }}>
          <View style={{ padding: 18, gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Coin size={38} colors={['#5B4DFF', '#8B5CF6']} label="J" />
              <View style={{ flex: 1 }}>
                <Text style={il.strong}>JUP</Text>
                <Text style={il.dim}>You’re up on this one</Text>
              </View>
              <Animated.View style={[il.badge, badge]}>
                <Ionicons name="trending-up" size={13} color="#fff" />
                <Text style={il.badgeText}>+18.4%</Text>
              </Animated.View>
            </View>
            <Svg width={214} height={76} viewBox="0 0 214 76">
              <Defs>
                <SvgGradient id="pl" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#5B4DFF" />
                  <Stop offset="1" stopColor="#10B981" />
                </SvgGradient>
              </Defs>
              <APath
                d="M4 64 C 30 60, 40 48, 62 52 S 98 30, 118 38 S 150 14, 172 20 S 200 8, 210 6"
                stroke="url(#pl)"
                strokeWidth={4}
                strokeLinecap="round"
                fill="none"
                strokeDasharray={LEN}
                animatedProps={line}
              />
            </Svg>
            <View style={il.payRow}>
              <Text style={il.payText}>Pay from profits</Text>
              <Ionicons name="arrow-forward" size={16} color="#fff" />
            </View>
          </View>
        </GlassTile>
      </Float>
    </View>
  )
}

// ───────────────────────────────────────── Onboarding 2: shortfall cover

function FlyingCoin({ from, delay }: { from: { x: number; y: number }; delay: number }) {
  const t = useSharedValue(0)
  useEffect(() => {
    t.value = withDelay(
      delay,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 1100, easing: Easing.in(Easing.quad) }),
          withTiming(0, { duration: 0 }),
          withTiming(0, { duration: 900 }),
        ),
        -1,
        false,
      ),
    )
    return () => cancelAnimation(t)
  }, [t, delay])
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(t.value, [0, 0.1, 0.85, 1], [0, 1, 1, 0]),
    transform: [
      { translateX: interpolate(t.value, [0, 1], [from.x, 0]) },
      { translateY: interpolate(t.value, [0, 1], [from.y, 0]) - Math.sin(t.value * Math.PI) * 30 },
      { scale: interpolate(t.value, [0, 1], [1, 0.5]) },
    ],
  }))
  return (
    <Animated.View style={[{ position: 'absolute' }, style]}>
      <Coin size={20} colors={['#14B8A6', '#22C3EE']} />
    </Animated.View>
  )
}

export function CoverIllustration() {
  const fill = useLoop(3000, 200)
  const R = 62
  const C = 2 * Math.PI * R
  const ring = useAnimatedProps(() => ({ strokeDashoffset: C * (1 - fill.value) }))
  const tiles = [
    { x: -118, y: -70 },
    { x: 118, y: -54 },
    { x: -104, y: 78 },
    { x: 110, y: 82 },
  ]
  return (
    <View style={il.stage}>
      {tiles.map((p, i) => (
        <Float
          key={i}
          amplitude={4}
          delay={i * 200}
          style={{ position: 'absolute', transform: [{ translateX: p.x }, { translateY: p.y }] }}
        >
          <GlassTile style={{ width: 54, height: 54 }}>
            <View style={{ width: 54, height: 54, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={i % 2 ? 'cube-outline' : 'layers-outline'} size={22} color={colors.teal} />
            </View>
          </GlassTile>
        </Float>
      ))}
      {tiles.map((p, i) => (
        <FlyingCoin key={`c${i}`} from={p} delay={i * 380} />
      ))}
      <GlassTile style={{ width: 160, height: 160, borderRadius: 80 }}>
        <View style={{ width: 160, height: 160, alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={150} height={150} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
            <Defs>
              <SvgGradient id="cv" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#0EA5A4" />
                <Stop offset="1" stopColor="#22C3EE" />
              </SvgGradient>
            </Defs>
            <Circle cx={75} cy={75} r={R} stroke="rgba(15,23,42,0.07)" strokeWidth={10} fill="none" />
            <ACircle
              cx={75}
              cy={75}
              r={R}
              stroke="url(#cv)"
              strokeWidth={10}
              fill="none"
              strokeLinecap="round"
              strokeDasharray={`${C} ${C}`}
              animatedProps={ring}
            />
          </Svg>
          <Text style={[il.strong, { fontSize: 22, fontFamily: fonts.display }]}>+0.0055</Text>
          <Text style={il.dim}>SOL recovered</Text>
        </View>
      </GlassTile>
    </View>
  )
}

// ───────────────────────────────────────── Onboarding 3: your currency

const SYMBOLS = ['₦', '€', '$', '£', '₱', 'R$']

export function CurrencyIllustration() {
  const spin = useSharedValue(0)
  useEffect(() => {
    spin.value = withRepeat(withTiming(1, { duration: 22000, easing: Easing.linear }), -1, false)
    return () => cancelAnimation(spin)
  }, [spin])
  const orbit = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value * 360}deg` }] }))
  const counter = useAnimatedStyle(() => ({ transform: [{ rotate: `${-spin.value * 360}deg` }] }))
  const cells = useMemo(() => {
    // A deterministic QR-like pattern (decorative).
    const out: boolean[] = []
    for (let i = 0; i < 81; i++) out.push(((i * 37) % 11) % 3 === 0 || i % 7 === 0)
    return out
  }, [])
  return (
    <View style={il.stage}>
      <Animated.View style={[{ position: 'absolute', width: 250, height: 250 }, orbit]}>
        {SYMBOLS.map((sym, i) => {
          const a = (i / SYMBOLS.length) * Math.PI * 2
          return (
            <Animated.View
              key={sym}
              style={[
                { position: 'absolute', left: 125 + Math.cos(a) * 112 - 22, top: 125 + Math.sin(a) * 112 - 22 },
                counter,
              ]}
            >
              <GlassTile style={{ width: 44, height: 44, borderRadius: 22 }}>
                <View style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontFamily: fonts.display, fontSize: 18, color: colors.brand }}>{sym}</Text>
                </View>
              </GlassTile>
            </Animated.View>
          )
        })}
      </Animated.View>
      <Float amplitude={5}>
        <GlassTile style={{ width: 132 }}>
          <View style={{ padding: 14, alignItems: 'center', gap: 8 }}>
            <View style={{ width: 90, height: 90, flexDirection: 'row', flexWrap: 'wrap' }}>
              {cells.map((on, i) => (
                <View key={i} style={{ width: 10, height: 10, padding: 1 }}>
                  <View style={{ flex: 1, borderRadius: 2, backgroundColor: on ? colors.ink : 'transparent' }} />
                </View>
              ))}
            </View>
            <Text style={[il.strong, { fontFamily: fonts.display }]}>₦15,000</Text>
          </View>
        </GlassTile>
      </Float>
    </View>
  )
}

// ───────────────────────────────────────── NFC: hold near tag

export function NfcWaves({ size = 160, color = colors.brand }: { size?: number; color?: string }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {[0, 1, 2].map((i) => (
        <Wave key={i} delay={i * 600} size={size} color={color} />
      ))}
      <View
        style={{
          width: size * 0.42,
          height: size * 0.42,
          borderRadius: size,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: shadows.glow,
        }}
      >
        <LinearGradient
          colors={gradients.brand}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <Ionicons name="phone-portrait-outline" size={size * 0.18} color="#fff" />
      </View>
    </View>
  )
}

function Wave({ delay, size, color }: { delay: number; size: number; color: string }) {
  const t = useSharedValue(0)
  useEffect(() => {
    t.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), -1, false),
    )
    return () => cancelAnimation(t)
  }, [t, delay])
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(t.value, [0, 0.15, 1], [0, 0.5, 0]),
    transform: [{ scale: interpolate(t.value, [0, 1], [0.45, 1]) }],
  }))
  return (
    <Animated.View
      style={[
        { position: 'absolute', width: size, height: size, borderRadius: size, borderWidth: 2, borderColor: color },
        style,
      ]}
    />
  )
}

// ───────────────────────────────────────── Empty receipts

export function EmptyReceipts() {
  return (
    <View style={{ height: 150, alignItems: 'center', justifyContent: 'center' }}>
      {[
        { r: '-10deg', x: -26, y: 8, o: 0.6 },
        { r: '8deg', x: 24, y: 4, o: 0.8 },
        { r: '0deg', x: 0, y: 0, o: 1 },
      ].map((c, i) => (
        <Float
          key={i}
          amplitude={4}
          delay={i * 250}
          style={{
            position: 'absolute',
            transform: [{ translateX: c.x }, { translateY: c.y }, { rotate: c.r }],
            opacity: c.o,
          }}
        >
          <GlassTile style={{ width: 96, height: 118 }}>
            <View style={{ padding: 12, gap: 8 }}>
              <View
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 9,
                  backgroundColor: i === 2 ? colors.brand : 'rgba(91,77,255,0.25)',
                }}
              />
              <View style={{ height: 6, width: 60, borderRadius: 3, backgroundColor: 'rgba(15,23,42,0.12)' }} />
              <View style={{ height: 6, width: 44, borderRadius: 3, backgroundColor: 'rgba(15,23,42,0.08)' }} />
              <View style={{ height: 6, width: 52, borderRadius: 3, backgroundColor: 'rgba(15,23,42,0.08)' }} />
            </View>
          </GlassTile>
        </Float>
      ))}
    </View>
  )
}

// ───────────────────────────────────────── Sparkline

/** Activity line that draws itself, with a soft gradient fill underneath. */
export function Sparkline({
  values,
  width,
  height = 56,
  color = '#fff',
  fit = false,
  id = 'spark',
  strokeWidth = 2.5,
}: {
  values: number[]
  width: number
  height?: number
  color?: string
  /** Scale to the series' own min..max (prices) instead of 0..max (counts). */
  fit?: boolean
  /** Unique gradient id when several sparklines share a screen. */
  id?: string
  strokeWidth?: number
}) {
  const draw = useSharedValue(0)
  const key = values.join(',')
  useEffect(() => {
    draw.set(0)
    draw.set(withDelay(250, withSpring(1, { damping: 20, stiffness: 60 })))
  }, [draw, key])
  const max = fit ? Math.max(...values) : Math.max(1, ...values)
  const min = fit ? Math.min(...values) : 0
  const span = max - min || 1
  const step = values.length > 1 ? width / (values.length - 1) : width
  const pts = values.map((v, i) => [i * step, height - 6 - ((v - min) / span) * (height - 14)] as const)
  const d = pts.reduce((acc, [x, y], i) => {
    if (i === 0) return `M${x} ${y}`
    const [px, py] = pts[i - 1]!
    const cx = (px + x) / 2
    return `${acc} C ${cx} ${py}, ${cx} ${y}, ${x} ${y}`
  }, '')
  const area = `${d} L ${width} ${height} L 0 ${height} Z`
  const LEN = width * 2
  const line = useAnimatedProps(() => ({ strokeDashoffset: LEN * (1 - draw.value) }))
  const last = pts[pts.length - 1]
  return (
    <Svg width={width} height={height}>
      <Defs>
        <SvgGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color} stopOpacity={0.28} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </SvgGradient>
      </Defs>
      <Path d={area} fill={`url(#${id})`} />
      <APath
        d={d}
        stroke={color}
        strokeWidth={strokeWidth}
        fill="none"
        strokeLinecap="round"
        strokeDasharray={LEN}
        animatedProps={line}
      />
      {last ? <Circle cx={last[0]} cy={last[1]} r={strokeWidth + 1.5} fill={color} /> : null}
    </Svg>
  )
}

const il = StyleSheet.create({
  stage: { height: 300, alignItems: 'center', justifyContent: 'center' },
  strong: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text },
  dim: { fontFamily: fonts.medium, fontSize: 12, color: colors.textMuted },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.profit,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 99,
    boxShadow: '0px 4px 12px rgba(16,185,129,0.4)',
  },
  badgeText: { fontFamily: fonts.semibold, fontSize: 12, color: '#fff' },
  payRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.ink,
    borderRadius: 14,
    paddingVertical: 11,
  },
  payText: { fontFamily: fonts.semibold, fontSize: 14, color: '#fff' },
})
