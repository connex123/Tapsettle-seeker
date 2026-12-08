import Ionicons from '@expo/vector-icons/Ionicons'
import { Image } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'
import { router } from 'expo-router'
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react'
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeInDown,
  FadeOutUp,
  interpolate,
  interpolateColor,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'

import { Aurora } from './aurora'
import { feel } from './feedback'
import { PressableScale, PulseDot } from './motion'
import {
  colors,
  fonts,
  gradients,
  motion,
  radius,
  shadows,
  space,
  TAB_BAR_SPACE,
  toneColors,
  type AuroraName,
  type Tone,
} from './theme'

export const ATTRIBUTION = 'Market & safety data powered by CoinGecko'
type IconName = ComponentProps<typeof Ionicons>['name']

// ────────────────────────────────────────────────────────── Screen

export function Screen({
  children,
  scroll = true,
  footer,
  padded = true,
  aurora = 'pay',
  tabbed = false,
  header,
  center = false,
}: {
  children: ReactNode
  scroll?: boolean
  footer?: ReactNode
  padded?: boolean
  aurora?: AuroraName
  /** Screen lives under the floating tab bar. */
  tabbed?: boolean
  /** Pinned above the scrolling content. */
  header?: ReactNode
  /** Vertically centre the content (celebrations, empty states). */
  center?: boolean
}) {
  const insets = useSafeAreaInsets()
  const bottom = tabbed ? TAB_BAR_SPACE + (footer ? 34 : 12) : (footer ? 52 : 24) + insets.bottom
  const body = (
    <View
      style={[
        padded && { paddingHorizontal: 20, paddingTop: space.sm },
        { gap: space.lg },
        (!scroll || center) && { flex: 1 },
        center && { justifyContent: 'center' },
      ]}
    >
      {children}
    </View>
  )
  return (
    <View style={{ flex: 1 }}>
      <Aurora name={aurora} />
      <SafeAreaView edges={['top']} style={{ flex: 1 }}>
        {header ? <View style={{ paddingHorizontal: 20, paddingBottom: space.sm }}>{header}</View> : null}
        {scroll ? (
          <ScrollView
            contentContainerStyle={{ paddingBottom: bottom, flexGrow: 1 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {body}
          </ScrollView>
        ) : (
          <View style={{ flex: 1, paddingBottom: tabbed ? TAB_BAR_SPACE : insets.bottom + space.lg }}>{body}</View>
        )}
        {footer ? (
          <View
            pointerEvents="box-none"
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: tabbed ? TAB_BAR_SPACE - 30 : insets.bottom + 8,
              alignItems: 'center',
            }}
          >
            {footer}
          </View>
        ) : null}
      </SafeAreaView>
    </View>
  )
}

// ────────────────────────────────────────────────────────── Type

const type = StyleSheet.create({
  display: { fontFamily: fonts.display, fontSize: 52, lineHeight: 58, letterSpacing: -1.6, color: colors.text },
  hero: { fontFamily: fonts.display, fontSize: 44, lineHeight: 50, letterSpacing: -1.3, color: colors.text },
  title: { fontFamily: fonts.display, fontSize: 32, lineHeight: 38, letterSpacing: -0.9, color: colors.text },
  h2: { fontFamily: fonts.displaySemi, fontSize: 22, lineHeight: 28, letterSpacing: -0.4, color: colors.text },
  h3: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 23, letterSpacing: -0.2, color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 23, color: colors.text },
  label: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: colors.textSecondary },
  small: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  overline: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  number: { fontFamily: fonts.displaySemi, fontSize: 17, lineHeight: 22, color: colors.text },
})
export type TextVariant = keyof typeof type

export function T({
  children,
  variant = 'body',
  style,
  numberOfLines,
  selectable,
  center,
}: {
  children: ReactNode
  variant?: TextVariant
  style?: StyleProp<TextStyle>
  numberOfLines?: number
  selectable?: boolean
  center?: boolean
}) {
  return (
    <Text
      numberOfLines={numberOfLines}
      selectable={selectable}
      style={[type[variant], center && { textAlign: 'center' }, style]}
    >
      {children}
    </Text>
  )
}

