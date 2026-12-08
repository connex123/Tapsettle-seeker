import {
  SeekerConnect,
  SeekerConnectButton,
  type SeekerConnectErrorCode,
  type WalletAvailability,
} from '@solana-mobile/seeker-connect-react-native'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { useEffect, useState } from 'react'
import { Text, View } from 'react-native'

import { ellipsify } from '@/features/wallet/util/ellipsify'

// Phase 0 smoke test: proves the Seeker Connect native module is linked, can reach a wallet
// (Seeker wallet, or any MWA wallet such as Fake Wallet), and can sign.
// identity.uri must be https: the Seeker wallet ends sessions for custom schemes.
const IDENTITY = { name: 'TapSettle', uri: 'https://github.com/connex123/tapsettle-seeker' }

let configured: Promise<void> | null = null
function ensureConfigured() {
  configured ??= SeekerConnect.configure({ identity: IDENTITY, chain: 'solana:mainnet' })
  return configured
}

function describeError(error: unknown): string {
  const code = (error as { code?: SeekerConnectErrorCode }).code
  const message = error instanceof Error ? error.message : String(error)
  return code ? `${code}: ${message}` : message
}

export function ToolsFeatureSeekerConnectSmoke() {
  const [availability, setAvailability] = useState<WalletAvailability | 'unknown'>('unknown')
  const [address, setAddress] = useState<string | null>(null)
  const [status, setStatus] = useState<string>('Not connected')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    ensureConfigured()
      .then(() => SeekerConnect.walletAvailability())
      .then(setAvailability)
      .then(() => SeekerConnect.restore())
      .then((auth) => {
        if (auth?.accounts[0]) {
          setAddress(auth.accounts[0].address)
          setStatus('Restored cached authorization')
        }
      })
      .catch((error) => setStatus(describeError(error)))
  }, [])

  async function run(label: string, fn: () => Promise<string>) {
    setBusy(true)
    try {
      setStatus(await fn())
    } catch (error) {
      if ((error as { code?: string }).code === 'cancelled') {
        setStatus(`${label} cancelled`)
      } else {
        setStatus(`${label} failed — ${describeError(error)}`)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="w-full gap-3 p-4">
      <Card.Body className="gap-3">
        <Card.Title className="text-xl font-bold">Seeker Connect check</Card.Title>
        <Card.Description>
          Wallet on this device: {availability}. Account: {address ? ellipsify(address) : '—'}
        </Card.Description>
        <SeekerConnectButton
          enabled={!busy}
          onPress={() =>
            run('Connect', async () => {
              await ensureConfigured()
              const auth = await SeekerConnect.connect()
              setAddress(auth.accounts[0]?.address ?? null)
              return `Connected · wallet supports sign&send: ${auth.capabilities.supportsSignAndSendTransactions}`
            })
          }
          style={{ height: 56 }}
          theme="light"
        />
        <View className="flex-row gap-2">
          <Button
            className="flex-1"
            isDisabled={busy || !address}
            variant="outline"
            onPress={() =>
              run('Sign message', async () => {
                const payload = new TextEncoder().encode('TapSettle Phase 0 check')
                const [signed] = await SeekerConnect.signMessages([address!], [payload])
                return `Signed message (${signed?.length ?? 0} bytes)`
              })
            }
          >
            Sign test message
          </Button>
          <Button
            className="flex-1"
            isDisabled={busy || !address}
            variant="outline"
            onPress={() =>
              run('Disconnect', async () => {
                await SeekerConnect.disconnect()
                setAddress(null)
                return 'Disconnected'
              })
            }
          >
            Disconnect
          </Button>
        </View>
        <Text selectable className="text-sm text-muted">
          {status}
        </Text>
      </Card.Body>
    </Card>
  )
}
