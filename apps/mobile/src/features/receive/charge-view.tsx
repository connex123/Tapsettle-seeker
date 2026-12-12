import * as Clipboard from 'expo-clipboard'
import { useEffect, useRef, useState } from 'react'
import { Linking, Share, Text, View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'

import Ionicons from '@expo/vector-icons/Ionicons'

import { useCountdown, useIntentStream } from '@/data/hooks'
import { paymentLink, paymentLinkMessage } from '@/features/links/payment-link'
import { openNfcSettings } from '@/features/pay/nfc'
import { api, type IntentView } from '@/lib/api'
import { explorerTx, formatToken, shortAddress } from '@/lib/format'
import { notify } from '@/lib/notify'
import { addReceipt } from '@/state/receipts'
import { Celebration } from '@/ui/celebrate'
import { feel } from '@/ui/feedback'
import {
  Attribution,
  Avatar,
  Banner,
  Button,
  Glass,
  IconButton,
  NetworkPill,
  Pill,
  Row,
  Screen,
  SgtBadge,
  T,
} from '@/ui/kit'
import { PressableScale, PulseDot, Reveal, Enter } from '@/ui/motion'
import { QrFrame } from '@/ui/qr-frame'
import { Ring } from '@/ui/ring'
import { colors, fonts, space } from '@/ui/theme'

import { useTapBroadcast, type TapState } from './tap-broadcast'

const QR = 220

function Status({ status, connected }: { status: IntentView['status']; connected: boolean }) {
  const [dots, setDots] = useState('')
  useEffect(() => {
    const t = setInterval(() => setDots((d) => (d.length >= 3 ? '' : `${d}.`)), 450)
    return () => clearInterval(t)
  }, [])
  const pending = status === 'pending'
  return (
    <Enter key={status} variant="fade">
      <Row gap={8} style={{ justifyContent: 'center' }}>
        <PulseDot color={pending ? colors.amber : connected ? colors.profit : colors.textMuted} />
        <Text
          style={{ fontFamily: fonts.semibold, fontSize: 14, color: pending ? colors.amberText : colors.textSecondary }}
        >
          {pending
            ? `Payment detected — confirming${dots}`
            : connected
              ? `Waiting for payment${dots}`
              : 'Connecting to live status…'}
        </Text>
      </Row>
    </Enter>
  )
}

function TapLine({ state, tapped }: { state: TapState; tapped: boolean }) {
  if (state === 'unsupported') return null
  if (state === 'off') {
    return (
      <PressableScale onPress={() => void openNfcSettings()} accessibilityRole="button">
        <Row gap={6} style={{ justifyContent: 'center' }}>
          <Ionicons name="radio-outline" size={15} color={colors.textMuted} />
          <Text style={{ fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary }}>
            Turn on NFC to let payers tap their phone
          </Text>
          <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
        </Row>
      </PressableScale>
    )
  }
  return (
    <Row gap={6} style={{ justifyContent: 'center', paddingHorizontal: space.md }}>
      <Ionicons
        name={tapped ? 'checkmark-circle' : 'radio-outline'}
        size={15}
        color={tapped ? colors.profit : colors.text}
      />
      <Text
        style={{ fontFamily: fonts.medium, fontSize: 13, color: tapped ? colors.profitText : colors.textSecondary }}
      >
        {tapped ? 'The payer’s phone has the charge' : 'Or they can tap their phone to the back of this one'}
      </Text>
    </Row>
  )
}

export function ChargeView({
  initial,
  demo,
  onDone,
  onCancel,
  onLeave,
  onSimulatePayer,
}: {
  initial: IntentView
  demo: boolean
  onDone: () => void
  /** Leave an unpaid charge: cancels it on the server so the code stops working. */
  onCancel?: () => void
  /** Leave a payment link without cancelling it: it stays payable for 24 hours. */
  onLeave?: () => void
  onSimulatePayer: (uri: string) => void
}) {
  const { intent, setIntent, connected, lost } = useIntentStream(initial)
  const [copied, setCopied] = useState(false)
  const seconds = useCountdown(intent?.quoteExpiresAt)
  const recorded = useRef(false)
  const lastStatus = useRef(intent?.status)
  const tap = useTapBroadcast(intent?.uri ?? null, intent?.status === 'open' && !intent?.link)

  // Keep the price lock fresh while the QR is on screen (30 s, refreshed by the backend).
  useEffect(() => {
    if (!intent || intent.status !== 'open' || seconds > 0) return
    api
      .refreshIntent(intent.intentId)
      .then(setIntent)
      .catch(() => undefined)
  }, [seconds, intent, setIntent])

  // A soft blip the moment a payment is first seen.
  useEffect(() => {
    if (intent?.status === 'pending' && lastStatus.current !== 'pending') feel.scan()
    lastStatus.current = intent?.status
  }, [intent?.status])

  useEffect(() => {
    if (intent?.status !== 'paid' || recorded.current) return
    recorded.current = true
    void notify(`Paid ✓ ${intent.fiatDisplay}`, `${formatToken(intent.tokenAmount, intent.settlementAsset)} received`)
    addReceipt({
      kind: 'received',
      owner: intent.merchant.address,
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
    const real = intent.signature && !intent.signature.startsWith('demo-')
    return (
      <Celebration
        title="Payment received"
        amount={intent.fiatDisplay}
        subtitle={
          intent.demo
            ? `${formatToken(intent.tokenAmount, intent.settlementAsset)} · demo payment, nothing moved on-chain`
            : `${formatToken(intent.tokenAmount, intent.settlementAsset)} is in your wallet · verified on-chain`
        }
        sound="received"
        tabbed
        actions={
          <>
            {real ? (
              <Button
                variant="secondary"
                icon="open-outline"
                onPress={() => Linking.openURL(explorerTx(intent.signature!, intent.cluster))}
              >
                View on Solscan
              </Button>
            ) : null}
            <Button icon="add" onPress={onDone}>
              New charge
            </Button>
            <Attribution />
          </>
        }
      >
        <Row gap={space.sm} style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
          {intent.payer ? (
            <Pill tone="neutral" icon="person-outline">{`From ${shortAddress(intent.payer)}`}</Pill>
          ) : null}
          {intent.demo ? (
            <Pill tone="amber" icon="flask">
              Demo payment
            </Pill>
          ) : null}
        </Row>
      </Celebration>
    )
  }

  const expired = intent.status === 'expired'
  const isLink = !!intent.link
  const back = isLink ? (onLeave ?? onDone) : (onCancel ?? onDone)
  const share = () =>
    Share.share({
      message: paymentLinkMessage({ label: intent.label, fiatDisplay: intent.fiatDisplay, uri: intent.uri }),
    })
  return (
    <Screen tabbed aurora="receive" footer={<Attribution />}>
      <Reveal i={0}>
        <Row style={{ justifyContent: 'space-between', paddingTop: space.sm }}>
          <IconButton icon="chevron-back" label="Back to keypad" onPress={back} />
          <NetworkPill demo={demo || !!intent.demo} cluster={intent.cluster} />
        </Row>
      </Reveal>

      <Reveal i={1}>
        <Row>
          <Avatar name={intent.label} size={46} />
          <View style={{ flex: 1, gap: 4 }}>
            <T variant="h3" numberOfLines={1}>
              {intent.label}
            </T>
            <SgtBadge {...intent.merchant.sgt} />
          </View>
        </Row>
      </Reveal>

      <Reveal i={2}>
        <Glass strong padding={space.xl}>
          <View style={{ alignItems: 'center', gap: space.lg }}>
            <View style={{ alignItems: 'center', gap: 2 }}>
              <T variant="overline">
                {isLink ? 'Payment link' : tap.state === 'on' ? 'Scan or tap to pay' : 'Scan to pay'}
              </T>
              <Text
                style={{
                  fontFamily: fonts.display,
                  fontSize: 44,
                  lineHeight: 50,
                  letterSpacing: -1.3,
                  color: colors.text,
                }}
              >
                {intent.fiatDisplay}
              </Text>
            </View>
            <QrFrame size={QR} active={!expired}>
              <QRCode value={intent.uri} size={QR} ecl="M" quietZone={8} color={colors.ink} backgroundColor="#fff" />
            </QrFrame>
            {expired ? null : lost ? (
              <View style={{ alignItems: 'center', gap: space.sm }}>
                <T variant="small" center>
                  This charge is no longer available. Start a new one to keep getting paid.
                </T>
                <Button size="md" variant="secondary" icon="add" onPress={onDone}>
                  New charge
                </Button>
              </View>
            ) : (
              <View style={{ gap: space.sm }}>
                <Status status={intent.status} connected={connected} />
                {intent.status === 'open' && !isLink ? <TapLine state={tap.state} tapped={tap.tapped} /> : null}
                {intent.status === 'open' && isLink ? (
                  <T variant="small" center>
                    Send this link in any chat. It stays payable for 24 hours, even after you leave this screen.
                  </T>
                ) : null}
              </View>
            )}
            <Row style={{ alignSelf: 'stretch', justifyContent: 'center' }}>
              <Ring seconds={seconds} total={30} />
              <View style={{ gap: 2 }}>
                <T variant="number">{formatToken(intent.tokenAmount, intent.settlementAsset)}</T>
                <T variant="small">Rate locked · refreshes every 30 s</T>
              </View>
            </Row>
            {intent.merchant.sgt.verified ? (
              <Pill tone="profit" icon="ribbon-outline">
                Verified Seeker Merchant · 0% fee
              </Pill>
            ) : null}
          </View>
        </Glass>
      </Reveal>

      {expired ? (
        <>
          <Banner
            tone="amber"
            icon="time-outline"
            title={isLink ? 'This link expired' : 'This charge expired'}
            body="Start a new one to get a fresh code."
          />
          <Button icon="add" onPress={onDone}>
            New charge
          </Button>
        </>
      ) : null}

      {expired ? null : isLink ? (
        <Reveal i={3}>
          <Button icon="share-outline" onPress={() => void share()}>
            Share payment link
          </Button>
        </Reveal>
      ) : null}
      {expired ? null : (
        <Reveal i={3}>
          <Row>
            <View style={{ flex: 1 }}>
              <Button
                variant="secondary"
                size="md"
                icon={copied ? 'checkmark' : 'copy-outline'}
                onPress={async () => {
                  await Clipboard.setStringAsync(paymentLink(intent.uri))
                  setCopied(true)
                  setTimeout(() => setCopied(false), 1800)
                }}
              >
                {copied ? 'Copied' : 'Copy link'}
              </Button>
            </View>
            <View style={{ flex: 1 }}>
              <Button
                variant="secondary"
                size="md"
                icon="share-outline"
                onPress={() => void (isLink ? Linking.openURL(paymentLink(intent.uri)) : share())}
              >
                {isLink ? 'Preview' : 'Share'}
              </Button>
            </View>
          </Row>
        </Reveal>
      )}
      {intent.demo && !expired ? (
        <Enter variant="up" delay={400}>
          <Button icon="phone-portrait-outline" onPress={() => onSimulatePayer(intent.uri)}>
            Simulate payer on this phone
          </Button>
        </Enter>
      ) : null}
      {expired ? null : (
        <Button variant="ghost" size="md" onPress={onCancel ?? onDone}>
          {isLink ? 'Cancel link' : 'Cancel charge'}
        </Button>
      )}
    </Screen>
  )
}