export function Title({ children, sub, right }: { children: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end', paddingTop: space.sm }}>
      <View style={{ gap: 2, flex: 1 }}>
        {sub ? <T variant="overline">{sub}</T> : null}
        <T variant="title">{children}</T>
      </View>
      {right}
    </Row>
  )
}

// ────────────────────────────────────────────────────────── Surfaces

/** Frosted glass: translucent fill, white sheen, bright top edge, soft tinted shadow. */
export function Glass({
  children,
  style,
  strong,
  radius: r = radius.card,
  padding = space.lg,
  tint,
}: {
  children?: ReactNode
  style?: StyleProp<ViewStyle>
  strong?: boolean
  radius?: number
  padding?: number
  tint?: string
}) {
  return (
    <View style={[{ borderRadius: r, boxShadow: shadows.card }, style]}>
      <View
        style={{
          borderRadius: r,
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: colors.glassEdge,
          backgroundColor: strong ? colors.glassStrong : colors.glass,
        }}
      >
        <LinearGradient
          colors={gradients.glass}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        {tint ? <View style={[StyleSheet.absoluteFill, { backgroundColor: tint }]} /> : null}
        <View style={{ padding, gap: space.md }}>{children}</View>
      </View>
    </View>
  )
}

/** Deep-ink hero surface with its own aurora glow — the "card in your wallet". */
export function InkCard({
  children,
  style,
  padding = space.xl,
  glow = ['#8B5CF6', '#22C3EE'],
}: {
  children: ReactNode
  style?: StyleProp<ViewStyle>
  padding?: number
  glow?: [string, string]
}) {
  return (
    <View style={[{ borderRadius: 28, boxShadow: shadows.raised }, style]}>
      <View style={{ borderRadius: 28, overflow: 'hidden', borderWidth: 1, borderColor: colors.glassInkEdge }}>
        <LinearGradient
          colors={gradients.ink}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={[s.inkGlow, { backgroundColor: glow[0], top: -90, right: -60 }]} />
        <View style={[s.inkGlow, { backgroundColor: glow[1], bottom: -110, left: -70, opacity: 0.35 }]} />
        <LinearGradient
          colors={gradients.glassInk}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={{ padding, gap: space.md }}>{children}</View>
      </View>
    </View>
  )
}

export function Card({ children, style, tone }: { children: ReactNode; style?: StyleProp<ViewStyle>; tone?: Tone }) {
  return (
    <Glass style={style} tint={tone && tone !== 'neutral' ? toneColors[tone].bg : undefined}>
      {children}
    </Glass>
  )
}

export function Row({
  children,
  style,
  gap = space.md,
}: {
  children: ReactNode
  style?: StyleProp<ViewStyle>
  gap?: number
}) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>
}

export function Divider({ inset = 0 }: { inset?: number }) {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.hairline, marginLeft: inset }} />
}

export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <Row style={{ justifyContent: 'space-between', paddingHorizontal: 4, marginBottom: -4 }}>
      <T variant="overline">{children}</T>
      {right}
    </Row>
  )
}

// ────────────────────────────────────────────────────────── Icons & avatars

/** Rounded gradient tile holding an icon. */
export function IconBubble({
  icon,
  tone = 'brand',
  size = 44,
  soft,
}: {
  icon: IconName
  tone?: Tone
  size?: number
  soft?: boolean
}) {
  const c = toneColors[tone]
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.34,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: soft ? undefined : `0px 6px 16px ${c.solid}40`,
      }}
    >
      {soft ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: c.bg }]} />
      ) : (
        <LinearGradient
          colors={c.gradient as [string, string, ...string[]]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      )}
      <Ionicons name={icon} size={size * 0.48} color={soft ? c.solid : '#fff'} />
    </View>
  )
}

