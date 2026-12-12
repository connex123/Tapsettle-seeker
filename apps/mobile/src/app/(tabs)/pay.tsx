import Ionicons from '@expo/vector-icons/Ionicons'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Clipboard from 'expo-clipboard'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useRef, useState, type ComponentProps } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { extractPaymentUri } from '@/features/links/payment-link'
import { cancelNfc, nfcState, openNfcSettings, readPaymentTag } from '@/features/pay/nfc'
import { Showcase } from '@/features/showcase/showcase'
import { MarketStrip } from '@/features/wallet/market-strip'
import { useSettings } from '@/state/settings'
import { feel } from '@/ui/feedback'
import { NfcWaves } from '@/ui/illustrations'
import { Attribution, Banner, Button, Glass, IconBubble, NetworkPill, Screen, T, Title } from '@/ui/kit'
import { PressableScale, Reveal, Enter } from '@/ui/motion'
import { ScannerOverlay } from '@/ui/scanner'
import { colors, fonts, radius, space, type Tone } from '@/ui/theme'

function ActionTile({
  icon,
  label,
  hint,
  tone,
  onPress,
  busy,
}: {
  icon: ComponentProps<typeof Ionicons>['name']
  label: string
  hint: string
  tone: Tone
  onPress: () => void
  busy?: boolean
}) {
  return (
    <PressableScale
      onPress={onPress}
      style={{ flex: 1 }}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={busy}
    >
      <Glass padding={space.lg} style={{ flex: 1 }}>
        <IconBubble icon={icon} tone={tone} size={38} />
        <View style={{ gap: 2 }}>
          <T variant="label">{label}</T>
          <T variant="small" numberOfLines={1}>
            {busy ? 'Working…' : hint}
          </T>
        </View>
      </Glass>
    </PressableScale>
  )
}

