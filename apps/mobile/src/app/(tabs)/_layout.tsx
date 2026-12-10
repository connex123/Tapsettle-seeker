import { Redirect, router } from 'expo-router'
import { useEffect } from 'react'
import { Tabs } from 'expo-router/js-tabs'

import { $settings, updateSettings, useSettings } from '@/state/settings'
import { useWallet } from '@/state/wallet'
import { api } from '@/lib/api'
import { loadReclaimOptions, planRecoverSafe } from '@/features/checkout/engine'
import { GlassTabBar } from '@/ui/tabbar'

export default function TabsLayout() {
  const { onboarded } = useSettings()
  const { address } = useWallet()

  // A1: right after a wallet connects for the first time, show what's trapped in it.
  useEffect(() => {
    const s = $settings.get()
    if (!address || s.demo || s.recoverPromptedFor.includes(address)) return
    updateSettings({ recoverPromptedFor: [...s.recoverPromptedFor, address].slice(-20) })
    void (async () => {
      try {
        const fx = await api.fx(s.fiat)
        const scan = await loadReclaimOptions({
          owner: address,
          cluster: s.cluster,
          demo: false,
          solUsd: fx.pricesUsd.SOL,
        })
        const plan = planRecoverSafe(scan.options)
        if ((Number(plan.netLamports) / 1e9) * fx.pricesUsd.SOL >= 0.05) router.push('/recover')
      } catch {
        // best effort
      }
    })()
  }, [address])

  if (!onboarded) return <Redirect href="/onboarding" />
  return (
    <Tabs
      tabBar={(props) => <GlassTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: 'transparent' },
        tabBarHideOnKeyboard: true,
        animation: 'shift',
      }}
    >
      <Tabs.Screen name="pay" options={{ title: 'Pay' }} />
      <Tabs.Screen name="receive" options={{ title: 'Receive' }} />
      <Tabs.Screen name="wallet" options={{ title: 'Wallet' }} />
      <Tabs.Screen name="receipts" options={{ title: 'Receipts' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  )
}
