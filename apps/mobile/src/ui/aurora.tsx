import { useIsFocused } from 'expo-router'
import { useEffect } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg'

import { auroras, colors, type AuroraName } from './theme'

// Where each blob lives (fractions of the screen) and how it drifts.
const BLOBS = [
  { x: -0.25, y: -0.12, size: 1.15, dx: 0.12, dy: 0.06, dur: 17000, opacity: 0.55 },
  { x: 0.42, y: 0.02, size: 1.0, dx: -0.1, dy: 0.08, dur: 21000, opacity: 0.42 },
  { x: -0.15, y: 0.48, size: 1.1, dx: 0.1, dy: -0.07, dur: 24000, opacity: 0.32 },
  { x: 0.5, y: 0.62, size: 0.95, dx: -0.08, dy: -0.06, dur: 19000, opacity: 0.3 },
]

function Blob({ color, i, w, h, active }: { color: string; i: number; w: number; h: number; active: boolean }) {
  const b = BLOBS[i]!
  const t = useSharedValue(0)
  useEffect(() => {
    if (!active) {
      cancelAnimation(t)
      return
    }
    t.value = withRepeat(withTiming(1, { duration: b.dur, easing: Easing.inOut(Easing.sin) }), -1, true)
    return () => cancelAnimation(t)
  }, [active, b.dur, t])

  const size = w * b.size
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: t.value * b.dx * w }, { translateY: t.value * b.dy * h }, { scale: 1 + t.value * 0.12 }],
  }))
  const id = `aurora-${i}`
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', left: b.x * w, top: b.y * h, width: size, height: size }, style]}
    >
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={color} stopOpacity={b.opacity} />
            <Stop offset="55%" stopColor={color} stopOpacity={b.opacity * 0.35} />
            <Stop offset="100%" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={size} height={size} fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  )
}

/** Soft, slowly drifting light behind every screen. Pauses when the screen isn't visible. */
export function Aurora({ name = 'pay', base = colors.canvas }: { name?: AuroraName; base?: string }) {
  const { width, height } = useWindowDimensions()
  const focused = useIsFocused()
  const palette = auroras[name]
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: base, overflow: 'hidden' }]}>
      {palette.map((c, i) => (
        <Blob key={`${name}-${i}`} color={c} i={i} w={width} h={height} active={focused} />
      ))}
      {/* A whisper of white over the top keeps text crisp. */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(255,255,255,0.18)' }]} />
    </View>
  )
}
