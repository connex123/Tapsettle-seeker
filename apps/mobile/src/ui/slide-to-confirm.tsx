import Ionicons from '@expo/vector-icons/Ionicons'
import { LinearGradient } from 'expo-linear-gradient'
import { useEffect, useState, type ComponentProps } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import { feel, haptic } from './feedback'
import { colors, fonts, gradients, motion, shadows, toneColors, type Tone } from './theme'

const KNOB = 52
const PAD = 5

/**
 * Slide to pay. Deliberate by design: money never moves on an accidental tap.
 * Screen readers get a plain "activate" action instead of the gesture.
 */
export function SlideToConfirm({
  label,
  onConfirm,
  disabled,
  loading,
  tone = 'brand',
  icon = 'arrow-forward',
}: {
  label: string
  onConfirm: () => void
  disabled?: boolean
  loading?: boolean
  tone?: Tone
  icon?: ComponentProps<typeof Ionicons>['name']
}) {
  const [width, setWidth] = useState(0)
  const max = Math.max(0, width - KNOB - PAD * 2)
  const x = useSharedValue(0)
  const hint = useSharedValue(0)
  const passedHalf = useSharedValue(false)
  const grad = (tone === 'brand' ? gradients.brand : toneColors[tone].gradient) as [string, string, ...string[]]

  // Idle hint: the knob nudges right every few seconds.
  useEffect(() => {
    if (disabled || loading) {
      cancelAnimation(hint)
      hint.set(0)
      return
    }
    hint.set(
      withRepeat(
        withSequence(
          withTiming(0, { duration: 2200 }),
          withTiming(1, { duration: 260, easing: Easing.out(Easing.quad) }),
          withSpring(0, motion.springBouncy),
        ),
        -1,
        false,
      ),
    )
    return () => cancelAnimation(hint)
  }, [disabled, loading, hint])

  // Reset when a payment finishes or fails.
  useEffect(() => {
    if (!loading) x.set(withSpring(0, motion.spring))
  }, [loading, x])

  const gesture = usePanGesture({
    enabled: !disabled && !loading && max > 0,
    activeOffsetX: [-6, 6],
    onBegin: () => {
      scheduleOnRN(haptic, 'light')
    },
    onUpdate: (e) => {
      const next = Math.max(0, Math.min(max, e.translationX))
      x.set(next)
      const half = next > max * 0.5
      if (half !== passedHalf.value) {
        passedHalf.set(half)
        if (half) scheduleOnRN(haptic, 'selection')
      }
    },
    onDeactivate: () => {
      if (x.value > max * 0.88) {
        x.set(withTiming(max, { duration: 120 }))
        scheduleOnRN(feel.select)
        scheduleOnRN(onConfirm)
      } else {
        x.set(withSpring(0, motion.springBouncy))
      }
    },
  })

  const knob = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value + hint.value * 14 }],
  }))
  const fill = useAnimatedStyle(() => ({ width: x.value + hint.value * 14 + KNOB + PAD }))
  const labelStyle = useAnimatedStyle(() => ({
    opacity: max ? interpolate(x.value, [0, max * 0.6], [1, 0], 'clamp') : 1,
    transform: [{ translateX: max ? interpolate(x.value, [0, max], [0, 24], 'clamp') : 0 }],
  }))

  return (
    <View
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      accessibilityActions={[{ name: 'activate', label }]}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === 'activate' && !disabled && !loading && onConfirm()}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[s.track, { opacity: disabled ? 0.5 : 1 }, !disabled && { boxShadow: shadows.card }]}
    >
      <LinearGradient
        colors={['rgba(255,255,255,0.85)', 'rgba(255,255,255,0.6)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <Animated.View style={[s.fill, fill]}>
        <LinearGradient colors={grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View style={[s.labelWrap, labelStyle]} pointerEvents="none">
        {loading ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <ActivityIndicator color={colors.brand} />
            <Text style={s.label}>Confirm in your wallet…</Text>
          </View>
        ) : (
          <Text style={s.label}>{label}</Text>
        )}
      </Animated.View>
      <GestureDetector gesture={gesture}>
        <Animated.View style={[s.knob, knob]}>
          <LinearGradient colors={grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <LinearGradient
            colors={['rgba(255,255,255,0.35)', 'rgba(255,255,255,0)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 0.7 }}
            style={StyleSheet.absoluteFill}
          />
          {loading ? <ActivityIndicator color="#fff" /> : <Ionicons name={icon} size={24} color="#fff" />}
        </Animated.View>
      </GestureDetector>
    </View>
  )
}

const s = StyleSheet.create({
  track: {
    height: KNOB + PAD * 2,
    borderRadius: (KNOB + PAD * 2) / 2,
    overflow: 'hidden',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.glassEdge,
  },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 40, overflow: 'hidden', opacity: 0.22 },
  labelWrap: { position: 'absolute', left: KNOB + 20, right: 20, alignItems: 'center' },
  label: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text, letterSpacing: -0.1 },
  knob: {
    position: 'absolute',
    left: PAD,
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: shadows.glow,
  },
})
