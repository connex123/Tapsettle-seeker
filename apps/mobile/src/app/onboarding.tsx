import { router } from 'expo-router'
import { useState } from 'react'
import { Text, useWindowDimensions, View } from 'react-native'
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { DEMO_MERCHANT } from '@/demo/fixtures'
import { sampleBill } from '@/features/showcase/showcase'
import { api } from '@/lib/api'
import { $settings, updateSettings } from '@/state/settings'
import { connectWallet, enterDemo, useWallet, walletErrorMessage } from '@/state/wallet'
import { Aurora } from '@/ui/aurora'
import { feel } from '@/ui/feedback'
import { CoverIllustration, CurrencyIllustration, ProfitIllustration } from '@/ui/illustrations'
import { Banner, Button, Row, T } from '@/ui/kit'
import { Logo } from '@/ui/logo'
import { PressableScale, Enter } from '@/ui/motion'
import { colors, fonts, space } from '@/ui/theme'

const SLIDES = [
  {
    kicker: 'Pay from profits',
    title: 'Spend your gains,\nkeep your stack.',
    body: 'TapSettle suggests the tokens you’re up on — every one checked for scams with CoinGecko.',
    Art: ProfitIllustration,
  },
  {
    kicker: 'Fee cover',
    title: 'A little short?\nWe’ve got it.',
    body: 'We find SOL trapped in old token accounts and use it to cover the gap — nothing you value is touched.',
    Art: CoverIllustration,
  },
  {
    kicker: 'Get paid anywhere',
    title: 'Charge in your\nown currency.',
    body: 'Charge ₦, €, $, £ or ₱. You receive exactly that amount in USDC or SKR, verified on-chain.',
    Art: CurrencyIllustration,
  },
]

function Slide({ i, x, width }: { i: number; x: SharedValue<number>; width: number }) {
  const s = SLIDES[i]!
  const art = useAnimatedStyle(() => {
    const p = x.value / width - i
    return {
      opacity: interpolate(Math.abs(p), [0, 0.8], [1, 0], Extrapolation.CLAMP),
      transform: [{ translateX: p * -90 }, { scale: interpolate(Math.abs(p), [0, 1], [1, 0.82], Extrapolation.CLAMP) }],
    }
  })
  const copy = useAnimatedStyle(() => {
    const p = x.value / width - i
    return {
      opacity: interpolate(Math.abs(p), [0, 0.6], [1, 0], Extrapolation.CLAMP),
      transform: [{ translateX: p * 40 }],
    }
  })
  return (
    <View style={{ width, paddingHorizontal: 24 }}>
      <Animated.View style={art}>
        <s.Art />
      </Animated.View>
      <Animated.View style={[{ gap: 10, marginTop: space.sm }, copy]}>
        <T variant="overline" style={{ color: colors.brand }}>
          {s.kicker}
        </T>
        <Text
          style={{ fontFamily: fonts.display, fontSize: 34, lineHeight: 40, letterSpacing: -1, color: colors.text }}
        >
          {s.title}
        </Text>
        <T variant="muted" style={{ fontSize: 16, lineHeight: 23 }}>
          {s.body}
        </T>
      </Animated.View>
    </View>
  )
}

function Dot({ i, x, width }: { i: number; x: SharedValue<number>; width: number }) {
  const style = useAnimatedStyle(() => {
    const d = Math.abs(x.value / width - i)
    return {
      width: interpolate(d, [0, 1], [26, 8], Extrapolation.CLAMP),
      opacity: interpolate(d, [0, 1], [1, 0.3], Extrapolation.CLAMP),
    }
  })
  return <Animated.View style={[{ height: 8, borderRadius: 4, backgroundColor: colors.brand }, style]} />
}

export default function Onboarding() {
  const { width } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const x = useSharedValue(0)
  const [page, setPage] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const wallet = useWallet()

  const onScroll = useAnimatedScrollHandler((e) => {
    x.value = e.contentOffset.x
  })

  const finish = () => {
    updateSettings({ onboarded: true })
    router.replace('/pay')
  }

  /** Connect the real wallet here, so "Use my wallet" means it. Cancelling stays on this screen. */
  const connectMine = async () => {
    if (wallet.address) return finish()
    setError(null)
    try {
      if (await connectWallet()) finish()
    } catch (e) {
      const m = walletErrorMessage(e)
      if (m) setError(m)
    }
  }

  /** Demo Mode + devnet, then straight into a pre-filled sample bill. */
  const tryDemo = async () => {
    setBusy(true)
    setError(null)
    await enterDemo()
    updateSettings({ onboarded: true })
    try {
      const fiat = $settings.get().fiat
      const sample = sampleBill(fiat)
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
    <View style={{ flex: 1 }}>
      <Aurora name="onboarding" />
      <View style={{ flex: 1, paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.lg }}>
        <Enter variant="fade" style={{ paddingHorizontal: 24 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row gap={10}>
              <Logo size={38} />
              <Text style={{ fontFamily: fonts.display, fontSize: 21, letterSpacing: -0.5, color: colors.text }}>
                TapSettle
              </Text>
            </Row>
            <PressableScale onPress={finish} accessibilityRole="button" style={{ padding: 8 }}>
              <T variant="label" style={{ color: colors.textSecondary }}>
                Skip
              </T>
            </PressableScale>
          </Row>
        </Enter>

        <Animated.ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={16}
          onMomentumScrollEnd={(e) => {
            const p = Math.round(e.nativeEvent.contentOffset.x / width)
            if (p !== page) {
              setPage(p)
              feel.select()
            }
          }}
          style={{ flexGrow: 0, marginTop: space.lg }}
        >
          {SLIDES.map((_, i) => (
            <Slide key={i} i={i} x={x} width={width} />
          ))}
        </Animated.ScrollView>

        <View style={{ flex: 1 }} />

        <Enter variant="up" delay={250} style={{ paddingHorizontal: 24, gap: space.md }}>
          <Row gap={6} style={{ justifyContent: 'center', marginBottom: space.sm }}>
            {SLIDES.map((_, i) => (
              <Dot key={i} i={i} x={x} width={width} />
            ))}
          </Row>
          {error ? <Banner tone="red" icon="alert-circle" title="Something went wrong" body={error} /> : null}
          <Button icon="sparkles" loading={busy} onPress={tryDemo}>
            Try the demo
          </Button>
          <Button variant="secondary" icon="wallet-outline" loading={wallet.busy} onPress={() => void connectMine()}>
            {wallet.address ? 'Continue with my wallet' : 'Use my wallet'}
          </Button>
          <T variant="small" center>
            {wallet.address
              ? 'The demo uses a sample wallet on devnet, and starting it disconnects your wallet.'
              : 'The demo uses a sample wallet on devnet. SOL and SKR prices are live; no real funds move.'}
          </T>
        </Enter>
      </View>
    </View>
  )
}