const AVATAR_GRADIENTS: [string, string][] = [
  ['#5B4DFF', '#C26BFF'],
  ['#0EA5A4', '#22C3EE'],
  ['#F97316', '#F43F5E'],
  ['#10B981', '#84CC16'],
  ['#3B82F6', '#8B5CF6'],
  ['#EC4899', '#F59E0B'],
]
function hash(s: string) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

export function Avatar({ name, size = 48, seed }: { name: string; size?: number; seed?: string }) {
  const g = AVATAR_GRADIENTS[hash(seed ?? name) % AVATAR_GRADIENTS.length]!
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 2,
        borderColor: 'rgba(255,255,255,0.9)',
        boxShadow: `0px 6px 18px ${g[0]}55`,
      }}
    >
      <LinearGradient colors={g} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Text style={{ fontFamily: fonts.display, color: '#fff', fontSize: size * 0.4 }}>
        {(name.trim()[0] ?? '?').toUpperCase()}
      </Text>
    </View>
  )
}

export function TokenAvatar({
  symbol,
  imageUrl,
  size = 40,
}: {
  symbol: string
  imageUrl?: string | null
  size?: number
}) {
  const [failed, setFailed] = useState(false)
  if (imageUrl && !failed) {
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: '#fff',
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: colors.hairline,
        }}
      >
        <Image
          source={{ uri: imageUrl }}
          style={{ width: '100%', height: '100%' }}
          contentFit="cover"
          transition={200}
          onError={() => setFailed(true)}
        />
      </View>
    )
  }
  return <Avatar name={symbol} seed={symbol} size={size} />
}

/** Round glass button with an icon: close, back, copy. */
export function IconButton({
  icon,
  onPress,
  label,
  size = 42,
}: {
  icon: IconName
  onPress: () => void
  label: string
  size?: number
}) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.glassStrong,
        borderWidth: 1,
        borderColor: colors.glassEdge,
        boxShadow: shadows.card,
      }}
    >
      <Ionicons name={icon} size={size * 0.5} color={colors.text} />
    </PressableScale>
  )
}

/** Header for pushed screens: close button left, status right. */
export function SheetHeader({
  right,
  onClose,
  icon = 'close',
}: {
  right?: ReactNode
  onClose?: () => void
  icon?: IconName
}) {
  return (
    <Row style={{ justifyContent: 'space-between', paddingTop: space.sm }}>
      <IconButton
        icon={icon}
        label="Close"
        onPress={onClose ?? (() => (router.canGoBack() ? router.back() : router.replace('/pay')))}
      />
      {right}
    </Row>
  )
}

// ────────────────────────────────────────────────────────── Pills & badges

