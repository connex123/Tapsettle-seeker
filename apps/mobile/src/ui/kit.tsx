import Ionicons from '@expo/vector-icons/Ionicons'
import type { ComponentProps, ReactNode } from 'react'
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { colors, radius, space, toneColors, type Tone } from './theme'

export const ATTRIBUTION = 'Market & safety data powered by CoinGecko'

export function Screen({
  children,
  scroll = true,
  footer,
  padded = true,
}: {
  children: ReactNode
  scroll?: boolean
  footer?: ReactNode
  padded?: boolean
}) {
  const content = <View style={[padded && { padding: space.lg }, { gap: space.lg }]}>{children}</View>
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.canvas }}>
      {scroll ? (
        <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }} keyboardShouldPersistTaps="handled">
          {content}
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>{content}</View>
      )}
      {footer}
    </SafeAreaView>
  )
}

export function Title({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <View style={{ gap: 2 }}>
      <Text style={s.title}>{children}</Text>
      {sub ? <Text style={s.muted}>{sub}</Text> : null}
    </View>
  )
}

export function T({
  children,
  variant = 'body',
  style,
  numberOfLines,
  selectable,
}: {
  children: ReactNode
  variant?: 'hero' | 'h2' | 'h3' | 'body' | 'label' | 'muted' | 'small'
  style?: StyleProp<TextStyle>
  numberOfLines?: number
  selectable?: boolean
}) {
  return (
    <Text numberOfLines={numberOfLines} selectable={selectable} style={[s[variant], style]}>
      {children}
    </Text>
  )
}

export function Card({ children, style, tone }: { children: ReactNode; style?: StyleProp<ViewStyle>; tone?: Tone }) {
  return (
    <View
      style={[
        s.card,
        tone && tone !== 'neutral' && { backgroundColor: toneColors[tone].bg, borderColor: toneColors[tone].bg },
        style,
      ]}
    >
      {children}
    </View>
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

export function Pill({
  children,
  tone = 'neutral',
  icon,
}: {
  children: ReactNode
  tone?: Tone
  icon?: ComponentProps<typeof Ionicons>['name']
}) {
  const c = toneColors[tone]
  return (
    <View style={[s.pill, { backgroundColor: c.bg }]}>
      {icon ? <Ionicons name={icon} size={13} color={c.fg} /> : null}
      <Text style={[s.pillText, { color: c.fg }]}>{children}</Text>
    </View>
  )
}

export function Button({
  children,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  icon,
  tone,
}: {
  children: ReactNode
  onPress?: () => void
  variant?: 'primary' | 'secondary' | 'ghost'
  disabled?: boolean
  loading?: boolean
  icon?: ComponentProps<typeof Ionicons>['name']
  tone?: Tone
}) {
  const solid = tone ? toneColors[tone].solid : colors.primary
  const bg = variant === 'primary' ? solid : variant === 'secondary' ? colors.surface : 'transparent'
  const fg = variant === 'primary' ? colors.onPrimary : tone ? toneColors[tone].fg : colors.text
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
        variant === 'secondary' && { borderWidth: 1, borderColor: colors.border },
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={20} color={fg} /> : null}
      <Text style={[s.buttonText, { color: fg }]}>{children}</Text>
    </Pressable>
  )
}

