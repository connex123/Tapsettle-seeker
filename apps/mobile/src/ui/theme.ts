// TapSettle design system v3: "Quiet".
// A neutral canvas, white cards with hairline borders, and one accent: the app icon's blue.
// Colour carries meaning only: green for gains, red for danger, amber for demo.
// Gradient tokens are kept for API compatibility but resolve to flat fills.

export const colors = {
  // Base
  canvas: '#F6F6F4',
  ink: '#111214',
  text: '#111214',
  textSecondary: '#55585E',
  textMuted: '#8B8E94',
  hairline: 'rgba(17, 18, 20, 0.08)',
  border: 'rgba(17, 18, 20, 0.10)',
  surface: '#FFFFFF',
  fill: '#EFEFEC',

  // Surfaces (formerly glass, now opaque)
  glass: '#FFFFFF',
  glassStrong: '#FFFFFF',
  glassEdge: 'rgba(17, 18, 20, 0.08)',
  glassInk: 'rgba(255, 255, 255, 0.06)',
  glassInkEdge: 'rgba(255, 255, 255, 0.10)',

  // Accent
  brand: '#1A6FE8',
  brand2: '#1A6FE8',
  brand3: '#1A6FE8',
  cyan: '#1A6FE8',
  primary: '#111214',
  onPrimary: '#FFFFFF',

  // Semantic
  profit: '#1F9D55',
  profitSoft: 'rgba(31, 157, 85, 0.09)',
  profitText: '#15803D',
  teal: '#111214',
  tealSoft: '#EFEFEC',
  tealText: '#111214',
  amber: '#C27803',
  amberSoft: 'rgba(194, 120, 3, 0.10)',
  amberText: '#8A5300',
  red: '#D93025',
  redSoft: 'rgba(217, 48, 37, 0.08)',
  redText: '#B3261E',
  blue: '#1A6FE8',
  blueSoft: 'rgba(26, 111, 232, 0.08)',
  blueText: '#1558C0',

  // On ink
  onInk: '#FFFFFF',
  onInkMuted: 'rgba(255, 255, 255, 0.62)',
  onInkFaint: 'rgba(255, 255, 255, 0.40)',
} as const

const flat = (c: string) => [c, c] as const
export const gradients = {
  brand: flat(colors.ink),
  brandSoft: flat(colors.fill),
  ink: flat(colors.ink),
  success: flat(colors.profit),
  teal: flat(colors.ink),
  danger: flat(colors.red),
  amber: flat(colors.amber),
  glass: flat(colors.surface),
  glassInk: flat('rgba(255,255,255,0)'),
}

/** Screen names (formerly aurora palettes). The background is the same flat canvas everywhere. */
export const auroras = {
  pay: [],
  receive: [],
  receipts: [],
  wallet: [],
  profile: [],
  success: [],
  recover: [],
  onboarding: [],
} as const
export type AuroraName = keyof typeof auroras

export const radius = { card: 18, tile: 14, button: 14, pill: 999, input: 12, sm: 10 } as const
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const

export const fonts = {
  display: 'Inter_700Bold',
  displaySemi: 'Inter_600SemiBold',
  displayMedium: 'Inter_500Medium',
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const

/** Elevation is rare: cards sit on hairlines; only floating things (sheets, tab bar) cast a shadow. */
export const shadows = {
  card: '0px 0px 0px rgba(0, 0, 0, 0)',
  raised: '0px 1px 2px rgba(17, 18, 20, 0.04), 0px 8px 24px rgba(17, 18, 20, 0.08)',
  glow: '0px 0px 0px rgba(0, 0, 0, 0)',
  glowSuccess: '0px 0px 0px rgba(0, 0, 0, 0)',
  glowTeal: '0px 0px 0px rgba(0, 0, 0, 0)',
  highlight: '0px 0px 0px rgba(0, 0, 0, 0)',
  highlightInk: '0px 0px 0px rgba(0, 0, 0, 0)',
} as const

export const motion = {
  spring: { damping: 22, stiffness: 260, mass: 0.9 },
  springSoft: { damping: 24, stiffness: 160 },
  springBouncy: { damping: 18, stiffness: 260 },
  stagger: 40,
} as const

export type Tone = 'neutral' | 'profit' | 'teal' | 'amber' | 'red' | 'blue' | 'brand'
/** Decorative tones (brand, teal, blue) collapse to neutral ink; only meaning keeps colour. */
const neutralTone = { bg: colors.fill, fg: colors.text, solid: colors.ink, gradient: flat(colors.ink) }
export const toneColors: Record<Tone, { bg: string; fg: string; solid: string; gradient: readonly string[] }> = {
  neutral: { ...neutralTone, fg: colors.textSecondary },
  brand: neutralTone,
  teal: neutralTone,
  blue: { bg: colors.blueSoft, fg: colors.blueText, solid: colors.blue, gradient: flat(colors.blue) },
  profit: { bg: colors.profitSoft, fg: colors.profitText, solid: colors.profit, gradient: flat(colors.profit) },
  amber: { bg: colors.amberSoft, fg: colors.amberText, solid: colors.amber, gradient: flat(colors.amber) },
  red: { bg: colors.redSoft, fg: colors.redText, solid: colors.red, gradient: flat(colors.red) },
}