export function Pill({
  children,
  tone = 'neutral',
  icon,
  live,
  solid,
}: {
  children: ReactNode
  tone?: Tone
  icon?: IconName
  /** Pulsing dot, for "live" states. */
  live?: boolean
  solid?: boolean
}) {
  const c = toneColors[tone]
  return (
    <View
      style={[
        s.pill,
        { backgroundColor: solid ? undefined : c.bg, overflow: 'hidden' },
        solid && { boxShadow: `0px 4px 12px ${c.solid}40` },
      ]}
    >
      {solid ? (
        <LinearGradient
          colors={c.gradient as [string, string, ...string[]]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      {live ? <PulseDot color={solid ? '#fff' : c.solid} size={6} /> : null}
      {icon ? <Ionicons name={icon} size={13} color={solid ? '#fff' : c.fg} /> : null}
      <Text style={[s.pillText, { color: solid ? '#fff' : c.fg }]}>{children}</Text>
    </View>
  )
}

export function NetworkPill({ demo, cluster }: { demo: boolean; cluster: 'mainnet' | 'devnet' }) {
  if (demo)
    return (
      <Pill tone="amber" icon="flask">
        Demo · devnet
      </Pill>
    )
  if (cluster === 'devnet') return <Pill tone="amber">Devnet</Pill>
  return (
    <Pill tone="profit" live>
      Mainnet
    </Pill>
  )
}

/** Holographic "Verified Seeker" badge: a light sweeps across it every few seconds. */
export function SgtBadge({
  verified,
  memberNumber,
  devPreview,
}: {
  verified: boolean
  memberNumber: number | null
  devPreview?: boolean
}) {
  const t = useSharedValue(0)
  useEffect(() => {
    if (!verified) return
    t.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) }),
        withDelay(2600, withTiming(0, { duration: 0 })),
      ),
      -1,
      false,
    )
    return () => cancelAnimation(t)
  }, [t, verified])
  const sweep = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(t.value, [0, 1], [-80, 260]) }, { rotate: '20deg' }],
  }))
  if (!verified) return null
  return (
    <View
      style={[s.pill, { overflow: 'hidden', paddingHorizontal: 12, boxShadow: '0px 4px 14px rgba(91,77,255,0.35)' }]}
    >
      <LinearGradient
        colors={['#5B4DFF', '#22C3EE', '#8B5CF6']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <Animated.View style={[{ position: 'absolute', top: -20, bottom: -20, width: 28 }, sweep]}>
        <LinearGradient
          colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.65)', 'rgba(255,255,255,0)']}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Ionicons name="shield-checkmark" size={13} color="#fff" />
      <Text style={[s.pillText, { color: '#fff' }]}>
        {`Verified Seeker${memberNumber ? ` #${memberNumber}` : ''}${devPreview ? ' (dev)' : ''}`}
      </Text>
    </View>
  )
}

// ────────────────────────────────────────────────────────── Buttons

/** Primary actions: gradient, glow, and a light that sweeps across now and then. */
export function Button({
  children,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  icon,
  tone,
  size = 'lg',
}: {
  children: ReactNode
  onPress?: () => void
  variant?: 'primary' | 'secondary' | 'ghost' | 'dark'
  disabled?: boolean
  loading?: boolean
  icon?: IconName
  tone?: Tone
  size?: 'lg' | 'md'
}) {
  const sweep = useSharedValue(0)
  const shimmer = variant === 'primary' && !disabled && !loading
  useEffect(() => {
    if (!shimmer) return
    sweep.value = withRepeat(
      withSequence(
        withDelay(2400, withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) })),
        withTiming(0, { duration: 0 }),
      ),
      -1,
      false,
    )
    return () => cancelAnimation(sweep)
  }, [shimmer, sweep])
  const sweepStyle = useAnimatedStyle(() => ({
    opacity: sweep.value > 0 && sweep.value < 1 ? 1 : 0,
    transform: [{ translateX: interpolate(sweep.value, [0, 1], [-120, 420]) }, { rotate: '18deg' }],
  }))

  const grad = (tone ? toneColors[tone].gradient : gradients.brand) as [string, string, ...string[]]
  const glow = tone === 'teal' ? shadows.glowTeal : tone === 'profit' ? shadows.glowSuccess : shadows.glow
  const fg = variant === 'primary' || variant === 'dark' ? '#fff' : tone ? toneColors[tone].fg : colors.text
  const h = size === 'lg' ? 58 : 48

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      sound={variant === 'ghost' ? 'tap' : 'select'}
      style={[
        { borderRadius: radius.button, opacity: disabled ? 0.45 : 1 },
        variant === 'primary' && !disabled && { boxShadow: glow },
        variant === 'secondary' && { boxShadow: shadows.card },
      ]}
    >
      <View
        style={[
          s.button,
          { minHeight: h },
          variant === 'secondary' && {
            backgroundColor: colors.glassStrong,
            borderWidth: 1,
            borderColor: colors.glassEdge,
          },
          variant === 'dark' && { backgroundColor: colors.ink },
        ]}
      >
        {variant === 'primary' ? (
          <>
            <LinearGradient colors={grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
            <LinearGradient
              colors={['rgba(255,255,255,0.28)', 'rgba(255,255,255,0)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 0, y: 0.6 }}
              style={StyleSheet.absoluteFill}
            />
            <Animated.View style={[{ position: 'absolute', top: -30, bottom: -30, width: 44 }, sweepStyle]}>
              <LinearGradient
                colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.45)', 'rgba(255,255,255,0)']}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
          </>
        ) : null}
        {loading ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={20} color={fg} /> : null}
        <Text style={[s.buttonText, { color: fg }, size === 'md' && { fontSize: 15 }]}>{children}</Text>
      </View>
    </PressableScale>
  )
}

