// Design tokens (brief §8): light-mode fintech. No dark neon, no tiny crypto tables.
export const colors = {
  canvas: '#F8FAFC',
  surface: '#FFFFFF',
  border: '#E2E8F0',
  text: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#94A3B8',
  primary: '#0F172A',
  onPrimary: '#FFFFFF',
  profit: '#10B981',
  profitSoft: '#ECFDF5',
  profitText: '#047857',
  teal: '#0D9488',
  tealSoft: '#F0FDFA',
  tealText: '#0F766E',
  amber: '#F59E0B',
  amberSoft: '#FFFBEB',
  amberText: '#B45309',
  red: '#DC2626',
  redSoft: '#FEF2F2',
  redText: '#B91C1C',
  blue: '#2563EB',
  blueSoft: '#EFF6FF',
} as const

export const radius = { card: 20, button: 16, pill: 999, input: 14 } as const
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const

export type Tone = 'neutral' | 'profit' | 'teal' | 'amber' | 'red' | 'blue'
export const toneColors: Record<Tone, { bg: string; fg: string; solid: string }> = {
  neutral: { bg: '#F1F5F9', fg: colors.textSecondary, solid: colors.text },
  profit: { bg: colors.profitSoft, fg: colors.profitText, solid: colors.profit },
  teal: { bg: colors.tealSoft, fg: colors.tealText, solid: colors.teal },
  amber: { bg: colors.amberSoft, fg: colors.amberText, solid: colors.amber },
  red: { bg: colors.redSoft, fg: colors.redText, solid: colors.red },
  blue: { bg: colors.blueSoft, fg: colors.blue, solid: colors.blue },
}
