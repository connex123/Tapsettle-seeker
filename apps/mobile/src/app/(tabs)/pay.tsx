import Ionicons from '@expo/vector-icons/Ionicons'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { DEMO_MERCHANT } from '@/demo/fixtures'
import { cancelNfc, nfcSupported, readPaymentTag } from '@/features/pay/nfc'
import { api } from '@/lib/api'
import { useSettings } from '@/state/settings'
import { Attribution, Banner, Button, Chip, Pill, Row, Screen, T, Title } from '@/ui/kit'
import { colors, space } from '@/ui/theme'

export default function Pay() {
  const settings = useSettings()
  const [permission, requestPermission] = useCameraPermissions()
  const [focused, setFocused] = useState(false)
  const [hasNfc, setHasNfc] = useState(false)
  const [nfcWaiting, setNfcWaiting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [demoBusy, setDemoBusy] = useState(false)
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

  const open = (uri: string) => {
    if (!uri.trim().toLowerCase().startsWith('solana:')) {
      setError('That isn’t a payment code. TapSettle reads Solana Pay QR codes.')
      return
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
    router.push({ pathname: '/checkout', params: { uri: uri.trim() } })
  }

  const paste = async () => {
    const text = await Clipboard.getStringAsync()
    if (!text) return setError('Your clipboard is empty.')
    open(text)
  }

  const tap = async () => {
    setError(null)
    setNfcWaiting(true)
    try {
      const uri = await readPaymentTag()
      if (uri) open(uri)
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
    <Screen footer={<Attribution />}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Title sub="Scan a TapSettle or Solana Pay code">Pay</Title>
        {settings.demo ? <Pill tone="amber">Demo · devnet</Pill> : null}
      </Row>

      <View style={s.viewfinder}>
        {permission?.granted ? (
          focused ? (
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={({ data }) => {
                const now = Date.now()
                if (now - lastScan.current < 2_000) return
                lastScan.current = now
                open(data)
              }}
            />
          ) : null
        ) : (
          <View style={s.permission}>
            <Ionicons name="camera-outline" size={40} color={colors.textSecondary} />
            <T variant="muted" style={{ textAlign: 'center' }}>
              Allow the camera to scan payment codes.
            </T>
            <Button variant="secondary" onPress={requestPermission}>
              Allow camera
            </Button>
          </View>
        )}
        {permission?.granted ? <View pointerEvents="none" style={s.frame} /> : null}
      </View>

      <Row style={{ flexWrap: 'wrap' }} gap={space.sm}>
        <Chip icon="clipboard-outline" label="Paste link" onPress={paste} />
        {hasNfc ? (
          <Chip
            icon="radio-outline"
            label={nfcWaiting ? 'Hold near tag…' : 'Tap NFC'}
            active={nfcWaiting}
            onPress={tap}
          />
        ) : null}
      </Row>

      {error ? <Banner tone="amber" icon="information-circle" title={error} /> : null}

      {settings.demo ? (
        <Button tone="teal" icon="receipt-outline" loading={demoBusy} onPress={demoBill}>
          Open a sample bill
        </Button>
      ) : null}
    </Screen>
  )
}

const s = StyleSheet.create({
  viewfinder: { height: 340, borderRadius: 24, overflow: 'hidden', backgroundColor: '#0F172A' },
  permission: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
    padding: space.xl,
    backgroundColor: '#F1F5F9',
  },
  frame: {
    position: 'absolute',
    top: 60,
    left: 60,
    right: 60,
    bottom: 60,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    borderRadius: 20,
    opacity: 0.9,
  },
})