// ────────────────────────────────────────────────────────── Selection controls

export function Chip({
  label,
  active,
  onPress,
  icon,
}: {
  label: string
  active?: boolean
  onPress?: () => void
  icon?: IconName
}) {
  const p = useSharedValue(active ? 1 : 0)
  useEffect(() => {
    p.value = withTiming(active ? 1 : 0, { duration: 220 })
  }, [active, p])
  const bg = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(p.value, [0, 1], ['rgba(255,255,255,0.7)', colors.ink]),
    borderColor: interpolateColor(p.value, [0, 1], [colors.glassEdge, colors.ink]),
  }))
  return (
    <PressableScale
      onPress={onPress}
      sound="select"
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
    >
      <Animated.View style={[s.chip, bg]}>
        {icon ? <Ionicons name={icon} size={16} color={active ? '#fff' : colors.text} /> : null}
        <Text style={[s.chipText, active && { color: '#fff' }]}>{label}</Text>
      </Animated.View>
    </PressableScale>
  )
}

/** Segmented control with a thumb that springs between options. */
export function Segmented<V extends string>({
  value,
  options,
  onChange,
  dark,
}: {
  value: V
  options: { value: V; label: string; icon?: IconName }[]
  onChange: (v: V) => void
  dark?: boolean
}) {
  const [w, setW] = useState(0)
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  )
  const x = useSharedValue(index)
  useEffect(() => {
    x.value = withSpring(index, motion.spring)
  }, [index, x])
  const seg = w ? (w - 8) / options.length : 0
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * seg }] }))
  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[s.segment, dark && { backgroundColor: 'rgba(255,255,255,0.08)', borderColor: colors.glassInkEdge }]}
    >
      {seg ? (
        <Animated.View
          style={[
            s.segmentThumb,
            { width: seg },
            dark && { backgroundColor: 'rgba(255,255,255,0.18)', boxShadow: shadows.highlightInk },
            thumb,
          ]}
        />
      ) : null}
      {options.map((o) => {
        const on = o.value === value
        return (
          <PressableScale
            key={o.value}
            scaleTo={0.94}
            sound="select"
            onPress={() => onChange(o.value)}
            style={s.segmentItem}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
          >
            {o.icon ? (
              <Ionicons
                name={o.icon}
                size={15}
                color={dark ? (on ? '#fff' : colors.onInkMuted) : on ? colors.text : colors.textMuted}
              />
            ) : null}
            <Text
              style={[s.segmentText, dark ? { color: on ? '#fff' : colors.onInkMuted } : on && { color: colors.text }]}
            >
              {o.label}
            </Text>
          </PressableScale>
        )
      })}
    </View>
  )
}

/** iOS-grade switch: spring thumb, colour cross-fade, haptic tick. */
export function Switch({
  value,
  onValueChange,
  tone = 'brand',
}: {
  value: boolean
  onValueChange: (v: boolean) => void
  tone?: Tone
}) {
  const p = useSharedValue(value ? 1 : 0)
  useEffect(() => {
    p.value = withSpring(value ? 1 : 0, motion.spring)
  }, [value, p])
  const track = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(p.value, [0, 1], ['rgba(15,23,42,0.14)', toneColors[tone].solid]),
  }))
  const thumb = useAnimatedStyle(() => ({
    transform: [{ translateX: p.value * 20 }, { scale: 1 + Math.sin(p.value * Math.PI) * 0.08 }],
  }))
  return (
    <PressableScale
      sound="select"
      scaleTo={0.92}
      onPress={() => onValueChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
    >
      <Animated.View style={[{ width: 52, height: 32, borderRadius: 16, padding: 3 }, track]}>
        <Animated.View
          style={[
            {
              width: 26,
              height: 26,
              borderRadius: 13,
              backgroundColor: '#fff',
              boxShadow: '0px 2px 6px rgba(0,0,0,0.18)',
            },
            thumb,
          ]}
        />
      </Animated.View>
    </PressableScale>
  )
}

