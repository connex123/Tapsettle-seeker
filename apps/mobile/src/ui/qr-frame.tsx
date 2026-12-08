import { LinearGradient } from 'expo-linear-gradient'
import { useEffect, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'

import { colors } from './theme'

/**
 * A white tile with a band of light travelling around its edge — the charge is live.
 * Dims and stops when `active` is false (expired / paid).
 */
export function QrFrame({ children, size, active = true }: { children: ReactNode; size: number; active?: boolean }) {
  const spin = useSharedValue(0)
  const breathe = useSharedValue(0)
  useEffect(() => {
    if (!active) {
      cancelAnimation(spin)
      cancelAnimation(breathe)
      return
    }
    spin.value = withRepeat(withTiming(1, { duration: 3600, easing: Easing.linear }), -1, false)
    breathe.value = withRepeat(withTiming(1, { duration: 2200, easing: Easing.inOut(Easing.sin) }), -1, true)
    return () => {
      cancelAnimation(spin)
      cancelAnimation(breathe)
    }
  }, [active, spin, breathe])

  const outer = size + 28
  const diag = outer * 1.5
  const rot = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value * 360}deg` }] }))
  const glow = useAnimatedStyle(() => ({ opacity: active ? interpolate(breathe.value, [0, 1], [0.35, 0.7]) : 0 }))

  return (
    <View style={{ width: outer, height: outer, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { borderRadius: 34, boxShadow: '0px 0px 36px rgba(91,77,255,0.55)', backgroundColor: 'transparent' },
          glow,
        ]}
      />
      <View
        style={{
          width: outer,
          height: outer,
          borderRadius: 32,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'rgba(255,255,255,0.6)',
        }}
      >
        {active ? (
          <Animated.View style={[{ position: 'absolute', width: diag, height: diag }, rot]}>
            <LinearGradient
              colors={[
                'rgba(91,77,255,0)',
                'rgba(91,77,255,0)',
                colors.brand,
                colors.cyan,
                'rgba(34,195,238,0)',
                'rgba(34,195,238,0)',
              ]}
              locations={[0, 0.3, 0.46, 0.54, 0.7, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        ) : null}
        <View
          style={{
            width: outer - 6,
            height: outer - 6,
            borderRadius: 29,
            backgroundColor: '#fff',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: active ? 1 : 0.35,
          }}
        >
          {children}
        </View>
      </View>
    </View>
  )
}
