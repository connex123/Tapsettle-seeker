import Ionicons from '@expo/vector-icons/Ionicons'
import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'

import { DEMO_MERCHANT } from '@/demo/fixtures'
import { api } from '@/lib/api'
import { $settings, setDemo, updateSettings } from '@/state/settings'
import { Banner, Button, Card, Row, Screen, T } from '@/ui/kit'
import { colors, space, toneColors, type Tone } from '@/ui/theme'

const CARDS: { tone: Tone; icon: 'trending-up' | 'layers' | 'globe-outline'; title: string; body: string }[] = [
  {
    tone: 'profit',
    icon: 'trending-up',
    title: 'Pay with your profits',
    body: 'TapSettle suggests the tokens you’re up on, checked for scams with CoinGecko.',
  },
  {
    tone: 'teal',
    icon: 'layers',
    title: 'A little short? Covered.',
    body: 'We find SOL trapped in old token accounts and dust, and use it to cover the gap — safely.',
  },
  {
    tone: 'blue',
    icon: 'globe-outline',
    title: 'Get paid in your currency',
    body: 'Charge ₦, €, $, £ or ₱. You receive exactly that amount in USDC or SKR.',
  },
]

export default function Onboarding() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const finish = () => {
    updateSettings({ onboarded: true })
    router.replace('/pay')
  }

  /** Demo Mode + devnet, then straight into a pre-filled sample bill. */
  const tryDemo = async () => {
    setBusy(true)
    setError(null)
    setDemo(true)
    updateSettings({ onboarded: true })
    try {
      const fiat = $settings.get().fiat
      const sample = {
        USD: '12.50',
        EUR: '11.50',
        GBP: '9.80',
        NGN: '15000',
        PHP: '650',
        BRL: '62',
        CAD: '17',
        AUD: '19',
      }[fiat]
      const intent = await api.createIntent({
        merchant: DEMO_MERCHANT,
        settlementAsset: 'USDC',
        fiat,
        fiatAmount: sample,
        label: 'Ada’s Kitchen (demo)',
        cluster: 'devnet',
        demo: true,
      })
      router.replace('/pay')
      router.push({ pathname: '/checkout', params: { uri: intent.uri } })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the demo')
      setBusy(false)
    }
  }

  return (
    <Screen>
      <View style={{ paddingTop: space.xl, gap: space.sm }}>
        <Row gap={space.sm}>
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              backgroundColor: colors.text,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="flash" size={22} color="#fff" />
          </View>
          <T variant="h2">TapSettle</T>
        </Row>
        <T variant="hero" style={{ fontSize: 34, lineHeight: 40 }}>
          Tap or scan to pay with any token.
        </T>
      </View>
      {CARDS.map((c) => (
        <Card key={c.title}>
          <Row style={{ alignItems: 'flex-start' }}>
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 14,
                backgroundColor: toneColors[c.tone].bg,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name={c.icon} size={22} color={toneColors[c.tone].solid} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <T variant="h3">{c.title}</T>
              <T variant="muted">{c.body}</T>
            </View>
          </Row>
        </Card>
      ))}
      {error ? <Banner tone="red" icon="alert-circle" title="Demo unavailable" body={error} /> : null}
      <Button icon="play" loading={busy} onPress={tryDemo} tone="teal">
        Try the demo
      </Button>
      <T variant="small" style={{ textAlign: 'center' }}>
        Demo runs on devnet with a sample wallet. Prices are live. No real funds move.
      </T>
      <Pressable onPress={finish} style={{ alignSelf: 'center', padding: space.md }} accessibilityRole="button">
        <Text style={{ fontSize: 16, fontWeight: '600', color: colors.textSecondary }}>Skip — use my wallet</Text>
      </Pressable>
    </Screen>
  )
}
