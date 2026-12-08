import Ionicons from '@expo/vector-icons/Ionicons'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Clipboard from 'expo-clipboard'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, { FadeIn, FadeInDown, FadeOut, ZoomIn } from 'react-native-reanimated'

import { DEMO_MERCHANT } from '@/demo/fixtures'
import { cancelNfc, nfcSupported, readPaymentTag } from '@/features/pay/nfc'
import { MarketStrip } from '@/features/wallet/market-strip'
import { api } from '@/lib/api'
import { useSettings } from '@/state/settings'
import { feel } from '@/ui/feedback'
import { NfcWaves } from '@/ui/illustrations'
import { Attribution, Banner, Button, Glass, IconBubble, NetworkPill, Screen, T, Title } from '@/ui/kit'
import { Float, PressableScale, Reveal } from '@/ui/motion'
import { ScannerOverlay } from '@/ui/scanner'
import { colors, fonts, gradients, space, type Tone } from '@/ui/theme'
import { LinearGradient } from 'expo-linear-gradient'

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
        <IconBubble icon={icon} tone={tone} size={40} />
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
  const [demoBusy, setDemoBusy] = useState(false)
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
    } catch {
      // cancelled
    } finally {
      setNfcWaiting(false)
    }
  }

  const demoBill = async () => {
    setDemoBusy(true)
    setError(null)
    try {
      const intent = await api.createIntent({
        merchant: DEMO_MERCHANT,
        settlementAsset: 'USDC',
        fiat: settings.fiat,
        fiatAmount: settings.fiat === 'NGN' ? '15000' : settings.fiat === 'PHP' ? '650' : '12.50',
        label: 'Ada’s Kitchen (demo)',
        cluster: 'devnet',
        demo: true,
      })
      open(intent.uri)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create a demo bill')
    } finally {
      setDemoBusy(false)
    }
  }

  return (
    <Screen tabbed aurora="pay" footer={<Attribution />}>
      <Reveal i={0}>
        <Title sub="Tap · Scan · Settle" right={<NetworkPill demo={settings.demo} cluster={settings.cluster} />}>
          Pay
        </Title>
      </Reveal>

      <Reveal i={1}>
        <MarketStrip />
      </Reveal>

      <Reveal i={1}>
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
              <LinearGradient
                colors={gradients.ink}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <Float amplitude={6}>
                <Animated.View entering={ZoomIn.springify().damping(12)}>
                  <IconBubble icon="camera" tone="brand" size={68} />
                </Animated.View>
              </Float>
              <View style={{ gap: 6, alignItems: 'center' }}>
                <Text style={[s.permTitle]}>Scan to pay</Text>
                <Text style={s.permBody}>Allow the camera to read payment QR codes. Nothing is recorded.</Text>
              </View>
              <View style={{ alignSelf: 'stretch' }}>
                <Button icon="camera-outline" onPress={requestPermission}>
                  Allow camera
                </Button>
              </View>
            </View>
          )}
        </View>
      </Reveal>

      {nfcWaiting ? (
        <Animated.View entering={FadeInDown.springify().damping(16)} exiting={FadeOut.duration(180)}>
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
        </Animated.View>
      ) : (
        <Reveal i={2}>
          <View style={{ flexDirection: 'row', gap: space.md }}>
            {hasNfc ? (
              <ActionTile icon="radio-outline" label="Tap to pay" hint="Use an NFC tag" tone="brand" onPress={tap} />
            ) : null}
            <ActionTile icon="clipboard-outline" label="Paste link" hint="From a message" tone="blue" onPress={paste} />
          </View>
        </Reveal>
      )}

      {error ? (
        <Animated.View entering={FadeIn}>
          <Banner tone="amber" icon="information-circle" title={error} />
        </Animated.View>
      ) : null}

      {settings.demo ? (
        <Reveal i={3}>
          <Glass tint="rgba(245,158,11,0.08)">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <IconBubble icon="restaurant-outline" tone="amber" size={40} />
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="label">Ada’s Kitchen is waiting</T>
                <T variant="small">Open a sample bill and pay it end to end.</T>
              </View>
            </View>
            <Button tone="amber" icon="receipt-outline" loading={demoBusy} onPress={demoBill} size="md">
              Open a sample bill
            </Button>
          </Glass>
        </Reveal>
      ) : null}
    </Screen>
  )
}

const s = StyleSheet.create({
  viewfinder: {
    height: 360,
    borderRadius: 32,
    overflow: 'hidden',
    backgroundColor: colors.ink,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.6)',
    boxShadow: '0px 20px 44px rgba(52,46,140,0.25)',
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
    backgroundColor: 'rgba(11,18,34,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  scanCaptionText: { fontFamily: fonts.medium, fontSize: 12.5, color: '#fff' },
  permission: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xl },
  permTitle: { fontFamily: fonts.display, fontSize: 24, color: '#fff', letterSpacing: -0.5 },
  permBody: {
    fontFamily: fonts.regular,
    fontSize: 14.5,
    lineHeight: 20,
    color: colors.onInkMuted,
    textAlign: 'center',
    maxWidth: 260,
  },
})