export function Chip({
  label,
  active,
  onPress,
  icon,
}: {
  label: string
  active?: boolean
  onPress?: () => void
  icon?: ComponentProps<typeof Ionicons>['name']
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[s.chip, active ? { backgroundColor: colors.text, borderColor: colors.text } : null]}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
    >
      {icon ? <Ionicons name={icon} size={16} color={active ? colors.onPrimary : colors.text} /> : null}
      <Text style={[s.chipText, active && { color: colors.onPrimary }]}>{label}</Text>
    </Pressable>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <View style={s.segment}>
      {options.map((o) => (
        <Pressable
          key={o.value}
          onPress={() => onChange(o.value)}
          style={[s.segmentItem, value === o.value && s.segmentActive]}
          accessibilityRole="button"
          accessibilityState={{ selected: value === o.value }}
        >
          <Text style={[s.segmentText, value === o.value && { color: colors.text }]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  )
}

export function ListItem({
  title,
  subtitle,
  right,
  left,
  onPress,
  tone,
}: {
  title: ReactNode
  subtitle?: ReactNode
  right?: ReactNode
  left?: ReactNode
  onPress?: () => void
  tone?: Tone
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        s.listItem,
        tone && { backgroundColor: toneColors[tone].bg },
        pressed && { opacity: 0.8 },
      ]}
    >
      {left}
      <View style={{ flex: 1, gap: 2 }}>
        {typeof title === 'string' ? <Text style={s.label}>{title}</Text> : title}
        {subtitle ? typeof subtitle === 'string' ? <Text style={s.small}>{subtitle}</Text> : subtitle : null}
      </View>
      {right}
      {onPress ? <Ionicons name="chevron-forward" size={18} color={colors.textMuted} /> : null}
    </Pressable>
  )
}

export function Attribution() {
  return (
    <Pressable
      onPress={() => Linking.openURL('https://www.coingecko.com/en/api')}
      style={s.attribution}
      accessibilityRole="link"
    >
      <Ionicons name="shield-checkmark-outline" size={14} color={colors.textSecondary} />
      <Text style={s.attributionText}>{ATTRIBUTION}</Text>
    </Pressable>
  )
}

export function Banner({
  tone,
  title,
  body,
  icon,
}: {
  tone: Tone
  title: string
  body?: string
  icon: ComponentProps<typeof Ionicons>['name']
}) {
  const c = toneColors[tone]
  return (
    <View style={[s.banner, { backgroundColor: c.bg }]}>
      <Ionicons name={icon} size={22} color={c.solid} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[s.label, { color: c.fg }]}>{title}</Text>
        {body ? <Text style={[s.small, { color: c.fg }]}>{body}</Text> : null}
      </View>
    </View>
  )
}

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
    <Pill
      tone="blue"
      icon="checkmark-circle"
    >{`Verified Seeker${memberNumber ? ` #${memberNumber}` : ''}${devPreview ? ' (dev)' : ''}`}</Pill>
  )
}

export function Divider() {
  return <View style={{ height: 1, backgroundColor: colors.border }} />
}

export function Steps({ steps }: { steps: { label: string; state: 'todo' | 'doing' | 'done' | 'error' }[] }) {
  return (
    <View style={{ gap: space.md }}>
      {steps.map((st) => (
        <Row key={st.label}>
          {st.state === 'doing' ? (
            <ActivityIndicator color={colors.teal} />
          ) : (
            <Ionicons
              name={
                st.state === 'done' ? 'checkmark-circle' : st.state === 'error' ? 'close-circle' : 'ellipse-outline'
              }
              size={22}
              color={st.state === 'done' ? colors.profit : st.state === 'error' ? colors.red : colors.textMuted}
            />
          )}
          <Text style={[s.body, st.state === 'todo' && { color: colors.textMuted }]}>{st.label}</Text>
        </Row>
      ))}
    </View>
  )
}

const s = StyleSheet.create({
  title: { fontSize: 28, fontWeight: '700', color: colors.text, letterSpacing: -0.5 },
  hero: { fontSize: 44, fontWeight: '700', color: colors.text, letterSpacing: -1, fontVariant: ['tabular-nums'] },
  h2: { fontSize: 22, fontWeight: '700', color: colors.text },
  h3: { fontSize: 17, fontWeight: '600', color: colors.text },
  body: { fontSize: 16, color: colors.text, lineHeight: 22 },
  label: { fontSize: 16, fontWeight: '600', color: colors.text },
  muted: { fontSize: 15, color: colors.textSecondary, lineHeight: 21 },
  small: { fontSize: 13, color: colors.textSecondary, lineHeight: 18 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.lg,
    gap: space.md,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  pillText: { fontSize: 13, fontWeight: '600' },
  button: {
    minHeight: 56,
    borderRadius: radius.button,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  buttonText: { fontSize: 17, fontWeight: '600' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipText: { fontSize: 15, fontWeight: '600', color: colors.text },
  segment: { flexDirection: 'row', backgroundColor: '#F1F5F9', borderRadius: radius.input, padding: 4 },
  segmentItem: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 10 },
  segmentActive: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 1,
  },
  segmentText: { fontSize: 15, fontWeight: '600', color: colors.textSecondary },
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingHorizontal: space.md,
    borderRadius: 14,
  },
  attribution: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: space.md,
  },
  attributionText: { fontSize: 12, color: colors.textSecondary, fontWeight: '500' },
  banner: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.card,
    alignItems: 'flex-start',
  },
})
