import { SeekerConnectButton } from '@solana-mobile/seeker-connect-react-native'
import { useQuery } from '@tanstack/react-query'
import Constants from 'expo-constants'
import { router } from 'expo-router'
import { useState } from 'react'
import { Linking, Switch, View } from 'react-native'

import { api } from '@/lib/api'
import { SUPPORTED_FIATS, type FiatCode } from '@/lib/constants'
import { FIAT_FLAGS, shortAddress } from '@/lib/format'
import { setDemo, updateSettings, useSettings } from '@/state/settings'
import {
  connectWallet,
  disconnectWallet,
  onClusterChanged,
  useWallet,
  verifySeeker,
  walletErrorMessage,
} from '@/state/wallet'
import {
  Attribution,
  Banner,
  Button,
  Card,
  Chip,
  Divider,
  ListItem,
  Pill,
  Row,
  Screen,
  Segmented,
  SgtBadge,
  T,
  Title,
} from '@/ui/kit'
import { colors, space } from '@/ui/theme'

export default function Profile() {
  const settings = useSettings()
  const wallet = useWallet()
  const [message, setMessage] = useState<{ tone: 'red' | 'profit'; text: string } | null>(null)
  const [verifying, setVerifying] = useState(false)

  const identity = useQuery({
    queryKey: ['reverse', wallet.address],
    enabled: !!wallet.address,
    queryFn: () => api.reverse(wallet.address!),
    staleTime: 5 * 60_000,
  })

  const connect = async () => {
    setMessage(null)
    try {
      await connectWallet()
    } catch (e) {
      const m = walletErrorMessage(e)
      if (m) setMessage({ tone: 'red', text: m })
    }
  }

  const verify = async () => {
    setVerifying(true)
    setMessage(null)
    try {
      const r = await verifySeeker()
      setMessage(
        r.sgt.verified
          ? { tone: 'profit', text: r.badge ?? 'Verified Seeker' }
          : { tone: 'red', text: 'Signed in — no Seeker Genesis Token found in this wallet.' },
      )
      void identity.refetch()
    } catch (e) {
      const m = walletErrorMessage(e)
      if (m) setMessage({ tone: 'red', text: m })
    } finally {
      setVerifying(false)
    }
  }

  const sgt = identity.data?.sgt

  return (
    <Screen footer={<Attribution />}>
      <Title>Profile</Title>

      <Card>
        {wallet.address ? (
          <>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ gap: 4, flex: 1 }}>
                <T variant="h2">{identity.data?.skr ?? shortAddress(wallet.address)}</T>
                {identity.data?.skr ? <T variant="small">{shortAddress(wallet.address)}</T> : null}
              </View>
              {settings.cluster === 'devnet' ? <Pill tone="amber">Devnet</Pill> : null}
            </Row>
            {sgt?.verified ? (
              <View style={{ gap: space.sm }}>
                <SgtBadge {...sgt} />
                <Pill tone="profit" icon="ribbon-outline">
                  Verified Seeker Merchant · 0% Fee
                </Pill>
              </View>
            ) : (
              <Button variant="secondary" icon="shield-checkmark-outline" loading={verifying} onPress={verify}>
                Verify my Seeker
              </Button>
            )}
            <Button variant="ghost" onPress={() => void disconnectWallet()}>
              Disconnect
            </Button>
          </>
        ) : (
          <>
            <T variant="h3">Connect your wallet</T>
            <T variant="muted">Uses your Seeker’s built-in wallet, or any Solana wallet on this phone.</T>
            <SeekerConnectButton enabled={!wallet.busy} onPress={connect} style={{ height: 56 }} theme="light" />
          </>
        )}
      </Card>
      {message ? (
        <Banner
          tone={message.tone}
          icon={message.tone === 'red' ? 'alert-circle' : 'checkmark-circle'}
          title={message.text}
        />
      ) : null}

      <Card>
        <T variant="h3">Get paid in</T>
        <Segmented
          value={settings.settlementAsset}
          onChange={(v) => updateSettings({ settlementAsset: v })}
          options={[
            { value: 'USDC', label: 'USDC (dollar)' },
            { value: 'SKR', label: 'SKR (Seeker)' },
          ]}
        />
        <Divider />
        <T variant="h3">Your currency</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {SUPPORTED_FIATS.map((f: FiatCode) => (
            <Chip
              key={f}
              label={`${FIAT_FLAGS[f]} ${f}`}
              active={settings.fiat === f}
              onPress={() => updateSettings({ fiat: f })}
            />
          ))}
        </View>
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1, gap: 2 }}>
            <T variant="h3">Demo Mode</T>
            <T variant="small">Sample wallet on devnet. Live prices, no real funds.</T>
          </View>
          <Switch
            value={settings.demo}
            onValueChange={(v) => {
              setDemo(v)
              void onClusterChanged()
            }}
            trackColor={{ true: colors.teal, false: colors.border }}
          />
        </Row>
        <Divider />
        <T variant="h3">Network</T>
        <Segmented
          value={settings.cluster}
          onChange={(v) => {
            updateSettings({ cluster: v, demo: v === 'mainnet' ? false : settings.demo })
            void onClusterChanged()
          }}
          options={[
            { value: 'mainnet', label: 'Mainnet' },
            { value: 'devnet', label: 'Devnet' },
          ]}
        />
      </Card>

      <Card style={{ paddingVertical: space.sm }}>
        <ListItem
          title="Wallet clean-up"
          subtitle="Recover SOL trapped in old token accounts"
          onPress={() => router.push('/recover')}
        />
        <ListItem
          title="Replay the intro"
          onPress={() => {
            updateSettings({ onboarded: false })
            router.replace('/onboarding')
          }}
        />
        <ListItem
          title="About TapSettle"
          subtitle={`Version ${Constants.expoConfig?.version ?? '1.0.0'}`}
          onPress={() => Linking.openURL('https://connex123.github.io/tapsettle-seeker')}
        />
      </Card>
    </Screen>
  )
}
