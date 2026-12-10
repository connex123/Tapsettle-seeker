import { useEffect } from 'react'
import { Text, View } from 'react-native'
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg'

import { colors, fonts } from './theme'

const ACircle = Animated.createAnimatedComponent(Circle)

/** Countdown ring for the 30 s price lock: glides continuously, turns amber near the end, pops on refresh. */
export function Ring({ seconds, total, size = 48 }: { seconds: number; total: number; size?: number }) {
  const stroke = 4.5
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const frac = useSharedValue(Math.max(0, Math.min(1, seconds / total)))
  const pop = useSharedValue(1)
  const low = seconds <= 8

  useEffect(() => {
    const next = Math.max(0, Math.min(1, (seconds - 1) / total))
    if (seconds >= total - 1) {
      // Fresh lock: snap full, then glide.
      frac.value = 1
      pop.value = withSequence(withTiming(1.15, { duration: 120 }), withTiming(1, { duration: 220 }))
    }
    frac.value = withTiming(next, { duration: 1000, easing: Easing.linear })
  }, [seconds, total, frac, pop])

  const props = useAnimatedProps(() => ({ strokeDashoffset: c * (1 - frac.value) }))
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }))
  return (
    <Animated.View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, popStyle]}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Defs>
          <LinearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={low ? colors.amber : colors.ink} />
            <Stop offset="1" stopColor={low ? colors.amber : colors.ink} />
          </LinearGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(17,18,20,0.08)" strokeWidth={stroke} fill="none" />
        <ACircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke="url(#ring)"
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${c} ${c}`}
          strokeLinecap="round"
          animatedProps={props}
        />
      </Svg>
      <View>
        <Text style={{ fontFamily: fonts.display, fontSize: 14, color: low ? colors.amberText : colors.text }}>
          {seconds}
        </Text>
      </View>
    </Animated.View>
  )
}
