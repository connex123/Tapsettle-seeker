import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useMemo, useState } from 'react'
import { Linking, Share, Text, View } from 'react-native'

import { useMoney } from '@/data/hooks'
import { describeActivity } from '@/features/receipts/activity'
import { api, type ActivityItem } from '@/lib/api'
import type { FiatCode } from '@/lib/constants'
import { dayLabel, explorerTx, formatFiat, formatSol, shortAddress, timeLabel } from '@/lib/format'
import { receiptsFor } from '@/features/receipts/scope'
import { useReceipts, type Receipt } from '@/state/receipts'
import { useSettings } from '@/state/settings'
import { useWallet } from '@/state/wallet'
import { EmptyReceipts, Sparkline } from '@/ui/illustrations'
import {
  Attribution,
  Button,
  Glass,
  IconBubble,
  InkCard,
  NetworkPill,
  Pill,
  Row,
  Screen,
  SectionLabel,
  Stat,
  T,
  Title,
} from '@/ui/kit'
import { PressableScale, Reveal, Enter, Skeleton } from '@/ui/motion'
import { colors, fonts, space, type Tone } from '@/ui/theme'

function totalsByFiat(list: Receipt[], kind: Receipt['kind']) {
  const t = new Map<FiatCode, number>()
  for (const r of list)
    if (r.kind === kind && r.fiat && r.fiatAmount) t.set(r.fiat, (t.get(r.fiat) ?? 0) + Number(r.fiatAmount))
  return [...t].map(([f, v]) => formatFiat(v, f, { compact: true }))
}

const KIND: Record<Receipt['kind'], { icon: 'arrow-down' | 'arrow-up' | 'sparkles'; tone: Tone }> = {
  received: { icon: 'arrow-down', tone: 'profit' },
  paid: { icon: 'arrow-up', tone: 'brand' },
  recovered: { icon: 'sparkles', tone: 'teal' },
}

/** Plain-text receipt for the share sheet: readable in any chat app, with the chain link when there is one. */
function receiptText(r: Receipt, title: string, amount: string) {
  return [
    `TapSettle receipt: ${title.trim()}`,
    amount ? `Amount: ${amount.replace('−', '')}` : null,
    r.tokenLabel ? `Settled: ${r.tokenLabel}` : null,
    `When: ${new Date(r.at).toLocaleString('en')}`,
    r.demo ? 'Demo payment (no real funds moved)' : null,
    r.signature ? `On-chain: ${explorerTx(r.signature, r.cluster)}` : null,
  ]
    .filter(Boolean)
    .join('\n')
}

