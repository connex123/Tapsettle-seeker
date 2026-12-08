import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { router } from 'expo-router'
import { useMemo, useState } from 'react'
import { ActivityIndicator, Pressable, View } from 'react-native'

import { useFx } from '@/data/hooks'
import { DEMO_PAYER } from '@/demo/fixtures'
import { latestLifetime, loadReclaimOptions, planRecoverSafe, reclaimWires } from '@/features/checkout/engine'
import { friendlyError } from '@/features/checkout/use-checkout'
import { formatSol, formatUsd, lamportsToSol } from '@/lib/format'
import { addReceipt } from '@/state/receipts'
import { useSettings } from '@/state/settings'
import { useWallet, walletPort } from '@/state/wallet'
import { Attribution, Banner, Button, Card, Pill, Row, Screen, Steps, T } from '@/ui/kit'
import { colors, space } from '@/ui/theme'
import { getBase58Decoder } from '@solana/kit'

/** A1: "You have $X trapped in your wallet" — recover everything that's safe, in one approval. */
export default function Recover() {
  const settings = useSettings()
  const wallet = useWallet()
  const owner = wallet.address ?? (settings.demo ? DEMO_PAYER : null)
  const fx = useFx(settings.fiat)
  const [state, setState] = useState<'idle' | 'signing' | 'done' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)

  const scan = useQuery({
    queryKey: ['reclaim', owner, settings.cluster, settings.demo],
    enabled: !!owner && !!fx.data,
    queryFn: () =>
      loadReclaimOptions({
        owner: owner!,
        cluster: settings.cluster,
        demo: settings.demo,
        solUsd: fx.data!.pricesUsd.SOL,
      }),
  })
  const plan = useMemo(() => (scan.data ? planRecoverSafe(scan.data.options) : null), [scan.data])
  const solUsd = fx.data?.pricesUsd.SOL ?? 0
  const net = plan?.netLamports ?? 0n
  const close = () => (router.canGoBack() ? router.back() : router.replace('/profile'))

  const recover = async () => {
    if (!plan || !owner) return
    setError(null)
    setState('signing')
    try {
      let signature: string | null = null
      if (!settings.demo) {
        const wires = reclaimWires(plan.selected, owner, await latestLifetime(settings.cluster))
        const [sigs = []] = await walletPort.transact([
          {
            method: 'signAndSendTransactions',
            payloads: wires,
            options: { commitment: 'confirmed', waitForCommitmentToSendNextTransaction: true },
          },
        ])
        signature = sigs.length ? getBase58Decoder().decode(sigs[sigs.length - 1]!) : null
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      addReceipt({
        kind: 'recovered',
        at: Date.now(),
        cluster: settings.cluster,
        demo: settings.demo,
        fiat: null,
        fiatAmount: null,
        counterparty: null,
        tokenLabel: `${plan.selected.length} accounts cleaned`,
        signature,
        recoveredLamports: net.toString(),
        profitUsedUsd: null,
        profitToken: null,
      })
      setState('done')
    } catch (e) {
      const m = friendlyError(e)
      setError(m)
      setState(m ? 'error' : 'idle')
    }
  }

  return (
    <Screen footer={<Attribution />}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close" style={{ padding: 4 }}>
          <Ionicons name="close" size={28} color={colors.text} />
        </Pressable>
        {settings.demo ? <Pill tone="amber">Demo · devnet</Pill> : null}
      </Row>

      {!owner ? (
        <Banner tone="amber" icon="wallet-outline" title="Connect your wallet first" body="Go to Profile to connect." />
      ) : scan.isLoading || !plan ? (
        <View style={{ alignItems: 'center', gap: space.md, paddingTop: 80 }}>
          <ActivityIndicator color={colors.teal} />
          <T variant="muted">Scanning your token accounts…</T>
        </View>
      ) : state === 'done' ? (
        <Card tone="teal" style={{ alignItems: 'center', paddingVertical: space.xxl }}>
          <Ionicons name="checkmark-circle" size={64} color={colors.teal} />
          <T variant="h2" style={{ color: colors.tealText }}>{`+${formatSol(net)} recovered`}</T>
          <T variant="muted">
            {settings.demo ? 'Demo — no real transaction was sent.' : 'Back in your wallet as spendable SOL.'}
          </T>
          <Button onPress={close}>Done</Button>
        </Card>
      ) : (
        <>
          <View style={{ gap: space.sm, paddingTop: space.md }}>
            <T variant="muted">You have</T>
            <T variant="hero" style={{ color: colors.tealText }}>
              {formatUsd(lamportsToSol(net) * solUsd)}
            </T>
            <T variant="h3">{`trapped in your wallet · ${formatSol(net)}`}</T>
            <T variant="muted">
              Solana lowered the rent token accounts need. Old accounts still hold the difference, and empty ones hold
              all of it. Recovering it keeps every token you own.
            </T>
          </View>
          <Card>
            {plan.selected.length === 0 ? <T variant="muted">Nothing to recover — your wallet is clean.</T> : null}
            {plan.selected.map((o) => (
              <Row key={o.id} style={{ justifyContent: 'space-between' }}>
                <T variant="body">
                  {o.kind === 'withdraw_excess'
                    ? `Trapped rent${o.symbol ? ` · ${o.symbol}` : ''}`
                    : `Empty account${o.symbol ? ` · ${o.symbol}` : ''}`}
                </T>
                <T variant="label">{`+${formatSol(o.gainLamports)}`}</T>
              </Row>
            ))}
            {plan.selected.length ? (
              <T variant="small">{`${plan.txCount} transaction${plan.txCount === 1 ? '' : 's'}, one approval · fee ${formatSol(plan.feeLamports)} · rent read live from Solana`}</T>
            ) : null}
          </Card>
          {scan.data?.excluded.length ? (
            <T variant="small">{`Left alone for safety: ${scan.data.excluded.length} account${scan.data.excluded.length > 1 ? 's' : ''} (frozen, NFTs, valuable or unverified tokens).`}</T>
          ) : null}
          {state === 'signing' ? <Steps steps={[{ label: 'Approve in your wallet', state: 'doing' }]} /> : null}
          {error ? <Banner tone="red" icon="alert-circle" title={error} /> : null}
          <Button tone="teal" icon="sparkles" disabled={net <= 0n} loading={state === 'signing'} onPress={recover}>
            Recover now
          </Button>
        </>
      )}
    </Screen>
  )
}
