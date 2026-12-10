import Ionicons from '@expo/vector-icons/Ionicons'
import { Image } from 'expo-image'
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
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'

import { Aurora } from './aurora'
import { feel } from './feedback'
import { useTabBarTop } from './layout'
import { PressableScale, PulseDot, Enter } from './motion'
import { colors, fonts, motion, radius, shadows, space, toneColors, type AuroraName, type Tone } from './theme'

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
  const barTop = useTabBarTop()
  // Tabbed: clear the floating bar, plus the attribution pill that sits just above it.
  const bottom = tabbed ? barTop + (footer ? 52 : 20) : (footer ? 52 : 24) + insets.bottom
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
          <View style={{ flex: 1, paddingBottom: tabbed ? barTop + 16 : insets.bottom + space.lg }}>{body}</View>
        )}
        {footer ? (
          <View
            pointerEvents="box-none"
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: tabbed ? barTop + 8 : insets.bottom + 8,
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
  display: { fontFamily: fonts.display, fontSize: 48, lineHeight: 54, letterSpacing: -1.8, color: colors.text },
  hero: { fontFamily: fonts.display, fontSize: 40, lineHeight: 46, letterSpacing: -1.4, color: colors.text },
  title: { fontFamily: fonts.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.8, color: colors.text },
  h2: { fontFamily: fonts.displaySemi, fontSize: 20, lineHeight: 26, letterSpacing: -0.4, color: colors.text },
  h3: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, letterSpacing: -0.2, color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.text },
  label: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, letterSpacing: -0.1, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: colors.textSecondary },
  small: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  overline: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
  number: { fontFamily: fonts.displaySemi, fontSize: 16, lineHeight: 22, color: colors.text },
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

/** Card surface: white, hairline border, no shadow. */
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
    <View style={[{ borderRadius: r }, style]}>
      <View
        style={{
          borderRadius: r,
          overflow: 'hidden',
          borderWidth: StyleSheet.hairlineWidth * 2,
          borderColor: colors.hairline,
          backgroundColor: strong ? colors.surface : colors.glass,
        }}
      >
        {tint ? <View style={[StyleSheet.absoluteFill, { backgroundColor: tint }]} /> : null}
        <View style={{ padding, gap: space.md }}>{children}</View>
      </View>
    </View>
  )
}

/** Solid ink surface for the one hero figure on a screen. */
export function InkCard({
  children,
  style,
  padding = space.xl,
}: {
  children: ReactNode
  style?: StyleProp<ViewStyle>
  padding?: number
  /** Ignored; kept so older call sites still type-check. */
  glow?: [string, string]
}) {
  return (
    <View style={[{ borderRadius: radius.card }, style]}>
      <View style={{ borderRadius: radius.card, overflow: 'hidden', backgroundColor: colors.ink }}>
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

/** Rounded tile holding an icon: quiet fill, icon in the tone's text colour. */
export function IconBubble({
  icon,
  tone = 'brand',
  size = 44,
}: {
  icon: IconName
  tone?: Tone
  size?: number
  /** Ignored: every bubble is soft now. */
  soft?: boolean
}) {
  const c = toneColors[tone]
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: c.bg,
      }}
    >
      <Ionicons name={icon} size={size * 0.46} color={c.fg} />
    </View>
  )
}

// Muted, low-chroma fills so letter avatars read as a set rather than confetti.
const AVATAR_FILLS: [string, string][] = [
  ['#E8EEF9', '#2F4F86'],
  ['#EEF3EC', '#3D6143'],
  ['#F6EEE6', '#7A4F27'],
  ['#EFEDF6', '#4E4680'],
  ['#EDEFF1', '#3F4650'],
  ['#F5ECEE', '#7C3B4A'],
]
function hash(s: string) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

export function Avatar({ name, size = 48, seed }: { name: string; size?: number; seed?: string }) {
  const [bg, fg] = AVATAR_FILLS[hash(seed ?? name) % AVATAR_FILLS.length]!
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: bg,
      }}
    >
      <Text style={{ fontFamily: fonts.semibold, color: fg, fontSize: size * 0.4 }}>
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
        backgroundColor: colors.surface,
        borderWidth: StyleSheet.hairlineWidth * 2,
        borderColor: colors.hairline,
      }}
    >
      <Ionicons name={icon} size={size * 0.46} color={colors.text} />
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
    <View style={[s.pill, { backgroundColor: solid ? c.solid : c.bg }]}>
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

