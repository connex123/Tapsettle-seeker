import Ionicons from '@expo/vector-icons/Ionicons'
import * as Haptics from 'expo-haptics'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import { colors } from './theme'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back']

export function Keypad({ onKey }: { onKey: (key: string) => void }) {
  return (
    <View style={s.grid}>
      {KEYS.map((k) => (
        <Pressable
          key={k}
          accessibilityRole="button"
          accessibilityLabel={k === 'back' ? 'Delete' : k}
          onPress={() => {
            void Haptics.selectionAsync()
            onKey(k)
          }}
          style={({ pressed }) => [s.key, pressed && { backgroundColor: '#E2E8F0' }]}
        >
          {k === 'back' ? (
            <Ionicons name="backspace-outline" size={26} color={colors.text} />
          ) : (
            <Text style={s.text}>{k}</Text>
          )}
        </Pressable>
      ))}
    </View>
  )
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 },
  key: { width: '32%', height: 60, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  text: { fontSize: 28, fontWeight: '500', color: colors.text, fontVariant: ['tabular-nums'] },
})