// ────────────────────────────────────────────────────────── Lists

export function ListItem({
  title,
  subtitle,
  right,
  left,
  onPress,
  icon,
  tone = 'brand',
  danger,
}: {
  title: ReactNode
  subtitle?: ReactNode
  right?: ReactNode
  left?: ReactNode
  onPress?: () => void
  icon?: IconName
  tone?: Tone
  danger?: boolean
}) {
  const content = (
    <Row style={{ paddingVertical: space.md, paddingHorizontal: space.xs }}>
      {left ?? (icon ? <IconBubble icon={icon} tone={danger ? 'red' : tone} size={36} soft={danger} /> : null)}
      <View style={{ flex: 1, gap: 2 }}>
        {typeof title === 'string' ? (
          <T variant="label" style={danger && { color: colors.redText }}>
            {title}
          </T>
        ) : (
          title
        )}
        {subtitle ? typeof subtitle === 'string' ? <T variant="small">{subtitle}</T> : subtitle : null}
      </View>
      {right}
      {onPress && !danger ? <Ionicons name="chevron-forward" size={18} color={colors.textMuted} /> : null}
    </Row>
  )
  if (!onPress) return content
  return (
    <PressableScale onPress={onPress} scaleTo={0.98} accessibilityRole="button">
      {content}
    </PressableScale>
  )
}

export function Stat({ label, value, tone, dark }: { label: string; value: ReactNode; tone?: Tone; dark?: boolean }) {
  return (
    <View style={{ gap: 4, flex: 1, minWidth: 120 }}>
      <T variant="overline" style={dark && { color: colors.onInkFaint }}>
        {label}
      </T>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[type.h2, { color: dark ? '#fff' : tone ? toneColors[tone].fg : colors.text }]}
      >
        {value}
      </Text>
    </View>
  )
}

// ────────────────────────────────────────────────────────── Amount

/** Big money figure: each new character springs into place, sizes itself to fit. */
export function AnimatedAmount({
  value,
  color = colors.text,
  max = 56,
}: {
  value: string
  color?: string
  max?: number
}) {
  const len = value.length
  const fontSize = len <= 7 ? max : len <= 9 ? max * 0.84 : len <= 11 ? max * 0.7 : max * 0.58
  return (
    <Animated.View
      layout={LinearTransition.springify().damping(18)}
      style={{ flexDirection: 'row', justifyContent: 'center' }}
    >
      {value.split('').map((ch, i) => (
        <Animated.Text
          key={`${i}-${ch}`}
          entering={FadeInDown.springify().damping(14).stiffness(260)}
          exiting={FadeOutUp.duration(120)}
          layout={LinearTransition.springify().damping(18)}
          style={{
            fontFamily: fonts.display,
            fontSize,
            lineHeight: fontSize * 1.12,
            letterSpacing: -fontSize * 0.03,
            color,
          }}
        >
          {ch}
        </Animated.Text>
      ))}
    </Animated.View>
  )
}

// ────────────────────────────────────────────────────────── Feedback

export function Attribution() {
  return (
    <PressableScale
      onPress={() => Linking.openURL('https://www.coingecko.com/en/api')}
      style={s.attribution}
      accessibilityRole="link"
      sound="none"
    >
      <Ionicons name="shield-checkmark" size={12} color={colors.profit} />
      <Text style={s.attributionText}>{ATTRIBUTION}</Text>
    </PressableScale>
  )
}

