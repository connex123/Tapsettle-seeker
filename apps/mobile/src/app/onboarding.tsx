import { router } from 'expo-router'
import { useState } from 'react'
import { Text, useWindowDimensions, View } from 'react-native'
import Animated, {
  Extrapolation,
  FadeIn,
  FadeInDown,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { DEMO_MERCHANT } from '@/demo/fixtures'
import { api } from '@/lib/api'
import { $settings, setDemo, updateSettings } from '@/state/settings'
import { Aurora } from '@/ui/aurora'
import { feel } from '@/ui/feedback'
import { CoverIllustration, CurrencyIllustration, ProfitIllustration } from '@/ui/illustrations'
import { Banner, Button, Row, T } from '@/ui/kit'
import { Logo } from '@/ui/logo'
import { PressableScale } from '@/ui/motion'
import { colors, fonts, space } from '@/ui/theme'

const SLIDES = [
  {
    kicker: 'Pay from profits',
    title: 'Spend your gains,\nkeep your stack.',
    body: 'TapSettle suggests the tokens you’re up on — every one checked for scams with CoinGecko.',
    Art: ProfitIllustration,
  },
  {
    kicker: 'Shortfall Cover',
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

  const onScroll = useAnimatedScrollHandler((e) => {
    x.value = e.contentOffset.x
  })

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
    <View style={{ flex: 1 }}>
      <Aurora name="onboarding" />
      <View style={{ flex: 1, paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.lg }}>
        <Animated.View entering={FadeIn.duration(500)} style={{ paddingHorizontal: 24 }}>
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
        </Animated.View>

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

        <Animated.View
          entering={FadeInDown.delay(250).springify().damping(18)}
          style={{ paddingHorizontal: 24, gap: space.md }}
        >
          <Row gap={6} style={{ justifyContent: 'center', marginBottom: space.sm }}>
            {SLIDES.map((_, i) => (
              <Dot key={i} i={i} x={x} width={width} />
            ))}
          </Row>
          {error ? <Banner tone="red" icon="alert-circle" title="Demo unavailable" body={error} /> : null}
          <Button icon="sparkles" loading={busy} onPress={tryDemo}>
            Try the demo
          </Button>
          <Button variant="secondary" icon="wallet-outline" onPress={finish}>
            Use my wallet
          </Button>
          <T variant="small" center>
            The demo runs on devnet with a sample wallet. Prices are live; no real funds move.
          </T>
        </Animated.View>
      </View>
    </View>
  )
}
