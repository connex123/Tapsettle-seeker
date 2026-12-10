import { StyleSheet, View } from 'react-native'

import { colors, type AuroraName } from './theme'

/** Screen background: one flat, neutral canvas. `name` is kept so screens can still identify themselves. */
export function Aurora({ base = colors.canvas }: { name?: AuroraName; base?: string }) {
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: base }]} />
}