export function Banner({ tone, title, body, icon }: { tone: Tone; title: string; body?: string; icon: IconName }) {
  const c = toneColors[tone]
  useEffect(() => {
    if (tone === 'red') feel.error()
  }, [tone, title])
  return (
    <Animated.View entering={FadeInDown.springify().damping(16)} layout={LinearTransition}>
      <Glass tint={c.bg} padding={space.md + 2}>
        <Row style={{ alignItems: 'flex-start' }}>
          <IconBubble icon={icon} tone={tone} size={34} />
          <View style={{ flex: 1, gap: 2, paddingTop: 1 }}>
            <T variant="label" style={{ color: c.fg }}>
              {title}
            </T>
            {body ? (
              <T variant="small" style={{ color: c.fg, opacity: 0.85 }}>
                {body}
              </T>
            ) : null}
          </View>
        </Row>
      </Glass>
    </Animated.View>
  )
}

/** Progress timeline: done nodes fill, the current one pulses, the line grows between them. */
export function Steps({ steps }: { steps: { label: string; state: 'todo' | 'doing' | 'done' | 'error' }[] }) {
  return (
    <View>
      {steps.map((st, i) => {
        const last = i === steps.length - 1
        const color =
          st.state === 'done'
            ? colors.profit
            : st.state === 'error'
              ? colors.red
              : st.state === 'doing'
                ? colors.brand
                : 'rgba(15,23,42,0.18)'
        return (
          <Animated.View key={st.label} entering={FadeIn.delay(i * 80)} style={{ flexDirection: 'row', gap: space.md }}>
            <View style={{ alignItems: 'center', width: 26 }}>
              <View
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 13,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: st.state === 'todo' ? 'rgba(255,255,255,0.8)' : color,
                  borderWidth: st.state === 'todo' ? 1.5 : 0,
                  borderColor: color,
                }}
              >
                {st.state === 'doing' ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : st.state === 'done' ? (
                  <Animated.View entering={ZoomIn.springify().damping(10)}>
                    <Ionicons name="checkmark" size={16} color="#fff" />
                  </Animated.View>
                ) : st.state === 'error' ? (
                  <Ionicons name="close" size={16} color="#fff" />
                ) : null}
              </View>
              {!last ? (
                <View
                  style={{
                    width: 2,
                    flex: 1,
                    minHeight: 18,
                    backgroundColor: 'rgba(15,23,42,0.08)',
                    marginVertical: 2,
                  }}
                >
                  <View
                    style={{ width: 2, height: st.state === 'done' ? '100%' : '0%', backgroundColor: colors.profit }}
                  />
                </View>
              ) : null}
            </View>
            <T
              variant={st.state === 'doing' ? 'label' : 'body'}
              style={[
                { paddingTop: 2, paddingBottom: last ? 0 : 14, flex: 1 },
                st.state === 'todo' && { color: colors.textMuted },
              ]}
            >
              {st.label}
            </T>
          </Animated.View>
        )
      })}
    </View>
  )
}

const s = StyleSheet.create({
  inkGlow: { position: 'absolute', width: 260, height: 260, borderRadius: 130, opacity: 0.5 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  pillText: { fontFamily: fonts.semibold, fontSize: 12.5, letterSpacing: 0.1 },
  button: {
    borderRadius: radius.button,
    paddingHorizontal: space.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    overflow: 'hidden',
  },
  buttonText: { fontFamily: fonts.semibold, fontSize: 17, letterSpacing: -0.1 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  chipText: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text },
  segment: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.5)',
    borderWidth: 1,
    borderColor: colors.glassEdge,
    borderRadius: radius.input,
    padding: 4,
  },
  segmentThumb: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 12,
    backgroundColor: '#fff',
    boxShadow: '0px 3px 10px rgba(52,46,140,0.14)',
  },
  segmentItem: {
    flex: 1,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  segmentText: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.textMuted },
  attribution: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.72)',
    borderWidth: 1,
    borderColor: colors.glassEdge,
  },
  attributionText: { fontFamily: fonts.medium, fontSize: 11, color: colors.textSecondary },
})