function ReceiptRow({ r, i }: { r: Receipt; i: number }) {
  const money = useMoney()
  const recovered = BigInt(r.recoveredLamports || '0')
  const k = KIND[r.kind]
  const amount =
    r.fiat && r.fiatAmount
      ? `${r.kind === 'received' ? '+' : '−'}${formatFiat(r.fiatAmount, r.fiat, { compact: true })}`
      : r.kind === 'recovered'
        ? `+${formatSol(recovered)}`
        : ''
  const title =
    r.kind === 'recovered'
      ? 'Wallet clean-up'
      : r.kind === 'paid'
        ? `Paid ${r.counterparty ?? ''}`
        : `Received${r.counterparty ? ` from ${r.counterparty}` : ''}`
  return (
    <Enter variant="up" delay={40 * i}>
      <PressableScale
        scaleTo={0.99}
        onPress={() => void Share.share({ message: receiptText(r, title, amount) }).catch(() => {})}
        accessibilityRole="button"
        accessibilityLabel={`${title} ${amount}. Share receipt`}
      >
        <Row style={{ alignItems: 'flex-start', paddingVertical: space.md }}>
          <IconBubble icon={k.icon} tone={k.tone} size={40} />
          <View style={{ flex: 1, gap: 4 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T variant="label" numberOfLines={1} style={{ flex: 1 }}>
                {title}
              </T>
              <Text
                style={{
                  fontFamily: fonts.displaySemi,
                  fontSize: 16,
                  color: r.kind === 'paid' ? colors.text : r.kind === 'received' ? colors.profitText : colors.tealText,
                }}
              >
                {amount}
              </Text>
            </Row>
            <T variant="small">{[timeLabel(r.at), r.tokenLabel].filter(Boolean).join(' · ')}</T>
            <Row gap={6} style={{ flexWrap: 'wrap' }}>
              {recovered > 0n && r.kind !== 'recovered' ? (
                <Pill tone="teal" icon="layers">{`+${formatSol(recovered)} recovered`}</Pill>
              ) : null}
              {r.profitUsedUsd ? (
                <Pill tone="profit" icon="trending-up">{`+${money(r.profitUsedUsd)} profit on ${r.profitToken}`}</Pill>
              ) : null}
              {r.demo ? <Pill tone="amber">Demo</Pill> : null}
              {r.signature ? (
                <PressableScale
                  sound="none"
                  onPress={() => Linking.openURL(explorerTx(r.signature!, r.cluster))}
                  accessibilityRole="link"
                  accessibilityLabel="View on Solscan"
                >
                  <Pill tone="blue" icon="open-outline">
                    Solscan
                  </Pill>
                </PressableScale>
              ) : null}
              <Pill tone="neutral" icon="share-outline">
                Share
              </Pill>
            </Row>
          </View>
        </Row>
      </PressableScale>
    </Enter>
  )
}

const CHAIN_TONE = {
  in: { icon: 'arrow-down', tone: 'profit', color: colors.profitText },
  out: { icon: 'arrow-up', tone: 'brand', color: colors.text },
  neutral: { icon: 'swap-horizontal', tone: 'neutral', color: colors.text },
  failed: { icon: 'close', tone: 'red', color: colors.textMuted },
} as const

/** One transaction from the wallet's on-chain history. */
function ChainRow({ a, cluster, i }: { a: ActivityItem; cluster: 'mainnet' | 'devnet'; i: number }) {
  const v = describeActivity(a)
  const k = CHAIN_TONE[v.tone]
  return (
    <Enter variant="up" delay={40 * i}>
      <PressableScale
        scaleTo={0.99}
        sound="none"
        onPress={() => Linking.openURL(explorerTx(a.signature, cluster))}
        accessibilityRole="link"
        accessibilityLabel={`${v.title} ${v.amounts.join(', ')}. View on Solscan`}
      >
        <Row style={{ alignItems: 'flex-start', paddingVertical: space.md }}>
          <IconBubble icon={k.icon} tone={k.tone} size={40} />
          <View style={{ flex: 1, gap: 4 }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <T variant="label" numberOfLines={1} style={{ flex: 1 }}>
                {v.title}
              </T>
              <View style={{ alignItems: 'flex-end' }}>
                {v.amounts.map((m) => (
                  <Text key={m} style={{ fontFamily: fonts.displaySemi, fontSize: 15, color: k.color }}>
                    {m}
                  </Text>
                ))}
              </View>
            </Row>
            <Row gap={6} style={{ flexWrap: 'wrap' }}>
              <T variant="small">{a.at ? timeLabel(a.at) : 'Pending'}</T>
              {a.tapsettle ? <Pill tone="neutral">TapSettle</Pill> : null}
              <Pill tone="blue" icon="open-outline">
                Solscan
              </Pill>
            </Row>
          </View>
        </Row>
      </PressableScale>
    </Enter>
  )
}

/** Payments per day for the last 7 days, oldest first. Wallet clean-ups are not payments. */
function lastWeek(times: number[]) {
  const days = Array.from({ length: 7 }, () => 0)
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  for (const at of times) {
    const diff = Math.floor((start.getTime() - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000)
    if (diff >= 0 && diff < 7) days[6 - diff]! += 1
  }
  return days
}

/** Group anything with a timestamp by day label, newest day first (input is newest first). */
function byDay<T>(list: T[], at: (x: T) => number | null) {
  const groups = new Map<string, T[]>()
  for (const x of list) {
    const t = at(x)
    const k = t ? dayLabel(t) : 'Pending'
    groups.set(k, [...(groups.get(k) ?? []), x])
  }
  return [...groups]
}

export default function Receipts() {
  const all = useReceipts()
  const money = useMoney()
  const settings = useSettings()
  const wallet = useWallet()
  const sample = settings.demo && !wallet.address
  const cluster = settings.cluster
  // Only what belongs to what the app is showing: demo receipts in Demo mode, this wallet's otherwise.
  const receipts = useMemo(
    () => receiptsFor(all, { sample, address: wallet.address, cluster }),
    [all, sample, wallet.address, cluster],
  )
  const activityQ = useQuery({
    queryKey: ['activity', wallet.address, cluster],
    enabled: !!wallet.address && !sample,
    queryFn: () => api.activity(wallet.address!, cluster),
    staleTime: 20_000,
    refetchInterval: 60_000,
  })
  // On-chain history the app didn't record itself (payments from other apps, transfers in, …).
  const known = useMemo(() => new Set(receipts.map((r) => r.signature).filter(Boolean)), [receipts])
  const chain = useMemo(
    () =>
      (activityQ.data?.items ?? []).filter(
        (a) => !known.has(a.signature) && !(a.direction === 'other' && !a.failed && a.tokens.length === 0),
      ),
    [activityQ.data, known],
  )

  const [chartW, setChartW] = useState(0)
  const recovered = receipts.reduce((s, r) => s + BigInt(r.recoveredLamports || '0'), 0n)
  const profit = receipts.reduce((s, r) => s + (r.profitUsedUsd ?? 0), 0)
  const paid = totalsByFiat(receipts, 'paid')
  const received = totalsByFiat(receipts, 'received')
  const week = useMemo(
    () =>
      lastWeek([
        ...receipts.filter((r) => r.kind !== 'recovered').map((r) => r.at),
        ...chain.filter((a) => a.at && (a.direction === 'in' || a.direction === 'out')).map((a) => a.at!),
      ]),
    [receipts, chain],
  )
  const weekCount = week.reduce((a, b) => a + b, 0)
  const groups = byDay(receipts, (r) => r.at)
  const chainGroups = byDay(chain, (a) => a.at)
  const disconnected = !sample && !wallet.address

  return (
    <Screen tabbed aurora="receipts" footer={<Attribution />}>
      <Reveal i={0}>
        <Title
          sub={sample ? 'Sample wallet' : wallet.address ? `Wallet ${shortAddress(wallet.address)}` : 'Activity'}
          right={disconnected ? null : <NetworkPill demo={sample} cluster={cluster} />}
        >
          Receipts
        </Title>
      </Reveal>

      {disconnected ? (
        <Reveal i={1}>
          <Glass padding={space.xl}>
            <View style={{ alignItems: 'center', gap: space.sm }}>
              <EmptyReceipts />
              <T variant="h3">Connect your wallet</T>
              <T variant="small" center>
                Your payments and your wallet’s on-chain history show up here once a wallet is connected.
              </T>
              <View style={{ alignSelf: 'stretch', marginTop: space.sm }}>
                <Button size="md" icon="wallet-outline" onPress={() => router.navigate('/profile')}>
                  Connect wallet
                </Button>
              </View>
            </View>
          </Glass>
        </Reveal>
      ) : (
        <>
          <Reveal i={1}>
            <InkCard>
              <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <View style={{ gap: 2 }}>
                  <T variant="overline" style={{ color: colors.onInkFaint }}>
                    Last 7 days
                  </T>
                  <Text style={{ fontFamily: fonts.display, fontSize: 34, color: '#fff', letterSpacing: -1 }}>
                    {weekCount}
                    <Text
                      style={{ fontFamily: fonts.medium, fontSize: 15, color: colors.onInkMuted }}
                    >{`  payment${weekCount === 1 ? '' : 's'}`}</Text>
                  </Text>
                </View>
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 18,
                    backgroundColor: 'rgba(255,255,255,0.12)',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Ionicons name="pulse" size={18} color="#fff" />
                </View>
              </Row>
              <View onLayout={(e) => setChartW(e.nativeEvent.layout.width)} style={{ height: 60 }}>
                {chartW ? <Sparkline values={week} width={chartW} height={60} color="#FFFFFF" /> : null}
              </View>
              <View style={{ height: 1, backgroundColor: 'rgba(255,255,255,0.1)' }} />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: space.lg }}>
                <Stat dark label="Paid" value="—" lines={paid} />
                <Stat dark label="Received" value="—" lines={received} />
                <Stat dark label="Recovered" value={recovered > 0n ? formatSol(recovered) : '—'} />
                <Stat dark label="Profit spent" value={profit > 0 ? money(profit) : '—'} />
              </View>
            </InkCard>
          </Reveal>

          {receipts.length === 0 && (sample || (!activityQ.isLoading && chain.length === 0 && !activityQ.isError)) ? (
            <Reveal i={2}>
              <Glass padding={space.xl}>
                <View style={{ alignItems: 'center', gap: space.sm }}>
                  <EmptyReceipts />
                  <T variant="h3">No payments yet</T>
                  <T variant="small" center>
                    {sample
                      ? 'Sample payments you make in Demo mode land here. No real funds move.'
                      : 'Every payment you make or receive lands here, with a link to the chain.'}
                  </T>
                  <View style={{ alignSelf: 'stretch', marginTop: space.sm }}>
                    <Button size="md" icon="scan" onPress={() => router.navigate('/pay')}>
                      Make a payment
                    </Button>
                  </View>
                </View>
              </Glass>
            </Reveal>
          ) : null}

          {groups.map(([day, list], gi) => (
            <Reveal key={day} i={2 + gi} style={{ gap: space.sm }}>
              <SectionLabel>{gi === 0 ? `In TapSettle · ${day}` : day}</SectionLabel>
              <Glass padding={space.md} style={{ paddingVertical: 0 }}>
                <View style={{ gap: 0 }}>
                  {list.map((r, i) => (
                    <View key={r.id}>
                      {i > 0 ? <View style={{ height: 1, backgroundColor: colors.hairline, marginLeft: 52 }} /> : null}
                      <ReceiptRow r={r} i={i} />
                    </View>
                  ))}
                </View>
              </Glass>
            </Reveal>
          ))}

          {sample ? null : activityQ.isLoading ? (
            <Reveal i={3} style={{ gap: space.sm }}>
              <SectionLabel>From your wallet</SectionLabel>
              <Glass>
                <Skeleton height={44} />
                <Skeleton height={44} />
              </Glass>
            </Reveal>
          ) : activityQ.isError ? (
            <Reveal i={3} style={{ gap: space.sm }}>
              <SectionLabel>From your wallet</SectionLabel>
              <Glass>
                <T variant="small">Couldn’t load your wallet’s history right now.</T>
                <Button size="md" variant="secondary" onPress={() => void activityQ.refetch()}>
                  Try again
                </Button>
              </Glass>
            </Reveal>
          ) : (
            chainGroups.map(([day, list], gi) => (
              <Reveal key={`c-${day}`} i={3 + gi} style={{ gap: space.sm }}>
                <SectionLabel>{gi === 0 ? `From your wallet · ${day}` : day}</SectionLabel>
                <Glass padding={space.md} style={{ paddingVertical: 0 }}>
                  <View style={{ gap: 0 }}>
                    {list.map((a, i) => (
                      <View key={a.signature}>
                        {i > 0 ? (
                          <View style={{ height: 1, backgroundColor: colors.hairline, marginLeft: 52 }} />
                        ) : null}
                        <ChainRow a={a} cluster={cluster} i={i} />
                      </View>
                    ))}
                  </View>
                </Glass>
              </Reveal>
            ))
          )}
        </>
      )}
    </Screen>
  )
}
