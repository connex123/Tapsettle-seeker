import { useState } from 'react'
import { Pressable, View } from 'react-native'

import type { PayableToken, PayableTokens } from '@/lib/api'
import { formatUsd } from '@/lib/format'
import { Card, Pill, Row, T } from '@/ui/kit'
import { colors, space } from '@/ui/theme'

const BLOCK_COPY: Record<NonNullable<PayableToken['blockReason']>, string> = {
  impostor: 'Fake copy of a known token',
  honeypot: 'Can’t be sold (honeypot)',
  illiquid: 'Too little liquidity',
  low_trust: 'Low trust score',
  unverified: 'No safety data',
}

function TokenRow({ t, selected, onPress }: { t: PayableToken; selected: boolean; onPress: () => void }) {
  const disabled = !t.coversTarget
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        padding: space.md,
        borderRadius: 16,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? colors.text : colors.border,
        backgroundColor: colors.surface,
        opacity: disabled ? 0.5 : 1,
      }}
    >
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
        <T variant="label">{t.symbol.slice(0, 3)}</T>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Row gap={space.sm}>
          <T variant="label">{t.symbol}</T>
          {t.pnlPct !== null && t.pnlPct > 0 ? <Pill tone="profit">{`+${t.pnlPct.toFixed(1)}%`}</Pill> : null}
          {t.isSettlementAsset ? <Pill tone="blue">No swap</Pill> : null}
        </Row>
        <T variant="small" numberOfLines={1}>
          {disabled ? 'Not enough for this bill' : t.headline}
        </T>
      </View>
      <T variant="label">{formatUsd(t.valueUsd)}</T>
    </Pressable>
  )
}

export function TokenPicker({
  data,
  selected,
  onSelect,
}: {
  data: PayableTokens
  selected: string | null
  onSelect: (mint: string) => void
}) {
  const [showBlocked, setShowBlocked] = useState(false)
  const featured = data.featured && data.featured.coversTarget ? data.featured : null
  const rest = [...data.buckets.profit, ...data.buckets.ready].filter((t) => t.mint !== featured?.mint)
  return (
    <View style={{ gap: space.sm }}>
      <T variant="h3">Pay with</T>
      {featured ? (
        <Pressable
          onPress={() => onSelect(featured.mint)}
          accessibilityRole="radio"
          accessibilityState={{ selected: selected === featured.mint }}
        >
          <Card
            tone="profit"
            style={{ borderWidth: 2, borderColor: selected === featured.mint ? colors.profit : colors.profitSoft }}
          >
            <Row style={{ justifyContent: 'space-between' }}>
              <T variant="h3" style={{ color: colors.profitText }}>
                {`${featured.symbol} · up +${featured.pnlPct?.toFixed(1)}%`}
              </T>
              <T variant="label" style={{ color: colors.profitText }}>
                {formatUsd(featured.valueUsd)}
              </T>
            </Row>
            <T variant="small" style={{ color: colors.profitText }}>
              Pay from profits — spend gains, keep your stack.
            </T>
          </Card>
        </Pressable>
      ) : null}
      {rest.map((t) => (
        <TokenRow key={t.mint} t={t} selected={selected === t.mint} onPress={() => onSelect(t.mint)} />
      ))}
      {data.buckets.blocked.length ? (
        <Pressable onPress={() => setShowBlocked((v) => !v)} style={{ paddingVertical: space.sm }}>
          <T variant="small">
            {`${data.buckets.blocked.length} token${data.buckets.blocked.length > 1 ? 's' : ''} hidden for your safety ${showBlocked ? '▴' : '▾'}`}
          </T>
        </Pressable>
      ) : null}
      {showBlocked
        ? data.buckets.blocked.map((t) => (
            <Row key={t.mint} style={{ paddingHorizontal: space.md }}>
              <Pill tone="red" icon="warning-outline">
                {t.symbol}
              </Pill>
              <T variant="small" style={{ flex: 1 }}>
                {t.blockReason ? BLOCK_COPY[t.blockReason] : t.headline}
              </T>
            </Row>
          ))
        : null}
    </View>
  )
}
