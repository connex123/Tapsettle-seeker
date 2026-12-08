// TapSettle design system v2 — "Aurora Glass".
// Light frosted glass over a slowly drifting aurora, deep-ink hero surfaces, one brand gradient.

export const colors = {
  // Base
  canvas: '#EEF1F8',
  ink: '#0B1222',
  text: '#0B1222',
  textSecondary: '#3E4860',
  textMuted: '#7D879D',
  hairline: 'rgba(15, 23, 42, 0.08)',
  border: 'rgba(15, 23, 42, 0.08)',
  surface: '#FFFFFF',

  // Glass
  glass: 'rgba(255, 255, 255, 0.62)',
  glassStrong: 'rgba(255, 255, 255, 0.82)',
  glassEdge: 'rgba(255, 255, 255, 0.92)',
  glassInk: 'rgba(255, 255, 255, 0.10)',
  glassInkEdge: 'rgba(255, 255, 255, 0.16)',

  // Brand
  brand: '#5B4DFF',
  brand2: '#8B5CF6',
  brand3: '#C26BFF',
  cyan: '#22C3EE',
  primary: '#0B1222',
  onPrimary: '#FFFFFF',

  // Semantic
  profit: '#10B981',
  profitSoft: 'rgba(16, 185, 129, 0.12)',
  profitText: '#047857',
  teal: '#0EA5A4',
  tealSoft: 'rgba(14, 165, 164, 0.12)',
  tealText: '#0F766E',
  amber: '#F59E0B',
  amberSoft: 'rgba(245, 158, 11, 0.14)',
  amberText: '#B45309',
  red: '#EF4444',
  redSoft: 'rgba(239, 68, 68, 0.12)',
  redText: '#B91C1C',
  blue: '#3B82F6',
  blueSoft: 'rgba(59, 130, 246, 0.12)',
  blueText: '#1D4ED8',

  // On ink
  onInk: '#FFFFFF',
  onInkMuted: 'rgba(255, 255, 255, 0.64)',
  onInkFaint: 'rgba(255, 255, 255, 0.38)',
} as const

export const gradients = {
  brand: ['#5B4DFF', '#8B5CF6', '#C26BFF'] as const,
  brandSoft: ['rgba(91,77,255,0.16)', 'rgba(194,107,255,0.10)'] as const,
  ink: ['#0B1230', '#1A1D4A', '#2B1A5E'] as const,
  success: ['#10B981', '#22C3A6', '#22C3EE'] as const,
  teal: ['#0EA5A4', '#22C3EE'] as const,
  danger: ['#F43F5E', '#EF4444'] as const,
  amber: ['#F59E0B', '#F97316'] as const,
  glass: ['rgba(255,255,255,0.86)', 'rgba(255,255,255,0.52)'] as const,
  glassInk: ['rgba(255,255,255,0.14)', 'rgba(255,255,255,0.04)'] as const,
}

/** Aurora palettes per screen: each screen gets its own light. */
export const auroras = {
  pay: ['#6D5BFF', '#22C3EE', '#A78BFA', '#7DD3FC'],
  receive: ['#8B5CF6', '#F0ABFC', '#6366F1', '#FDBA74'],
  receipts: ['#34D399', '#6D5BFF', '#5EEAD4', '#A5B4FC'],
  wallet: ['#3B9BFF', '#10B981', '#7DD3FC', '#A78BFA'],
  profile: ['#22C3EE', '#8B5CF6', '#93C5FD', '#C4B5FD'],
  success: ['#34D399', '#22C3EE', '#6EE7B7', '#A7F3D0'],
  recover: ['#14B8A6', '#22C3EE', '#5EEAD4', '#818CF8'],
  onboarding: ['#5B4DFF', '#C26BFF', '#22C3EE', '#F0ABFC'],
} as const
export type AuroraName = keyof typeof auroras

export const radius = { card: 24, tile: 20, button: 18, pill: 999, input: 16, sm: 12 } as const
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const

export const fonts = {
  display: 'SpaceGrotesk_700Bold',
  displaySemi: 'SpaceGrotesk_600SemiBold',
  displayMedium: 'SpaceGrotesk_500Medium',
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const

/** CSS-style shadows (RN new architecture): soft, tinted, never grey sludge. */
export const shadows = {
  card: '0px 10px 30px rgba(52, 46, 140, 0.10), 0px 2px 6px rgba(52, 46, 140, 0.06)',
  raised: '0px 18px 40px rgba(52, 46, 140, 0.18), 0px 4px 10px rgba(52, 46, 140, 0.08)',
  glow: '0px 12px 32px rgba(91, 77, 255, 0.45)',
  glowSuccess: '0px 14px 44px rgba(16, 185, 129, 0.50)',
  glowTeal: '0px 12px 32px rgba(14, 165, 164, 0.45)',
  highlight: 'inset 0px 1px 0px rgba(255, 255, 255, 0.95)',
  highlightInk: 'inset 0px 1px 0px rgba(255, 255, 255, 0.18)',
} as const

export const motion = {
  spring: { damping: 18, stiffness: 220, mass: 0.9 },
  springSoft: { damping: 22, stiffness: 140 },
  springBouncy: { damping: 11, stiffness: 260 },
  stagger: 55,
} as const

export type Tone = 'neutral' | 'profit' | 'teal' | 'amber' | 'red' | 'blue' | 'brand'
export const toneColors: Record<Tone, { bg: string; fg: string; solid: string; gradient: readonly string[] }> = {
  neutral: {
    bg: 'rgba(15,23,42,0.06)',
    fg: colors.textSecondary,
    solid: colors.text,
    gradient: ['#3E4860', '#0B1222'],
  },
  profit: { bg: colors.profitSoft, fg: colors.profitText, solid: colors.profit, gradient: gradients.success },
  teal: { bg: colors.tealSoft, fg: colors.tealText, solid: colors.teal, gradient: gradients.teal },
  amber: { bg: colors.amberSoft, fg: colors.amberText, solid: colors.amber, gradient: gradients.amber },
  red: { bg: colors.redSoft, fg: colors.redText, solid: colors.red, gradient: gradients.danger },
  blue: { bg: colors.blueSoft, fg: colors.blueText, solid: colors.blue, gradient: ['#3B82F6', '#22C3EE'] },
  brand: { bg: 'rgba(91,77,255,0.10)', fg: '#4338CA', solid: colors.brand, gradient: gradients.brand },
}

/** Space the floating tab bar takes at the bottom of tab screens. */
export const TAB_BAR_SPACE = 112
