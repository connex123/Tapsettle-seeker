import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useMemo, useState } from 'react'
import { Linking, Text, View } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Stop } from 'react-native-svg'

import { useFx } from '@/data/hooks'
import { DEMO_PAYER } from '@/demo/fixtures'
import { latestLifetime, loadReclaimOptions, planRecoverSafe, reclaimWires } from '@/features/checkout/engine'
import { friendlyError } from '@/features/checkout/use-checkout'
import { explorerTx, formatSol, formatUsd, lamportsToSol } from '@/lib/format'
import { addReceipt } from '@/state/receipts'
import { useSettings } from '@/state/settings'
import { useWallet, walletPort } from '@/state/wallet'
import { Celebration } from '@/ui/celebrate'
import {
  Attribution,
  Banner,
  Button,
  Glass,
  IconBubble,
  NetworkPill,
  Pill,
  Row,
  Screen,
  SheetHeader,
  Steps,
  T,
} from '@/ui/kit'
import { Float, Reveal, Skeleton, useCountUp } from '@/ui/motion'
import { SlideToConfirm } from '@/ui/slide-to-confirm'
import { colors, fonts, space } from '@/ui/theme'
import { getBase58Decoder } from '@solana/kit'

/** Teal orb with an orbit ring: the "trapped SOL" hero graphic. */
function Orb() {
  const S = 132
  return (
    <Float amplitude={5} duration={3600}>
      <View style={{ width: S, height: S, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={S} height={S} style={{ position: 'absolute' }}>
          <Defs>
            <SvgGradient id="orbRing" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#5EEAD4" />
              <Stop offset="1" stopColor="#818CF8" stopOpacity="0.2" />
            </SvgGradient>
          </Defs>
          <Circle
            cx={S / 2}
            cy={S / 2}
            r={S / 2 - 3}
            stroke="url(#orbRing)"
            strokeWidth={2}
            strokeDasharray="4 7"
            fill="none"
          />
          <Circle cx={S / 2} cy={S / 2} r={S / 2 - 18} fill="rgba(20,184,166,0.10)" />
        </Svg>
        <IconBubble icon="sparkles" tone="teal" size={64} />
      </View>
    </Float>
  )
}

/** A1: "You have $X trapped in your wallet" — recover everything that's safe, in one approval. */
export default function Recover() {
  const settings = useSettings()
  const wallet = useWallet()
  const owner = wallet.address ?? (settings.demo ? DEMO_PAYER : null)
  const fx = useFx(settings.fiat)
  const [state, setState] = useState<'idle' | 'signing' | 'done' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [signature, setSignature] = useState<string | null>(null)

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
  const usd = lamportsToSol(net) * solUsd
  const counted = useCountUp(usd, 1100)
  const close = () => (router.canGoBack() ? router.back() : router.replace('/profile'))

  const recover = async () => {
    if (!plan || !owner) return
    setError(null)
    setState('signing')
    try {
      let sig: string | null = null
      if (!settings.demo) {
        const wires = reclaimWires(plan.selected, owner, await latestLifetime(settings.cluster))
        const [sigs = []] = await walletPort.transact([
          {
            method: 'signAndSendTransactions',
            payloads: wires,
            options: { commitment: 'confirmed', waitForCommitmentToSendNextTransaction: true },
          },
        ])
        sig = sigs.length ? getBase58Decoder().decode(sigs[sigs.length - 1]!) : null
      }
      addReceipt({
        kind: 'recovered',
        at: Date.now(),
        cluster: settings.cluster,
        demo: settings.demo,
        fiat: null,
        fiatAmount: null,
        counterparty: null,
        tokenLabel: `${plan.selected.length} accounts cleaned`,
        signature: sig,
        recoveredLamports: net.toString(),
        profitUsedUsd: null,
        profitToken: null,
      })
      setSignature(sig)
      setState('done')
    } catch (e) {
      const m = friendlyError(e)
      setError(m)
      setState(m ? 'error' : 'idle')
    }
  }

  if (state === 'done') {
    return (
      <Celebration
        tone="teal"
        icon="sparkles"
        sound="received"
        title="Recovered"
        amount={`+${formatSol(net)}`}
        subtitle={settings.demo ? 'Demo — no real transaction was sent.' : 'Back in your wallet as spendable SOL.'}
        actions={
          <>
            {signature ? (
              <Button
                variant="secondary"
                icon="open-outline"
                onPress={() => Linking.openURL(explorerTx(signature, settings.cluster))}
              >
                View on Solscan
              </Button>
            ) : null}
            <Button tone="teal" icon="checkmark" onPress={close}>
              Done
            </Button>
            <Attribution />
          </>
        }
      >
        {usd > 0 ? <Pill tone="teal" solid icon="cash-outline">{`≈ ${formatUsd(usd)}`}</Pill> : null}
      </Celebration>
    )
  }

  const ready = !!owner && !scan.isLoading && !!plan

  return (
    <Screen
      aurora="recover"
      header={<SheetHeader onClose={close} right={<NetworkPill demo={settings.demo} cluster={settings.cluster} />} />}
      footer={<Attribution />}
    >
      {!owner ? (
        <Banner tone="amber" icon="wallet-outline" title="Connect your wallet first" body="Go to Profile to connect." />
      ) : (
        <>
          <Reveal i={0}>
            <View style={{ alignItems: 'center', gap: space.sm, paddingTop: space.sm }}>
              <Orb />
              <T variant="overline">Wallet clean-up</T>
              {ready ? (
                <>
                  <Text style={{ fontFamily: fonts.display, fontSize: 52, letterSpacing: -2, color: colors.tealText }}>
                    {formatUsd(counted)}
                  </Text>
                  <T variant="h3" center>{`trapped in your wallet · ${formatSol(net)}`}</T>
                </>
              ) : (
                <View style={{ alignItems: 'center', gap: space.sm, alignSelf: 'stretch' }}>
                  <Skeleton height={52} width={180} radius={16} />
                  <Skeleton height={18} width={220} />
                  <T variant="small">Scanning your token accounts…</T>
                </View>
              )}
            </View>
          </Reveal>

          <Reveal i={1}>
            <Glass tint="rgba(20,184,166,0.06)">
              <Row style={{ alignItems: 'flex-start' }}>
                <Ionicons name="bulb-outline" size={18} color={colors.tealText} style={{ marginTop: 2 }} />
                <T variant="small" style={{ flex: 1 }}>
                  Solana lowered the rent token accounts need. Old accounts still hold the difference, and empty ones
                  hold all of it. Recovering it keeps every token you own.
                </T>
              </Row>
            </Glass>
          </Reveal>

          {ready ? (
            <Reveal i={2}>
              <Glass padding={space.md} style={{ paddingVertical: space.xs }}>
                {plan.selected.length === 0 ? (
                  <Row style={{ paddingVertical: space.md }}>
                    <IconBubble icon="checkmark-done" tone="profit" size={36} />
                    <T variant="label" style={{ flex: 1 }}>
                      Nothing to recover — your wallet is clean.
                    </T>
                  </Row>
                ) : null}
                {plan.selected.map((o, i) => (
                  <Animated.View
                    key={o.id}
                    entering={FadeInDown.delay(260 + 50 * i)
                      .springify()
                      .damping(17)}
                  >
                    {i > 0 ? <View style={{ height: 1, backgroundColor: colors.hairline, marginLeft: 48 }} /> : null}
                    <Row style={{ paddingVertical: space.md }}>
                      <IconBubble
                        icon={o.kind === 'withdraw_excess' ? 'layers-outline' : 'cube-outline'}
                        tone="teal"
                        size={36}
                        soft
                      />
                      <View style={{ flex: 1, gap: 2 }}>
                        <T variant="label">{o.kind === 'withdraw_excess' ? 'Trapped rent' : 'Empty account'}</T>
                        {o.symbol ? <T variant="small">{o.symbol}</T> : null}
                      </View>
                      <Text
                        style={{ fontFamily: fonts.displaySemi, fontSize: 15, color: colors.tealText }}
                      >{`+${formatSol(o.gainLamports)}`}</Text>
                    </Row>
                  </Animated.View>
                ))}
              </Glass>
            </Reveal>
          ) : null}

          {ready && plan.selected.length ? (
            <Reveal i={3}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                <Pill tone="neutral" icon="flash-outline">{`${plan.txCount} tx · one approval`}</Pill>
                <Pill tone="neutral" icon="receipt-outline">{`fee ${formatSol(plan.feeLamports)}`}</Pill>
                <Pill tone="teal" icon="pulse" live>
                  Rent read live
                </Pill>
              </View>
            </Reveal>
          ) : null}

          {scan.data?.excluded.length ? (
            <Row gap={6}>
              <Ionicons name="shield-checkmark-outline" size={14} color={colors.textMuted} />
              <T
                variant="small"
                style={{ flex: 1 }}
              >{`Left alone for safety: ${scan.data.excluded.length} account${scan.data.excluded.length > 1 ? 's' : ''} (frozen, NFTs, valuable or unverified tokens).`}</T>
            </Row>
          ) : null}

          {state === 'signing' ? <Steps steps={[{ label: 'Approve in your wallet', state: 'doing' }]} /> : null}
          {error ? <Banner tone="red" icon="alert-circle" title={error} /> : null}

          {ready && net > 0n ? (
            <Reveal i={4}>
              <SlideToConfirm
                tone="teal"
                icon="sparkles"
                label={`Slide to recover ${formatSol(net)}`}
                loading={state === 'signing'}
                onConfirm={recover}
              />
            </Reveal>
          ) : null}
        </>
      )}
    </Screen>
  )
}
