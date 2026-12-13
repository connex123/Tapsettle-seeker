import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import * as Clipboard from 'expo-clipboard'
import Constants from 'expo-constants'
import { router } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { Linking, Text, View } from 'react-native'

import { api } from '@/lib/api'
import { SUPPORTED_FIATS, type FiatCode } from '@/lib/constants'
import { FIAT_FLAGS, shortAddress } from '@/lib/format'
import { updateSettings, useSettings } from '@/state/settings'
import {
  connectWallet,
  disconnectWallet,
  enterDemo,
  leaveDemo,
  switchCluster,
  useWallet,
  verifySeeker,
  walletErrorMessage,
} from '@/state/wallet'
import { feel } from '@/ui/feedback'
import {
  Avatar,
  Banner,
  Button,
  Chip,
  Glass,
  IconBubble,
  InkCard,
  ListItem,
  NetworkPill,
  Pill,
  Row,
  Screen,
  Segmented,
  SectionLabel,
  SgtBadge,
  Switch,
  T,
  Title,
} from '@/ui/kit'
import { ConnectWalletButton } from '@/ui/connect-button'
import { Logo } from '@/ui/logo'
import { PressableScale, Reveal, Enter } from '@/ui/motion'
import { colors, fonts, space } from '@/ui/theme'

const SITE = 'https://connex123.github.io/Tapsettle-seeker/'

function Group({ label, children, i }: { label: string; children: ReactNode; i: number }) {
  return (
    <Reveal i={i} style={{ gap: space.sm }}>
      <SectionLabel>{label}</SectionLabel>
      <Glass padding={space.md} style={{ paddingVertical: space.xs }}>
        {children}
      </Glass>
    </Reveal>
  )
}

function Sep() {
  return <View style={{ height: 1, backgroundColor: colors.hairline, marginLeft: 48 }} />
}

function CopyAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <PressableScale
      onPress={async () => {
        await Clipboard.setStringAsync(address)
        feel.select()
        setCopied(true)
        setTimeout(() => setCopied(false), 1400)
      }}
      accessibilityRole="button"
      accessibilityLabel="Copy wallet address"
    >
      <Row
        gap={6}
        style={{
          alignSelf: 'flex-start',
          paddingHorizontal: 10,
          paddingVertical: 5,
          borderRadius: 99,
          backgroundColor: 'rgba(255,255,255,0.1)',
          borderWidth: 1,
          borderColor: 'rgba(255,255,255,0.12)',
        }}
      >
        <Text style={{ fontFamily: fonts.medium, fontSize: 12.5, color: colors.onInkMuted }}>
          {shortAddress(address)}
        </Text>
        {copied ? (
          <Enter variant="zoom">
            <Ionicons name="checkmark" size={13} color="#FFFFFF" />
          </Enter>
        ) : (
          <Ionicons name="copy-outline" size={13} color={colors.onInkMuted} />
        )}
      </Row>
    </PressableScale>
  )
}

