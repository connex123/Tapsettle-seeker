import '../global.css'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Stack } from 'expo-router/stack'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider } from 'react-native-safe-area-context'

import { restoreWallet } from '@/state/wallet'
import { colors } from '@/ui/theme'

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } })

export default function RootLayout() {
  useEffect(() => {
    void restoreWallet()
  }, [])
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <StatusBar style="dark" />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
            <Stack.Screen name="checkout" options={{ presentation: 'card', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="recover" options={{ presentation: 'card', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="charge" />
          </Stack>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}
