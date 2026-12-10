import { LinearGradient } from 'expo-linear-gradient'
import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'

const CORNER = 34
const THICK = 4

function Corner({ pos, locked }: { pos: 'tl' | 'tr' | 'bl' | 'br'; locked: SharedValue<number> }) {
  const style = useAnimatedStyle(() => ({
    borderColor: interpolateColor(locked.value, [0, 1], ['#FFFFFF', '#34D399']),
  }))
  const edges = {
    tl: { top: 0, left: 0, borderTopWidth: THICK, borderLeftWidth: THICK, borderTopLeftRadius: 22 },
    tr: { top: 0, right: 0, borderTopWidth: THICK, borderRightWidth: THICK, borderTopRightRadius: 22 },
    bl: { bottom: 0, left: 0, borderBottomWidth: THICK, borderLeftWidth: THICK, borderBottomLeftRadius: 22 },
    br: { bottom: 0, right: 0, borderBottomWidth: THICK, borderRightWidth: THICK, borderBottomRightRadius: 22 },
  }[pos]
  return <Animated.View style={[{ position: 'absolute', width: CORNER, height: CORNER }, edges, style]} />
}

/**
 * Viewfinder overlay: corners breathe while searching, a beam sweeps the frame,
 * and on a hit the corners snap in and turn green.
 */
export function ScannerOverlay({ active, hit }: { active: boolean; hit: number }) {
  const breathe = useSharedValue(0)
  const beam = useSharedValue(0)
  const locked = useSharedValue(0)
  const snap = useSharedValue(1)

  useEffect(() => {
    if (!active) {
      cancelAnimation(breathe)
      cancelAnimation(beam)
      return
    }
    breathe.value = withRepeat(withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.sin) }), -1, true)
    beam.value = withRepeat(withTiming(1, { duration: 2300, easing: Easing.inOut(Easing.quad) }), -1, true)
    return () => {
      cancelAnimation(breathe)
      cancelAnimation(beam)
    }
  }, [active, breathe, beam])

  useEffect(() => {
    if (!hit) return
    snap.value = withSequence(withTiming(0.86, { duration: 140 }), withSpring(1, { damping: 10, stiffness: 240 }))
    locked.value = withSequence(
      withTiming(1, { duration: 120 }),
      withTiming(1, { duration: 900 }),
      withTiming(0, { duration: 300 }),
    )
  }, [hit, snap, locked])

  const frame = useAnimatedStyle(() => ({
    transform: [{ scale: snap.value * interpolate(breathe.value, [0, 1], [1, 1.035]) }],
  }))
  const beamStyle = useAnimatedStyle(() => ({
    top: `${interpolate(beam.value, [0, 1], [4, 90])}%`,
    opacity: active ? interpolate(locked.value, [0, 1], [1, 0]) : 0,
  }))
  const flash = useAnimatedStyle(() => ({ opacity: interpolate(locked.value, [0, 0.2, 1], [0, 0.35, 0]) }))

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {/* Soft vignette so the frame pops against any background. */}
      <LinearGradient
        colors={['rgba(11,18,34,0.55)', 'rgba(11,18,34,0)', 'rgba(11,18,34,0)', 'rgba(11,18,34,0.6)']}
        locations={[0, 0.25, 0.7, 1]}
        style={StyleSheet.absoluteFill}
      />
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#34D399' }, flash]} />
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
        <Animated.View style={[{ width: '64%', aspectRatio: 1 }, frame]}>
          <Corner pos="tl" locked={locked} />
          <Corner pos="tr" locked={locked} />
          <Corner pos="bl" locked={locked} />
          <Corner pos="br" locked={locked} />
          <Animated.View style={[{ position: 'absolute', left: 10, right: 10, height: 3 }, beamStyle]}>
            <LinearGradient
              colors={['rgba(34,195,238,0)', '#22C3EE', '#A78BFA', 'rgba(167,139,250,0)']}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={{ flex: 1, borderRadius: 2, boxShadow: '0px 0px 14px rgba(34,195,238,0.9)' }}
            />
          </Animated.View>
        </Animated.View>
      </View>
    </View>
  )
}