export default function Profile() {
  const settings = useSettings()
  const wallet = useWallet()
  const [message, setMessage] = useState<{ tone: 'red' | 'profit' | 'amber'; text: string; connect?: boolean } | null>(
    null,
  )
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
      if (m) setMessage({ tone: 'red', text: m, connect: true })
    }
  }

  const disconnect = async () => {
    setMessage(null)
    await disconnectWallet()
    feel.select()
  }

  const verify = async () => {
    setVerifying(true)
    setMessage(null)
    try {
      const r = await verifySeeker()
      if (r.sgt.verified) feel.paid()
      setMessage(
        r.sgt.verified
          ? { tone: 'profit', text: r.badge ?? 'Verified Seeker' }
          : {
              tone: 'profit',
              text:
                wallet.seekerWallet === 'certified'
                  ? 'Wallet verified. This wallet holds no Seeker Genesis Token, so no Seeker badge.'
                  : 'Wallet verified: you proved this wallet is yours. The Seeker badge and 0% fee are for Seeker phones only.',
            },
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
  const name = identity.data?.skr ?? (wallet.address ? shortAddress(wallet.address) : '')

  return (
    <Screen tabbed aurora="profile">
      <Reveal i={0}>
        <Title sub="Account" right={<NetworkPill demo={settings.demo} cluster={settings.cluster} />}>
          Profile
        </Title>
      </Reveal>

      <Reveal i={1}>
        {wallet.address ? (
          <InkCard>
            <Row style={{ alignItems: 'center' }}>
              <View>
                <Avatar name={name.replace(/^[^a-z0-9]+/i, '') || 'T'} seed={wallet.address} size={60} />
                {sgt?.verified ? (
                  <View
                    style={{
                      position: 'absolute',
                      right: -2,
                      bottom: -2,
                      width: 22,
                      height: 22,
                      borderRadius: 11,
                      backgroundColor: colors.profit,
                      borderWidth: 2,
                      borderColor: colors.ink,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons name="checkmark" size={12} color="#fff" />
                  </View>
                ) : null}
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <Text
                  numberOfLines={1}
                  style={{ fontFamily: fonts.display, fontSize: 22, color: '#fff', letterSpacing: -0.5 }}
                >
                  {name}
                </Text>
                <Row gap={8}>
                  <CopyAddress address={wallet.address} />
                  <PressableScale
                    onPress={disconnect}
                    accessibilityRole="button"
                    accessibilityLabel="Disconnect wallet"
                  >
                    <Text
                      style={{
                        fontFamily: fonts.medium,
                        fontSize: 12.5,
                        color: colors.onInkMuted,
                        paddingHorizontal: 8,
                        paddingVertical: 5,
                      }}
                    >
                      Disconnect
                    </Text>
                  </PressableScale>
                </Row>
              </View>
            </Row>
            {sgt?.verified ? (
              <View style={{ gap: space.sm }}>
                <SgtBadge {...sgt} />
                <Pill tone="profit" icon="ribbon-outline" solid>
                  Verified Seeker Merchant · 0% fee
                </Pill>
              </View>
            ) : settings.verifiedAddress === wallet.address ? (
              <Pill tone="profit" icon="shield-checkmark" solid>
                Wallet verified
              </Pill>
            ) : (
              <Button
                variant="secondary"
                size="md"
                icon="shield-checkmark-outline"
                loading={verifying}
                onPress={verify}
              >
                {wallet.seekerWallet === 'certified' ? 'Verify my Seeker' : 'Verify wallet'}
              </Button>
            )}
          </InkCard>
        ) : (
          <Glass strong padding={space.xl}>
            <View style={{ alignItems: 'center', gap: space.sm }}>
              <Logo size={64} />
              <T variant="h2" center>
                Connect your wallet
              </T>
              <T variant="small" center>
                Your Seeker’s built-in wallet, or Phantom, Solflare or any Solana wallet on this phone.
              </T>
            </View>
            <ConnectWalletButton disabled={wallet.busy} onPress={() => void connect()} />
          </Glass>
        )}
      </Reveal>

      {message && !(message.connect && wallet.address) ? (
        <Banner
          tone={message.tone}
          icon={message.tone === 'profit' ? 'checkmark-circle' : 'alert-circle'}
          title={message.text}
        />
      ) : null}

      <Group label="Getting paid" i={2}>
        <View style={{ gap: space.sm, paddingVertical: space.md }}>
          <Row>
            <IconBubble icon="wallet" tone="brand" size={36} />
            <View style={{ flex: 1 }}>
              <T variant="label">Settle in</T>
              <T variant="small">
                {settings.cluster === 'devnet'
                  ? 'Devnet charges always settle in test USDC'
                  : 'What lands in your wallet when you’re paid'}
              </T>
            </View>
          </Row>
          {settings.cluster === 'devnet' ? null : (
            <Segmented
              value={settings.settlementAsset}
              onChange={(v) => updateSettings({ settlementAsset: v })}
              options={[
                { value: 'USDC', label: 'USDC', icon: 'logo-usd' },
                { value: 'SKR', label: 'SKR', icon: 'phone-portrait-outline' },
              ]}
            />
          )}
        </View>
        <Sep />
        <View style={{ gap: space.sm, paddingVertical: space.md }}>
          <Row>
            <IconBubble icon="globe-outline" tone="blue" size={36} />
            <View style={{ flex: 1 }}>
              <T variant="label">Your currency</T>
              <T variant="small">Used when you charge and pay</T>
            </View>
          </Row>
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
        </View>
      </Group>

      <Group label="Network" i={3}>
        <ListItem
          icon="flask"
          tone="amber"
          title="Demo mode"
          subtitle={
            wallet.address
              ? 'Sample wallet on devnet. Turning it on disconnects your wallet.'
              : 'Sample wallet on devnet. Live prices, no real funds.'
          }
          right={
            <Switch
              tone="amber"
              label="Demo mode"
              value={settings.demo}
              onValueChange={(v) => {
                setMessage(null)
                void (v ? enterDemo() : leaveDemo())
              }}
            />
          }
        />
        <Sep />
        <View style={{ gap: space.sm, paddingVertical: space.md }}>
          <Row>
            <IconBubble icon="git-network-outline" tone="teal" size={36} />
            <View style={{ flex: 1 }}>
              <T variant="label">Solana cluster</T>
              <T variant="small">Devnet is Solana’s test network: no real money</T>
            </View>
          </Row>
          <Segmented
            value={settings.cluster}
            onChange={(v) => {
              setMessage(null)
              void switchCluster(v).then((r) => {
                if (r === 'reconnect')
                  setMessage({
                    tone: 'amber',
                    text: `Your wallet connects one network at a time. Connect it again to use it on ${v === 'devnet' ? 'Devnet' : 'Mainnet'}.`,
                    connect: true,
                  })
              })
            }}
            options={[
              { value: 'mainnet', label: 'Mainnet', icon: 'planet-outline' },
              { value: 'devnet', label: 'Devnet', icon: 'construct-outline' },
            ]}
          />
        </View>
      </Group>

      <Group label="Feel" i={4}>
        <ListItem
          icon="musical-notes"
          tone="brand"
          title="Sounds"
          subtitle="Taps, scans and the payment chime"
          right={
            <Switch
              label="Sounds"
              value={settings.sounds}
              onValueChange={(v) => {
                updateSettings({ sounds: v })
                if (v) feel.select()
              }}
            />
          }
        />
        <Sep />
        <ListItem
          icon="pulse"
          tone="blue"
          title="Haptics"
          subtitle="Gentle vibrations on key moments"
          right={
            <Switch
              tone="blue"
              label="Haptics"
              value={settings.haptics}
              onValueChange={(v) => {
                updateSettings({ haptics: v })
                if (v) feel.select()
              }}
            />
          }
        />
      </Group>

      <Group label="More" i={5}>
        <ListItem
          icon="sparkles"
          tone="teal"
          title="Wallet clean-up"
          subtitle="Recover SOL trapped in old token accounts"
          onPress={() => router.push('/recover')}
        />
        <Sep />
        <ListItem
          icon="play-circle"
          tone="brand"
          title="Replay the intro"
          onPress={() => {
            updateSettings({ onboarded: false })
            router.replace('/onboarding')
          }}
        />
        <Sep />
        <ListItem
          icon="information-circle"
          tone="neutral"
          title="About TapSettle"
          subtitle={`Version ${Constants.expoConfig?.version ?? '1.0.0'}`}
          onPress={() => Linking.openURL(SITE)}
        />
        {wallet.address ? (
          <>
            <Sep />
            <ListItem icon="log-out-outline" danger title="Disconnect wallet" onPress={() => void disconnect()} />
          </>
        ) : null}
      </Group>

      <Reveal i={6}>
        <View style={{ alignItems: 'center', gap: 4, paddingTop: space.sm }}>
          <Logo size={28} />
          <T variant="small">TapSettle · made for Seeker</T>
        </View>
      </Reveal>
    </Screen>
  )
}