/** "Verified Seeker" badge: a quiet ink pill. */
export function SgtBadge({
  verified,
  memberNumber,
  devPreview,
}: {
  verified: boolean
  memberNumber: number | null
  devPreview?: boolean
}) {
  if (!verified) return null
  return (
    <View style={[s.pill, { backgroundColor: colors.ink, paddingHorizontal: 11 }]}>
      <Ionicons name="shield-checkmark" size={13} color="#fff" />
      <Text style={[s.pillText, { color: '#fff' }]}>
        {`Verified Seeker${memberNumber ? ` #${memberNumber}` : ''}${devPreview ? ' (dev)' : ''}`}
      </Text>
    </View>
  )
}

// ────────────────────────────────────────────────────────── Buttons

/** Buttons: solid fills, no gradients or glow. Primary is ink unless a meaningful tone is given. */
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
  const solid = variant === 'primary' || variant === 'dark'
  const bg = variant === 'primary' && tone ? toneColors[tone].solid : colors.ink
  const fg = solid ? '#fff' : tone ? toneColors[tone].fg : colors.text
  const h = size === 'lg' ? 54 : 46

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      scaleTo={0.98}
      sound={variant === 'ghost' ? 'tap' : 'select'}
      style={{ borderRadius: radius.button, opacity: disabled ? 0.4 : 1 }}
    >
      <View
        style={[
          s.button,
          { minHeight: h },
          solid && { backgroundColor: bg },
          variant === 'secondary' && {
            backgroundColor: colors.surface,
            borderWidth: StyleSheet.hairlineWidth * 2,
            borderColor: colors.border,
          },
        ]}
      >
        {loading ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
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
    backgroundColor: interpolateColor(p.value, [0, 1], [colors.surface, colors.ink]),
    borderColor: interpolateColor(p.value, [0, 1], [colors.border, colors.ink]),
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

/** Switch: spring thumb, colour cross-fade, haptic tick. */
export function Switch({
  value,
  onValueChange,
  tone = 'brand',
  label,
}: {
  value: boolean
  onValueChange: (v: boolean) => void
  tone?: Tone
  /** What the switch controls, for screen readers. */
  label?: string
}) {
  const p = useSharedValue(value ? 1 : 0)
  useEffect(() => {
    p.value = withSpring(value ? 1 : 0, motion.spring)
  }, [value, p])
  const track = useAnimatedStyle(() => ({
    // Tone is accepted for older call sites, but every switch is ink when on.
    backgroundColor: interpolateColor(p.value, [0, 1], ['rgba(17,18,20,0.16)', tone ? colors.ink : colors.ink]),
  }))
  const thumb = useAnimatedStyle(() => ({
    transform: [{ translateX: p.value * 20 }],
  }))
  return (
    <PressableScale
      sound="select"
      scaleTo={0.92}
      onPress={() => onValueChange(!value)}
      accessibilityRole="switch"
      accessibilityLabel={label}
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
              boxShadow: '0px 1px 3px rgba(0,0,0,0.16)',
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

export function Stat({
  label,
  value,
  tone,
  dark,
  lines,
}: {
  label: string
  value: ReactNode
  tone?: Tone
  dark?: boolean
  /** Several short values (e.g. one per currency), each on its own line. */
  lines?: string[]
}) {
  const color = dark ? '#fff' : tone ? toneColors[tone].fg : colors.text
  return (
    <View style={{ gap: 4, flex: 1, minWidth: 120, paddingRight: space.sm }}>
      <T variant="overline" style={dark && { color: colors.onInkFaint }}>
        {label}
      </T>
      {lines && lines.length > 1 ? (
        lines.map((l) => (
          <Text key={l} numberOfLines={1} style={[type.h3, { color }]}>
            {l}
          </Text>
        ))
      ) : (
        <Text numberOfLines={1} adjustsFontSizeToFit style={[type.h2, { color }]}>
          {lines?.[0] ?? value}
        </Text>
      )}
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
    <Animated.View style={{ flexDirection: 'row', justifyContent: 'center' }}>
      {value.split('').map((ch, i) => (
        <Enter key={`${i}-${ch}`} variant="up">
          <Text
            style={{
              fontFamily: fonts.display,
              fontSize,
              lineHeight: fontSize * 1.12,
              letterSpacing: -fontSize * 0.03,
              color,
            }}
          >
            {ch}
          </Text>
        </Enter>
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
      <Ionicons name="shield-checkmark-outline" size={12} color={colors.textMuted} />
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
    <Enter variant="up">
      <Glass tint={c.bg} padding={space.md + 2}>
        <Row style={{ alignItems: 'flex-start' }}>
          <Ionicons name={icon} size={20} color={c.fg} style={{ marginTop: 1 }} />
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
    </Enter>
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
                ? colors.ink
                : 'rgba(17,18,20,0.18)'
        return (
          <Enter key={st.label} variant="fade" delay={i * 80} style={{ flexDirection: 'row', gap: space.md }}>
            <View style={{ alignItems: 'center', width: 26 }}>
              <View
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 13,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: st.state === 'todo' ? colors.surface : color,
                  borderWidth: st.state === 'todo' ? 1.5 : 0,
                  borderColor: color,
                }}
              >
                {st.state === 'doing' ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : st.state === 'done' ? (
                  <Enter variant="zoom">
                    <Ionicons name="checkmark" size={16} color="#fff" />
                  </Enter>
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
          </Enter>
        )
      })}
    </View>
  )
}

const s = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  pillText: { fontFamily: fonts.medium, fontSize: 12.5 },
  button: {
    borderRadius: radius.button,
    paddingHorizontal: space.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    overflow: 'hidden',
  },
  buttonText: { fontFamily: fonts.semibold, fontSize: 16, letterSpacing: -0.1 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  chipText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.fill,
    borderRadius: radius.input,
    padding: 4,
  },
  segmentThumb: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 9,
    backgroundColor: '#fff',
    boxShadow: '0px 1px 3px rgba(17,18,20,0.10)',
  },
  segmentItem: {
    flex: 1,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  segmentText: { fontFamily: fonts.medium, fontSize: 14, color: colors.textMuted },
  attribution: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(246,246,244,0.94)',
  },
  attributionText: { fontFamily: fonts.regular, fontSize: 11, color: colors.textMuted },
})