export default function Pay() {
  const settings = useSettings()
  const [permission, requestPermission] = useCameraPermissions()
  const [focused, setFocused] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [nfcWaiting, setNfcWaiting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [nfcOff, setNfcOff] = useState(false)
  const [hit, setHit] = useState(0)
  const lastScan = useRef(0)

  useFocusEffect(
    useCallback(() => {
      setFocused(true)
      setError(null)
      return () => {
        setFocused(false)
        setScanning(false)
        void cancelNfc()
        setNfcWaiting(false)
      }
    }, []),
  )

  /** The camera starts only when asked, after permission. */
  const startScan = async () => {
    setError(null)
    setNfcOff(false)
    const p = permission?.granted ? permission : await requestPermission()
    if (p.granted) {
      feel.select()
      setScanning(true)
    } else if (!p.canAskAgain) {
      setError('Camera access is off for TapSettle. Turn it on in Settings to scan codes.')
    } else {
      setError('TapSettle needs the camera to read payment QR codes. Nothing is recorded.')
    }
  }

  const open = (text: string, scanned = false) => {
    // A QR, a tag, a TapSettle payment link or a whole message with one in it.
    const uri = extractPaymentUri(text)
    if (!uri) {
      feel.error()
      setError(
        scanned
          ? 'That isn’t a payment code. TapSettle reads Solana Pay QR codes.'
          : 'No payment link found. Copy the whole link or message you were sent, then paste again.',
      )
      return
    }
    if (scanned) {
      feel.scan()
      setHit((h) => h + 1)
      setTimeout(() => {
        setScanning(false)
        router.push({ pathname: '/checkout', params: { uri: uri.trim() } })
      }, 420)
    } else {
      router.push({ pathname: '/checkout', params: { uri: uri.trim() } })
    }
  }

  const paste = async () => {
    const text = await Clipboard.getStringAsync()
    if (!text) {
      feel.error()
      return setError('Your clipboard is empty.')
    }
    open(text)
  }

  const tap = async () => {
    setError(null)
    setNfcOff(false)
    const state = await nfcState()
    if (state === 'unsupported') {
      feel.error()
      return setError('This phone doesn’t have NFC. Scan the QR code or paste the link instead.')
    }
    if (state === 'off') {
      feel.error()
      return setNfcOff(true)
    }
    setScanning(false)
    setNfcWaiting(true)
    feel.sheet()
    try {
      const uri = await readPaymentTag()
      if (uri) open(uri, true)
      else setError('No payment link found on that tag.')
    } catch (e) {
      // Cancelling (our button, or leaving the screen) is silent; anything else is worth saying.
      const msg = e instanceof Error ? e.message.toLowerCase() : ''
      if (!msg.includes('cancel')) setError('Couldn’t read that tag. Hold the phone still on it and try again.')
    } finally {
      setNfcWaiting(false)
    }
  }

  return (
    <Screen tabbed aurora="pay" footer={<Attribution />}>
      <Reveal i={0}>
        <Title right={<NetworkPill demo={settings.demo} cluster={settings.cluster} />}>Pay</Title>
      </Reveal>

      <Reveal i={1}>
        {scanning ? (
          <View style={s.viewfinder}>
            {focused ? (
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={({ data }) => {
                  const now = Date.now()
                  if (now - lastScan.current < 2_000) return
                  lastScan.current = now
                  open(data, true)
                }}
              />
            ) : null}
            <ScannerOverlay active={focused} hit={hit} />
            <PressableScale
              onPress={() => setScanning(false)}
              style={s.close}
              accessibilityRole="button"
              accessibilityLabel="Stop scanning"
            >
              <Ionicons name="close" size={20} color="#fff" />
            </PressableScale>
            <View style={s.scanCaption} pointerEvents="none">
              <Ionicons name="scan" size={14} color="#fff" />
              <Text style={s.scanCaptionText}>Point at a TapSettle or Solana Pay code</Text>
            </View>
          </View>
        ) : nfcWaiting ? (
          <Enter variant="up">
            <Glass strong padding={space.xl}>
              <View style={{ alignItems: 'center', gap: space.md }}>
                <NfcWaves size={150} />
                <T variant="h3">Hold to the merchant’s phone</T>
                <T variant="small" center>
                  Back to back with their phone, or on a TapSettle sticker. Hold still for a second.
                </T>
                <Button variant="ghost" size="md" onPress={() => void cancelNfc()}>
                  Cancel
                </Button>
              </View>
            </Glass>
          </Enter>
        ) : (
          <View style={{ gap: space.md }}>
            <Button icon="scan" onPress={() => void startScan()}>
              Scan QR code
            </Button>
            <View style={{ flexDirection: 'row', gap: space.md }}>
              <ActionTile icon="radio-outline" label="Tap to pay" hint="Phone or NFC tag" tone="brand" onPress={tap} />
              <ActionTile
                icon="clipboard-outline"
                label="Paste link"
                hint="From a message"
                tone="blue"
                onPress={paste}
              />
            </View>
          </View>
        )}
      </Reveal>

      {nfcOff ? (
        <Enter variant="fade">
          <Glass padding={space.md}>
            <View style={{ gap: space.sm }}>
              <T variant="label">NFC is turned off</T>
              <T variant="small">Turn on NFC in your phone’s settings, then tap again.</T>
              <Button variant="secondary" size="md" icon="settings-outline" onPress={() => void openNfcSettings()}>
                Open NFC settings
              </Button>
            </View>
          </Glass>
        </Enter>
      ) : null}

      {error ? (
        <Enter variant="fade">
          <Banner tone="amber" icon="information-circle" title={error} />
        </Enter>
      ) : null}

      <Reveal i={2}>
        <Showcase />
      </Reveal>

      <Reveal i={3}>
        <MarketStrip />
      </Reveal>
    </Screen>
  )
}

const s = StyleSheet.create({
  viewfinder: {
    height: 340,
    borderRadius: radius.card,
    overflow: 'hidden',
    backgroundColor: colors.ink,
  },
  scanCaption: {
    position: 'absolute',
    bottom: 16,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 99,
    backgroundColor: 'rgba(17,18,20,0.6)',
  },
  scanCaptionText: { fontFamily: fonts.medium, fontSize: 12.5, color: '#fff' },
  close: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(17,18,20,0.55)',
  },
})
