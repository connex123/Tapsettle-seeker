import Ionicons from '@expo/vector-icons/Ionicons'
import type { BottomTabBarProps } from 'expo-router/js-tabs'
import { LinearGradient } from 'expo-linear-gradient'
import { useEffect, useState, type ComponentProps } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { feel } from './feedback'
import { TAB_BAR_HEIGHT, tabBarBottom } from './layout'
import { PressableScale } from './motion'
import { colors, fonts, gradients, motion, shadows } from './theme'

type Icon = ComponentProps<typeof Ionicons>['name']
export const TAB_ICONS: Record<string, [Icon, Icon]> = {
  pay: ['scan-outline', 'scan'],
  receive: ['qr-code-outline', 'qr-code'],
  wallet: ['wallet-outline', 'wallet'],
  receipts: ['receipt-outline', 'receipt'],
  profile: ['person-circle-outline', 'person-circle'],
}

function TabItem({
  label,
  name,
  focused,
  onPress,
  onLongPress,
}: {
  label: string
  name: string
  focused: boolean
  onPress: () => void
  onLongPress: () => void
}) {
  const bounce = useSharedValue(1)
  useEffect(() => {
    if (focused) bounce.value = withSequence(withTiming(0.82, { duration: 90 }), withSpring(1, motion.springBouncy))
  }, [focused, bounce])
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ scale: bounce.value }] }))
  const [off, on] = TAB_ICONS[name] ?? ['ellipse-outline', 'ellipse']
  return (
    <PressableScale
      sound="none"
      scaleTo={0.9}
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      style={s.item}
    >
      <Animated.View style={iconStyle}>
        <Ionicons name={focused ? on : off} size={23} color={focused ? '#fff' : colors.textMuted} />
      </Animated.View>
      <Text style={[s.label, { color: focused ? '#fff' : colors.textMuted }]}>{label}</Text>
    </PressableScale>
  )
}

/** Floating frosted pill with a gradient bubble that springs to the active tab. */
export function GlassTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets()
  const [width, setWidth] = useState(0)
  const count = state.routes.length
  const itemW = width ? (width - 12) / count : 0
  const x = useSharedValue(state.index)
  useEffect(() => {
    x.value = withSpring(state.index, motion.spring)
  }, [state.index, x])
  const bubble = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value * itemW },
      // A little squash while it travels.
      { scaleX: 1 + Math.abs(Math.sin((x.value % 1) * Math.PI)) * 0.12 },
    ],
    opacity: interpolate(itemW, [0, 1], [0, 1]),
  }))

  return (
    <View pointerEvents="box-none" style={[s.wrap, { bottom: tabBarBottom(insets.bottom) }]}>
      <View style={s.bar} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        <LinearGradient
          colors={['rgba(255,255,255,0.92)', 'rgba(255,255,255,0.74)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        {itemW ? (
          <Animated.View style={[s.bubble, { width: itemW }, bubble]}>
            <LinearGradient
              colors={gradients.brand}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={['rgba(255,255,255,0.3)', 'rgba(255,255,255,0)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 0, y: 0.7 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        ) : null}
        {state.routes.map((route, index) => {
          const focused = state.index === index
          const options = descriptors[route.key]?.options
          const label = typeof options?.title === 'string' ? options.title : route.name
          return (
            <TabItem
              key={route.key}
              label={label}
              name={route.name}
              focused={focused}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true })
                if (!focused && !event.defaultPrevented) {
                  feel.select()
                  navigateToTab(route.key)
                }
              }}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
            />
          )
        })}
      </View>
    </View>
  )
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16 },
  bar: {
    flexDirection: 'row',
    height: TAB_BAR_HEIGHT,
    borderRadius: 28,
    padding: 6,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.glassEdge,
    boxShadow: shadows.raised,
  },
  bubble: {
    position: 'absolute',
    top: 6,
    bottom: 6,
    left: 6,
    borderRadius: 22,
    overflow: 'hidden',
    boxShadow: shadows.glow,
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
  label: { fontFamily: fonts.semibold, fontSize: 11.5, letterSpacing: 0.1 },
})
