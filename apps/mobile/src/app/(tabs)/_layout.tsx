import Ionicons from '@expo/vector-icons/Ionicons'
import { Redirect, router } from 'expo-router'
import { useEffect } from 'react'
import { Tabs } from 'expo-router/js-tabs'
import type { ComponentProps } from 'react'

import { $settings, updateSettings, useSettings } from '@/state/settings'
import { useWallet } from '@/state/wallet'
import { api } from '@/lib/api'
import { loadReclaimOptions, planRecoverSafe } from '@/features/checkout/engine'
import { colors } from '@/ui/theme'

type Icon = ComponentProps<typeof Ionicons>['name']
const tab = (title: string, icon: Icon, active: Icon) => ({
  title,
  tabBarIcon: ({ color, focused, size }: { color: unknown; focused: boolean; size: number }) => (
    <Ionicons color={color as string} name={focused ? active : icon} size={size} />
  ),
})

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
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.canvas },
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarHideOnKeyboard: true,
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, height: 64, paddingTop: 6 },
      }}
    >
      <Tabs.Screen name="pay" options={tab('Pay', 'scan-outline', 'scan')} />
      <Tabs.Screen name="receive" options={tab('Receive', 'qr-code-outline', 'qr-code')} />
      <Tabs.Screen name="receipts" options={tab('Receipts', 'receipt-outline', 'receipt')} />
      <Tabs.Screen name="profile" options={tab('Profile', 'person-circle-outline', 'person-circle')} />
    </Tabs>
  )
}
