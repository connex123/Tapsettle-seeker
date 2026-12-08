import Ionicons from '@expo/vector-icons/Ionicons'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { useEffect, useRef, useState } from 'react'
import { Linking, Share, View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'

import { useCountdown, useIntentStream } from '@/data/hooks'
import { api, type IntentView } from '@/lib/api'
import { explorerTx, formatToken, shortAddress } from '@/lib/format'
import { notify } from '@/lib/notify'
import { addReceipt } from '@/state/receipts'
import { Attribution, Banner, Button, Card, Pill, Row, Screen, SgtBadge, T } from '@/ui/kit'
import { Ring } from '@/ui/ring'
import { colors, space } from '@/ui/theme'

export function ChargeView({
  initial,
  demo,
  onDone,
  onSimulatePayer,
}: {
  initial: IntentView
  demo: boolean
  onDone: () => void
  onSimulatePayer: (uri: string) => void
}) {
  const { intent, setIntent, connected } = useIntentStream(initial)
  const [copied, setCopied] = useState(false)
  const seconds = useCountdown(intent?.quoteExpiresAt)
  const recorded = useRef(false)

  // Keep the price lock fresh while the QR is on screen (30 s, refreshed by the backend).
  useEffect(() => {
    if (!intent || intent.status !== 'open' || seconds > 0) return
    api
      .refreshIntent(intent.intentId)
      .then(setIntent)
      .catch(() => undefined)
  }, [seconds, intent, setIntent])

  useEffect(() => {
    if (intent?.status !== 'paid' || recorded.current) return
    recorded.current = true
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    void notify(`Paid ✓ ${intent.fiatDisplay}`, `${formatToken(intent.tokenAmount, intent.settlementAsset)} received`)
    addReceipt({
      kind: 'received',
      at: intent.paidAt ?? Date.now(),
      cluster: intent.cluster,
      demo: !!intent.demo,
      fiat: intent.fiat,
      fiatAmount: intent.fiatAmount,
      counterparty: intent.payer ? shortAddress(intent.payer) : null,
      tokenLabel: formatToken(intent.tokenAmount, intent.settlementAsset),
      signature: intent.signature?.startsWith('demo-') ? null : intent.signature,
      recoveredLamports: '0',
      profitUsedUsd: null,
      profitToken: null,
    })
  }, [intent])

  if (!intent) return null

  if (intent.status === 'paid') {
    return (
      <Screen scroll={false}>
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            gap: space.lg,
            backgroundColor: colors.profitSoft,
            borderRadius: 28,
            padding: space.xl,
          }}
        >
          <View
            style={{
              width: 120,
              height: 120,
              borderRadius: 60,
              backgroundColor: colors.profit,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="checkmark" size={72} color="#fff" />
          </View>
          <T variant="hero">Paid</T>
          <T variant="h2">{intent.fiatDisplay}</T>
          <T variant="muted">{formatToken(intent.tokenAmount, intent.settlementAsset)} received · verified on-chain</T>
          {intent.demo ? <Pill tone="amber">Demo payment</Pill> : null}
          {intent.signature && !intent.signature.startsWith('demo-') ? (
            <Button
              variant="ghost"
              icon="open-outline"
              onPress={() => Linking.openURL(explorerTx(intent.signature!, intent.cluster))}
            >
              View on Solscan
            </Button>
          ) : null}
        </View>
        <View style={{ padding: space.lg }}>
          <Button onPress={onDone}>New charge</Button>
        </View>
      </Screen>
    )
  }

  const expired = intent.status === 'expired'
  return (
    <Screen footer={<Attribution />}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ gap: 4, flex: 1 }}>
          <T variant="h3">{intent.label}</T>
          <SgtBadge {...intent.merchant.sgt} />
        </View>
        {demo || intent.demo ? <Pill tone="amber">Demo · devnet</Pill> : null}
      </Row>

      <Card style={{ alignItems: 'center', gap: space.lg, paddingVertical: space.xl }}>
        <T variant="hero">{intent.fiatDisplay}</T>
        <View style={{ padding: space.md, backgroundColor: '#fff', borderRadius: 16, opacity: expired ? 0.2 : 1 }}>
          <QRCode value={intent.uri} size={240} ecl="M" quietZone={12} color={colors.text} backgroundColor="#fff" />
        </View>
        <Row>
          <Ring seconds={seconds} total={30} />
          <View style={{ gap: 2 }}>
            <T variant="label">{formatToken(intent.tokenAmount, intent.settlementAsset)}</T>
            <T variant="small">
              {intent.status === 'pending' ? 'Payment detected — confirming…' : 'Live rate, refreshes every 30 s'}
            </T>
          </View>
        </Row>
        {intent.merchant.sgt.verified ? (
          <Pill tone="profit" icon="ribbon-outline">
            Verified Seeker Merchant · 0% Fee
          </Pill>
        ) : null}
      </Card>

      {expired ? (
        <Banner
          tone="amber"
          icon="time-outline"
          title="This charge expired"
          body="Start a new one to get a fresh code."
        />
      ) : null}
      {!connected && !expired ? (
        <T variant="small" style={{ textAlign: 'center' }}>
          Reconnecting to live status…
        </T>
      ) : null}

      <Row>
        <View style={{ flex: 1 }}>
          <Button
            variant="secondary"
            icon={copied ? 'checkmark' : 'copy-outline'}
            onPress={async () => {
              await Clipboard.setStringAsync(intent.uri)
              setCopied(true)
            }}
          >
            {copied ? 'Copied' : 'Copy link'}
          </Button>
        </View>
        <View style={{ flex: 1 }}>
          <Button variant="secondary" icon="share-outline" onPress={() => Share.share({ message: intent.uri })}>
            Share
          </Button>
        </View>
      </Row>
      {intent.demo ? (
        <Button tone="teal" icon="phone-portrait-outline" onPress={() => onSimulatePayer(intent.uri)}>
          Simulate payer on this phone
        </Button>
      ) : null}
      <Button variant="ghost" onPress={onDone}>
        Cancel
      </Button>
    </Screen>
  )
}
