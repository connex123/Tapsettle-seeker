import Ionicons from '@expo/vector-icons/Ionicons'
import { Pressable, View } from 'react-native'

import type { ReclaimOption, ReclaimPlan, ScanResult } from '@/features/shortfall/types'
import { formatSol, formatUsd, lamportsToSol } from '@/lib/format'
import { Card, Pill, Row, T } from '@/ui/kit'
import { colors, space } from '@/ui/theme'

const KIND_LABEL: Record<ReclaimOption['kind'], string> = {
  withdraw_excess: 'Trapped rent',
  close_empty: 'Empty account',
  unwrap: 'Unwrap SOL',
  burn_close: 'Burn dust & close',
}

const EXCLUDED_COPY: Record<string, string> = {
  frozen: 'frozen',
  nft: 'NFT',
  withheld_fee: 'has withheld fees',
  protected: 'worth keeping',
  foreign_close_authority: 'not closable by you',
  not_evaluated: 'no safety data',
}

export function ShortfallSheet({
  shortLamports,
  scan,
  plan,
  forced,
  onToggle,
  solUsd,
  loading,
}: {
  shortLamports: bigint
  scan: ScanResult | null
  plan: ReclaimPlan | null
  forced: Set<string>
  onToggle: (id: string) => void
  solUsd: number | null
  loading: boolean
}) {
  const usd = (l: bigint) => (solUsd ? ` · ${formatUsd(lamportsToSol(l) * solUsd)}` : '')
  const selectedIds = new Set(plan?.selected.map((o) => o.id))
  // Show the chosen options plus every opt-in option (unwrap / unindexed) the user may tick.
  const visible = scan ? scan.options.filter((o) => selectedIds.has(o.id) || !o.autoSelectable) : []
  return (
    <Card tone="teal" style={{ gap: space.md }}>
      <Row>
        <Ionicons name="layers" size={22} color={colors.teal} />
        <T variant="h3" style={{ color: colors.tealText, flex: 1 }}>
          Shortfall Cover
        </T>
        <Pill tone="teal">{`Need ${formatSol(shortLamports)}`}</Pill>
      </Row>
      <T variant="small" style={{ color: colors.tealText }}>
        You’re a little short on SOL for this payment. We can recover SOL locked in your wallet — nothing you value is
        touched.
      </T>
      {loading ? <T variant="small">Scanning your wallet…</T> : null}
      {visible.map((o) => {
        const on = selectedIds.has(o.id)
        const burn = o.kind === 'burn_close'
        return (
          <Pressable
            key={o.id}
            onPress={() => onToggle(o.id)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.md,
              padding: space.md,
              borderRadius: 14,
              backgroundColor: burn ? colors.redSoft : colors.surface,
            }}
          >
            <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={burn ? colors.red : colors.teal} />
            <View style={{ flex: 1, gap: 2 }}>
              <T variant="label" style={burn ? { color: colors.redText } : undefined}>
                {`${KIND_LABEL[o.kind]}${o.symbol ? ` · ${o.symbol}` : ''}`}
              </T>
              <T variant="small" numberOfLines={2}>
                {burn
                  ? `Destroys ${o.account.uiAmount} ${o.symbol ?? 'tokens'} (${formatUsd(o.valueLostUsd)})`
                  : o.note}
              </T>
            </View>
            <T variant="label">{`+${formatSol(o.gainLamports)}`}</T>
          </Pressable>
        )
      })}
      {plan ? (
        <View style={{ gap: 4 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="label" style={{ color: colors.tealText }}>
              {plan.covered ? 'Covered' : 'Still short'}
            </T>
            <T variant="label" style={{ color: plan.covered ? colors.tealText : colors.redText }}>
              {plan.covered
                ? `+${formatSol(plan.netLamports)}${usd(plan.netLamports)}`
                : `${formatSol(plan.remainingLamports)}${usd(plan.remainingLamports)}`}
            </T>
          </Row>
          <T variant="small">{`${plan.txCount} clean-up transaction${plan.txCount === 1 ? '' : 's'} · network fee ${formatSol(plan.feeLamports)} · rent amounts read live from Solana`}</T>
          {!plan.covered ? (
            <T variant="small" style={{ color: colors.redText }}>
              Not enough even with clean-up. Add a little SOL or choose another token.
            </T>
          ) : null}
        </View>
      ) : null}
      {scan?.excluded.length ? (
        <T variant="small">{`Never touched: ${scan.excluded.map((e) => `${e.symbol ?? 'token'} (${EXCLUDED_COPY[e.reason] ?? e.reason})`).join(', ')}`}</T>
      ) : null}
    </Card>
  )
}
