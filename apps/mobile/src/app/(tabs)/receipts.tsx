import Ionicons from '@expo/vector-icons/Ionicons'
import { Linking, Pressable, View } from 'react-native'

import type { FiatCode } from '@/lib/constants'
import { dayLabel, explorerTx, formatFiat, formatSol, formatUsd, timeLabel } from '@/lib/format'
import { useReceipts, type Receipt } from '@/state/receipts'
import { Attribution, Card, Pill, Row, Screen, T, Title } from '@/ui/kit'
import { colors, space } from '@/ui/theme'

function totalsByFiat(list: Receipt[], kind: Receipt['kind']) {
  const t = new Map<FiatCode, number>()
  for (const r of list)
    if (r.kind === kind && r.fiat && r.fiatAmount) t.set(r.fiat, (t.get(r.fiat) ?? 0) + Number(r.fiatAmount))
  return [...t].map(([f, v]) => formatFiat(v, f, { compact: true })).join(' + ')
}

function ReceiptRow({ r }: { r: Receipt }) {
  const recovered = BigInt(r.recoveredLamports || '0')
  const icon = r.kind === 'received' ? 'arrow-down' : r.kind === 'paid' ? 'arrow-up' : 'layers'
  const tint = r.kind === 'received' ? colors.profit : r.kind === 'paid' ? colors.text : colors.teal
  return (
    <View style={{ flexDirection: 'row', gap: space.md, paddingVertical: space.md }}>
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          backgroundColor: '#F1F5F9',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name={icon} size={20} color={tint} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T variant="label" numberOfLines={1} style={{ flex: 1 }}>
            {r.kind === 'recovered'
              ? 'Wallet clean-up'
              : r.kind === 'paid'
                ? `Paid ${r.counterparty ?? ''}`
                : `Received${r.counterparty ? ` from ${r.counterparty}` : ''}`}
          </T>
          <T variant="label">
            {r.fiat && r.fiatAmount
              ? `${r.kind === 'received' ? '+' : ''}${formatFiat(r.fiatAmount, r.fiat, { compact: true })}`
              : r.kind === 'recovered'
                ? `+${formatSol(recovered)}`
                : ''}
          </T>
        </Row>
        <T variant="small">{[timeLabel(r.at), r.tokenLabel].filter(Boolean).join(' · ')}</T>
        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
          {recovered > 0n && r.kind !== 'recovered' ? (
            <Pill tone="teal">{`+${formatSol(recovered)} recovered`}</Pill>
          ) : null}
          {r.profitUsedUsd ? (
            <Pill
              tone="profit"
              icon="trending-up"
            >{`Used +${formatUsd(r.profitUsedUsd)} of profit on ${r.profitToken}`}</Pill>
          ) : null}
          {r.demo ? <Pill tone="amber">Demo</Pill> : null}
          {r.signature ? (
            <Pill tone="blue" icon="open-outline">
              Solscan
            </Pill>
          ) : null}
        </Row>
      </View>
    </View>
  )
}

export default function Receipts() {
  const receipts = useReceipts()
  const recovered = receipts.reduce((s, r) => s + BigInt(r.recoveredLamports || '0'), 0n)
  const profit = receipts.reduce((s, r) => s + (r.profitUsedUsd ?? 0), 0)
  const paid = totalsByFiat(receipts, 'paid')
  const received = totalsByFiat(receipts, 'received')

  const groups = new Map<string, Receipt[]>()
  for (const r of receipts) {
    const k = dayLabel(r.at)
    groups.set(k, [...(groups.get(k) ?? []), r])
  }

  return (
    <Screen footer={<Attribution />}>
      <Title>Receipts</Title>
      <Card>
        <Row style={{ flexWrap: 'wrap' }} gap={space.lg}>
          <View style={{ gap: 2 }}>
            <T variant="small">Paid</T>
            <T variant="h3">{paid || '—'}</T>
          </View>
          <View style={{ gap: 2 }}>
            <T variant="small">Received</T>
            <T variant="h3">{received || '—'}</T>
          </View>
          <View style={{ gap: 2 }}>
            <T variant="small">Recovered</T>
            <T variant="h3" style={{ color: colors.tealText }}>
              {recovered > 0n ? formatSol(recovered) : '—'}
            </T>
          </View>
          {profit > 0 ? (
            <View style={{ gap: 2 }}>
              <T variant="small">Profit spent</T>
              <T variant="h3" style={{ color: colors.profitText }}>
                {formatUsd(profit)}
              </T>
            </View>
          ) : null}
        </Row>
      </Card>

      {receipts.length === 0 ? (
        <Card style={{ alignItems: 'center', paddingVertical: space.xxl }}>
          <Ionicons name="receipt-outline" size={36} color={colors.textMuted} />
          <T variant="muted">Your payments will show up here.</T>
        </Card>
      ) : (
        [...groups].map(([day, list]) => (
          <View key={day} style={{ gap: space.xs }}>
            <T variant="small" style={{ fontWeight: '600' }}>
              {day}
            </T>
            <Card style={{ paddingVertical: space.xs, gap: 0 }}>
              {list.map((r) => (
                <Pressable
                  key={r.id}
                  disabled={!r.signature}
                  onPress={() => r.signature && Linking.openURL(explorerTx(r.signature, r.cluster))}
                >
                  <ReceiptRow r={r} />
                </Pressable>
              ))}
            </Card>
          </View>
        ))
      )}
    </Screen>
  )
}
