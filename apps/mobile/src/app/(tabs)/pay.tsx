import Ionicons from '@expo/vector-icons/Ionicons'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Clipboard from 'expo-clipboard'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react'
import { Linking, StyleSheet, Text, View } from 'react-native'

import { cancelNfc, nfcSupported, readPaymentTag } from '@/features/pay/nfc'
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
  const [hasNfc, setHasNfc] = useState(false)
  const [nfcWaiting, setNfcWaiting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hit, setHit] = useState(0)
  const lastScan = useRef(0)

  useFocusEffect(
    useCallback(() => {
      setFocused(true)
      setError(null)
      return () => {
        setFocused(false)
        void cancelNfc()
        setNfcWaiting(false)
      }
    }, []),
  )

  useEffect(() => {
    void nfcSupported().then(setHasNfc)
  }, [])

  const open = (uri: string, scanned = false) => {
    if (!uri.trim().toLowerCase().startsWith('solana:')) {
      feel.error()
      setError('That isn’t a payment code. TapSettle reads Solana Pay QR codes.')
      return
    }
    if (scanned) {
      feel.scan()
      setHit((h) => h + 1)
      setTimeout(() => router.push({ pathname: '/checkout', params: { uri: uri.trim() } }), 420)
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
        <Showcase />
      </Reveal>

      <Reveal i={2}>
        <MarketStrip />
      </Reveal>

      <Reveal i={3}>
        <View style={s.viewfinder}>
          {permission?.granted ? (
            <>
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
              <View style={s.scanCaption} pointerEvents="none">
                <Ionicons name="scan" size={14} color="#fff" />
                <Text style={s.scanCaptionText}>Point at a TapSettle or Solana Pay code</Text>
              </View>
            </>
          ) : (
            <View style={s.permission}>
              <View style={s.permIcon}>
                <Ionicons name="scan-outline" size={28} color="#fff" />
              </View>
              <View style={{ gap: 6, alignItems: 'center' }}>
                <Text style={[s.permTitle]}>Scan to pay</Text>
                <Text style={s.permBody}>Allow the camera to read payment QR codes. Nothing is recorded.</Text>
              </View>
              <View style={{ alignSelf: 'stretch' }}>
                {permission && !permission.canAskAgain ? (
                  // Android won't show the prompt again once it's been denied for good: send them to Settings.
                  <Button variant="secondary" icon="settings-outline" onPress={() => void Linking.openSettings()}>
                    Open settings
                  </Button>
                ) : (
                  <Button variant="secondary" icon="camera-outline" onPress={requestPermission}>
                    Allow camera
                  </Button>
                )}
              </View>
            </View>
          )}
        </View>
      </Reveal>

      {nfcWaiting ? (
        <Enter variant="up">
          <Glass strong padding={space.xl}>
            <View style={{ alignItems: 'center', gap: space.md }}>
              <NfcWaves size={150} />
              <T variant="h3">Hold near the payment tag</T>
              <T variant="small" center>
                Keep the top of your phone on the TapSettle sticker.
              </T>
              <Button variant="ghost" size="md" onPress={() => void cancelNfc()}>
                Cancel
              </Button>
            </View>
          </Glass>
        </Enter>
      ) : (
        <Reveal i={4}>
          <View style={{ flexDirection: 'row', gap: space.md }}>
            {hasNfc ? (
              <ActionTile icon="radio-outline" label="Tap to pay" hint="Use an NFC tag" tone="brand" onPress={tap} />
            ) : null}
            <ActionTile icon="clipboard-outline" label="Paste link" hint="From a message" tone="blue" onPress={paste} />
          </View>
        </Reveal>
      )}

      {error ? (
        <Enter variant="fade">
          <Banner tone="amber" icon="information-circle" title={error} />
        </Enter>
      ) : null}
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
  permission: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xl },
  permTitle: { fontFamily: fonts.display, fontSize: 20, color: '#fff', letterSpacing: -0.4 },
  permIcon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  permBody: {
    fontFamily: fonts.regular,
    fontSize: 14.5,
    lineHeight: 20,
    color: colors.onInkMuted,
    textAlign: 'center',
    maxWidth: 260,
  },
})
