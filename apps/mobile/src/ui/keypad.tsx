import Ionicons from '@expo/vector-icons/Ionicons'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, {
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'

import { feel, haptic } from './feedback'
import { colors, fonts, motion } from './theme'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back']

function Key({ k, onKey, onClear }: { k: string; onKey: (k: string) => void; onClear?: () => void }) {
  const p = useSharedValue(0)
  const ripple = useSharedValue(0)
  const keyStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(p.value, [0, 1], [1, 0.96]) }],
    backgroundColor: interpolateColor(p.value, [0, 1], ['#FFFFFF', '#EFEFEC']),
  }))
  const rippleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(ripple.value, [0, 0.2, 1], [0, 0.35, 0]),
    transform: [{ scale: interpolate(ripple.value, [0, 1], [0.3, 1.6]) }],
  }))
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={k === 'back' ? 'Delete' : k === '.' ? 'Decimal point' : k}
      onPressIn={() => {
        p.set(withSpring(1, motion.spring))
        ripple.set(0)
        ripple.set(withTiming(1, { duration: 420 }))
      }}
      onPressOut={() => {
        p.set(withSpring(0, motion.springBouncy))
      }}
      onPress={() => {
        feel.tap()
        onKey(k)
      }}
      onLongPress={
        k === 'back' && onClear
          ? () => {
              haptic('medium')
              onClear()
            }
          : undefined
      }
      style={s.cell}
    >
      <Animated.View style={[s.key, keyStyle]}>
        <Animated.View style={[s.ripple, rippleStyle]} />
        {k === 'back' ? (
          <Ionicons name="backspace-outline" size={26} color={colors.text} />
        ) : (
          <Text style={s.text}>{k}</Text>
        )}
      </Animated.View>
    </Pressable>
  )
}

export function Keypad({ onKey, onClear }: { onKey: (key: string) => void; onClear?: () => void }) {
  return (
    <View style={s.grid}>
      {KEYS.map((k) => (
        <Key key={k} k={k} onKey={onKey} onClear={onClear} />
      ))}
    </View>
  )
}

/** Pops the hero amount when the keypad rejects a key (too long / too many decimals). */
export function useNudge() {
  const v = useSharedValue(0)
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: v.value }] }))
  const nudge = () => {
    haptic('warning')
    v.set(
      withSequence(withTiming(-8, { duration: 45 }), withTiming(8, { duration: 60 }), withTiming(0, { duration: 45 })),
    )
  }
  return { style, nudge }
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  cell: { width: '31.5%' },
  key: {
    height: 60,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: colors.hairline,
  },
  ripple: { position: 'absolute', width: 90, height: 90, borderRadius: 45, backgroundColor: colors.ink, opacity: 0 },
  text: { fontFamily: fonts.regular, fontSize: 26, color: colors.text },
})
