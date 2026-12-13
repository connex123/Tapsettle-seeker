import { router } from 'expo-router'
import { useState } from 'react'
import { ScrollView, Text, View } from 'react-native'
import Animated from 'react-native-reanimated'

import { DEMO_MERCHANT } from '@/demo/fixtures'
import { useFx } from '@/data/hooks'
import { ChargeView } from '@/features/receive/charge-view'
import { api, ApiError, type IntentView } from '@/lib/api'
import { SUPPORTED_FIATS } from '@/lib/constants'
import { FIAT_FLAGS, formatFiat, formatToken, keypadInput } from '@/lib/format'
import { ensureNotificationPermission } from '@/lib/notify'
import { updateSettings, useSettings } from '@/state/settings'
import { connectWallet, useWallet, walletErrorMessage } from '@/state/wallet'
import {
  AnimatedAmount,
  Attribution,
  Banner,
  Button,
  Chip,
  InkCard,
  NetworkPill,
  Row,
  Screen,
  Segmented,
  T,
  Title,
} from '@/ui/kit'
import { Keypad, useNudge } from '@/ui/keypad'
import { PulseDot, Reveal } from '@/ui/motion'
import { colors, fonts, space } from '@/ui/theme'

export default function Receive() {
  const settings = useSettings()
  const wallet = useWallet()
  const [amount, setAmount] = useState('0')
  const [intent, setIntent] = useState<(IntentView & { cancelToken?: string }) | null>(null)
  const [busy, setBusy] = useState<'charge' | 'link' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fx = useFx(settings.fiat)
  const { style: nudgeStyle, nudge } = useNudge()

  const asset = settings.cluster === 'devnet' ? 'USDC' : settings.settlementAsset
  const merchant = wallet.address ?? (settings.demo ? DEMO_MERCHANT : null)
  const value = Number(amount)
  const tokenPreview = fx.data && value > 0 ? value / fx.data.prices[asset] : null

  const press = (k: string) =>
    setAmount((a) => {
      const next = keypadInput(a, k)
      if (next === a && k !== 'back') nudge()
      return next
    })

  /** A QR charge for someone in front of you, or a payment link to send in a message (24 hours). */
  const charge = async (link = false) => {
    setError(null)
    setBusy(link ? 'link' : 'charge')
    try {
      let m = merchant
      if (!m) m = await connectWallet()
      if (!m) return
      void ensureNotificationPermission()
      const created = await api.createIntent({
        merchant: m,
        settlementAsset: asset,
        fiat: settings.fiat,
        fiatAmount: amount.replace(/\.$/, ''),
        cluster: settings.cluster,
        demo: settings.demo && settings.cluster === 'devnet',
        label: settings.demo && !wallet.address ? 'Ada’s Kitchen (demo)' : undefined,
        link,
      })
      setIntent(created)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : (walletErrorMessage(e) ?? null))
    } finally {
      setBusy(null)
    }
  }

  if (intent) {
    return (
      <ChargeView
        initial={intent}
        demo={settings.demo}
        onDone={() => {
          setIntent(null)
          setAmount('0')
        }}
        onLeave={() => {
          // A shared link stays payable after you leave this screen; only Cancel link ends it.
          setIntent(null)
          setAmount('0')
        }}
        onCancel={() => {
          // Expire it on the server too, so nobody can pay an abandoned code. Best effort: if the
          // network is down the request still expires on its own.
          if (intent.cancelToken) void api.cancelIntent(intent.intentId, intent.cancelToken).catch(() => {})
          setIntent(null)
          setAmount('0')
        }}
        onSimulatePayer={(uri) => router.push({ pathname: '/checkout', params: { uri, from: 'charge' } })}
      />
    )
  }

  const display = `${formatFiat(value, settings.fiat, { compact: true })}${amount.endsWith('.') ? '.' : ''}`

  return (
    <Screen tabbed aurora="receive" footer={<Attribution />}>
      <Reveal i={0}>
        <Title sub="Point of sale" right={<NetworkPill demo={settings.demo} cluster={settings.cluster} />}>
          Receive
        </Title>
      </Reveal>

      <Reveal i={1}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: space.sm, paddingHorizontal: 20 }}
          style={{ marginHorizontal: -20 }}
        >
          {SUPPORTED_FIATS.map((f) => (
            <Chip
              key={f}
              label={`${FIAT_FLAGS[f]}  ${f}`}
              active={settings.fiat === f}
              onPress={() => updateSettings({ fiat: f })}
            />
          ))}
        </ScrollView>
      </Reveal>

      <Reveal i={2}>
        <InkCard padding={space.xl}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="overline" style={{ color: colors.onInkFaint }}>
              Amount to charge
            </T>
            <Row gap={6}>
              <PulseDot color={fx.data ? '#5BD68A' : colors.onInkFaint} size={6} />
              <Text style={{ fontFamily: fonts.medium, fontSize: 11.5, color: colors.onInkMuted }}>
                {fx.data ? 'Live rate' : 'Fetching rate…'}
              </Text>
            </Row>
          </Row>
          <Animated.View style={[{ paddingVertical: space.sm, minHeight: 72, justifyContent: 'center' }, nudgeStyle]}>
            <AnimatedAmount value={display} color="#fff" />
          </Animated.View>
          <View style={{ minHeight: 20, alignItems: 'center' }}>
            {tokenPreview !== null ? (
              <Text key={asset} style={{ fontFamily: fonts.medium, fontSize: 14, color: colors.onInkMuted }}>
                {settings.cluster === 'devnet'
                  ? `Devnet: they pay in USDC · you get ${formatToken(tokenPreview, asset)}`
                  : `They pay with SOL or any token · you get exactly ${formatToken(tokenPreview, asset)}`}
              </Text>
            ) : (
              <Text style={{ fontFamily: fonts.medium, fontSize: 14, color: colors.onInkFaint }}>
                Type an amount below
              </Text>
            )}
          </View>
          {settings.cluster === 'mainnet' ? (
            <Segmented
              dark
              value={settings.settlementAsset}
              onChange={(v) => updateSettings({ settlementAsset: v })}
              options={[
                { value: 'USDC', label: 'Get USDC', icon: 'logo-usd' },
                { value: 'SKR', label: 'Get SKR', icon: 'diamond-outline' },
              ]}
            />
          ) : null}
        </InkCard>
      </Reveal>

      <Reveal i={3}>
        <Keypad onKey={press} onClear={() => setAmount('0')} />
      </Reveal>

      {error ? <Banner tone="red" icon="alert-circle" title="Couldn’t create the request" body={error} /> : null}

      <Reveal i={4}>
        <View style={{ gap: space.sm }}>
          <Button
            icon="qr-code"
            disabled={!(value > 0) || busy !== null}
            loading={busy === 'charge'}
            onPress={() => void charge(false)}
          >
            {value > 0 ? `Charge ${formatFiat(value, settings.fiat, { compact: true })}` : 'Enter an amount'}
          </Button>
          <Button
            variant="secondary"
            icon="link-outline"
            disabled={!(value > 0) || busy !== null}
            loading={busy === 'link'}
            onPress={() => void charge(true)}
          >
            Send a payment link
          </Button>
        </View>
        {!merchant ? (
          <T variant="small" center style={{ marginTop: space.sm }}>
            You’ll connect your wallet to receive the payment.
          </T>
        ) : null}
      </Reveal>
    </Screen>
  )
}
