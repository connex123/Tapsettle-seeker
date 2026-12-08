import { Text, View } from 'react-native'
import Svg, { Circle } from 'react-native-svg'

import { colors } from './theme'

/** Countdown ring for the 30 s price lock. */
export function Ring({ seconds, total, size = 44 }: { seconds: number; total: number; size?: number }) {
  const stroke = 4
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const frac = Math.max(0, Math.min(1, seconds / total))
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.border} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={colors.teal}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${c} ${c}`}
          strokeDashoffset={c * (1 - frac)}
          strokeLinecap="round"
        />
      </Svg>
      <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] }}>
        {seconds}
      </Text>
    </View>
  )
}
