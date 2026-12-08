import { router } from 'expo-router'
import { useState } from 'react'
import { ScrollView, View } from 'react-native'

import { DEMO_MERCHANT } from '@/demo/fixtures'
import { useFx } from '@/data/hooks'
import { ChargeView } from '@/features/receive/charge-view'
import { api, ApiError, type IntentView } from '@/lib/api'
import { SUPPORTED_FIATS } from '@/lib/constants'
import { FIAT_FLAGS, formatFiat, formatToken, keypadInput } from '@/lib/format'
import { ensureNotificationPermission } from '@/lib/notify'
import { updateSettings, useSettings } from '@/state/settings'
import { connectWallet, useWallet, walletErrorMessage } from '@/state/wallet'
import { Attribution, Banner, Button, Chip, Pill, Row, Screen, Segmented, T, Title } from '@/ui/kit'
import { Keypad } from '@/ui/keypad'
import { space } from '@/ui/theme'

export default function Receive() {
  const settings = useSettings()
  const wallet = useWallet()
  const [amount, setAmount] = useState('0')
  const [intent, setIntent] = useState<IntentView | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fx = useFx(settings.fiat)

  const asset = settings.cluster === 'devnet' ? 'USDC' : settings.settlementAsset
  const merchant = wallet.address ?? (settings.demo ? DEMO_MERCHANT : null)
  const value = Number(amount)
  const tokenPreview = fx.data && value > 0 ? value / fx.data.prices[asset] : null

  const charge = async () => {
    setError(null)
    setBusy(true)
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
      })
      setIntent(created)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : (walletErrorMessage(e) ?? null))
    } finally {
      setBusy(false)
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
        onSimulatePayer={(uri) => router.push({ pathname: '/checkout', params: { uri } })}
      />
    )
  }

  return (
    <Screen footer={<Attribution />}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Title>Receive</Title>
        {settings.demo ? (
          <Pill tone="amber">Demo · devnet</Pill>
        ) : settings.cluster === 'devnet' ? (
          <Pill tone="amber">Devnet</Pill>
        ) : null}
      </Row>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
        {SUPPORTED_FIATS.map((f) => (
          <Chip
            key={f}
            label={`${FIAT_FLAGS[f]} ${f}`}
            active={settings.fiat === f}
            onPress={() => updateSettings({ fiat: f })}
          />
        ))}
      </ScrollView>

      <View style={{ alignItems: 'center', gap: space.xs, paddingVertical: space.md }}>
        <T variant="hero" numberOfLines={1}>
          {formatFiat(value, settings.fiat, { compact: true })}
          {amount.endsWith('.') ? '.' : ''}
        </T>
        <T variant="muted">
          {tokenPreview !== null
            ? `They pay with any token · you get ${formatToken(tokenPreview, asset)}`
            : 'Enter the amount to charge'}
        </T>
      </View>

      {settings.cluster === 'mainnet' ? (
        <Segmented
          value={settings.settlementAsset}
          onChange={(v) => updateSettings({ settlementAsset: v })}
          options={[
            { value: 'USDC', label: 'Get USDC' },
            { value: 'SKR', label: 'Get SKR' },
          ]}
        />
      ) : null}

      <Keypad onKey={(k) => setAmount((a) => keypadInput(a, k))} />
      {error ? <Banner tone="red" icon="alert-circle" title="Couldn’t create the charge" body={error} /> : null}
      <Button icon="qr-code" disabled={!(value > 0)} loading={busy} onPress={charge}>
        {value > 0 ? `Charge ${formatFiat(value, settings.fiat, { compact: true })}` : 'Charge'}
      </Button>
      {!merchant ? (
        <T variant="small" style={{ textAlign: 'center' }}>
          You’ll connect your wallet to receive the payment.
        </T>
      ) : null}
    </Screen>
  )
}
