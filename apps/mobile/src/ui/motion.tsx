import { LinearGradient } from 'expo-linear-gradient'
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { Pressable, StyleSheet, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'

import { feel } from './feedback'
import { motion } from './theme'

const APressable = Animated.createAnimatedComponent(Pressable)

/** Every tappable surface: springs down on touch, back on release. */
export function PressableScale({
  children,
  style,
  scaleTo = 0.965,
  sound = 'tap',
  onPress,
  disabled,
  ...rest
}: Omit<PressableProps, 'style' | 'children'> & {
  children: ReactNode
  style?: StyleProp<ViewStyle>
  scaleTo?: number
  sound?: 'tap' | 'select' | 'none'
}) {
  const s = useSharedValue(1)
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }))
  return (
    <APressable
      {...rest}
      disabled={disabled}
      onPressIn={(e) => {
        s.set(withSpring(scaleTo, motion.spring))
        rest.onPressIn?.(e)
      }}
      onPressOut={(e) => {
        s.set(withSpring(1, motion.springBouncy))
        rest.onPressOut?.(e)
      }}
      onPress={(e) => {
        if (sound === 'tap') feel.tap()
        else if (sound === 'select') feel.select()
        onPress?.(e)
      }}
      style={[style, a]}
    >
      {children}
    </APressable>
  )
}

export type EnterVariant = 'up' | 'fade' | 'zoom' | 'slide'

/**
 * Entrance animation driven by our own shared value (not Reanimated layout animations,
 * which can freeze a view invisible on the new architecture if the screen re-renders or
 * is detached mid-animation). A JS fail-safe forces the final state regardless.
 */
export function Enter({
  delay = 0,
  variant = 'up',
  children,
  style,
  ...rest
}: {
  delay?: number
  variant?: EnterVariant
  children?: ReactNode
  style?: StyleProp<ViewStyle>
} & Omit<ComponentProps<typeof Animated.View>, 'style' | 'children'>) {
  const p = useSharedValue(0)
  useEffect(() => {
    p.set(
      withDelay(delay, withTiming(1, { duration: variant === 'slide' ? 340 : 460, easing: Easing.out(Easing.cubic) })),
    )
    const failSafe = setTimeout(() => p.set(1), delay + 900)
    return () => clearTimeout(failSafe)
  }, [p, delay, variant])
  const a = useAnimatedStyle(() => {
    const v = p.value
    if (variant === 'fade') return { opacity: v }
    if (variant === 'zoom') return { opacity: v, transform: [{ scale: 0.86 + 0.14 * v }] }
    if (variant === 'slide') return { transform: [{ translateY: (1 - v) * 420 }] }
    return { opacity: v, transform: [{ translateY: (1 - v) * 18 }] }
  })
  return (
    <Animated.View {...rest} style={[style, a]}>
      {children}
    </Animated.View>
  )
}

/** Sections float up into place one after another when a screen opens. */
export function Reveal({ i = 0, children, style }: { i?: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Enter delay={60 + i * motion.stagger} style={style}>
      {children}
    </Enter>
  )
}

/** A live indicator: a dot with a ring that breathes outward. */
export function PulseDot({ color, size = 8 }: { color: string; size?: number }) {
  const t = useSharedValue(0)
  useEffect(() => {
    t.set(withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1, false))
    return () => cancelAnimation(t)
  }, [t])
  const ring = useAnimatedStyle(() => ({
    opacity: interpolate(t.value, [0, 1], [0.55, 0]),
    transform: [{ scale: interpolate(t.value, [0, 1], [1, 2.8]) }],
  }))
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={[{ position: 'absolute', width: size, height: size, borderRadius: size, backgroundColor: color }, ring]}
      />
      <View style={{ width: size, height: size, borderRadius: size, backgroundColor: color }} />
    </View>
  )
}

/** Loading placeholder with a light sweep across it. */
export function Skeleton({
  height = 16,
  width = '100%',
  radius = 10,
  style,
}: {
  height?: number
  width?: number | `${number}%`
  radius?: number
  style?: StyleProp<ViewStyle>
}) {
  const t = useSharedValue(0)
  useEffect(() => {
    t.set(withRepeat(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.quad) }), -1, false))
    return () => cancelAnimation(t)
  }, [t])
  const sweep = useAnimatedStyle(() => ({ transform: [{ translateX: interpolate(t.value, [0, 1], [-220, 420]) }] }))
  return (
    <View
      style={[
        { height, width, borderRadius: radius, backgroundColor: 'rgba(15,23,42,0.06)', overflow: 'hidden' },
        style,
      ]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, { width: 200 }, sweep]}>
        <LinearGradient
          colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.75)', 'rgba(255,255,255,0)']}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  )
}

/** Counts a number up (or down) to its new value with an ease-out. */
export function useCountUp(target: number, duration = 900) {
  const [value, setValue] = useState(0)
  const from = useRef(0)
  useEffect(() => {
    const start = Date.now()
    const a = from.current
    let raf = 0
    const step = () => {
      const p = Math.min(1, (Date.now() - start) / duration)
      const eased = 1 - Math.pow(1 - p, 3)
      const v = a + (target - a) * eased
      setValue(v)
      if (p < 1) raf = requestAnimationFrame(step)
      else from.current = target
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, duration])
  return value
}

/** Gentle up-and-down float for illustrations. */
export function Float({
  children,
  amplitude = 6,
  duration = 3200,
  delay = 0,
  style,
}: {
  children: ReactNode
  amplitude?: number
  duration?: number
  delay?: number
  style?: StyleProp<ViewStyle>
}) {
  const t = useSharedValue(0)
  useEffect(() => {
    t.set(withDelay(delay, withRepeat(withTiming(1, { duration, easing: Easing.inOut(Easing.sin) }), -1, true)))
    return () => cancelAnimation(t)
  }, [t, duration, delay])
  const a = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(t.value, [0, 1], [-amplitude, amplitude]) }],
  }))
  return <Animated.View style={[style, a]}>{children}</Animated.View>
}

/** Horizontal shake, for "no" moments (wrong input, blocked code). */
export function useShake() {
  const x = useSharedValue(0)
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }))
  const shake = () => {
    x.set(
      withSequence(
        withTiming(-10, { duration: 50 }),
        withTiming(10, { duration: 70 }),
        withTiming(-7, { duration: 60 }),
        withTiming(5, { duration: 60 }),
        withTiming(0, { duration: 50 }),
      ),
    )
  }
  return { style, shake }
}
