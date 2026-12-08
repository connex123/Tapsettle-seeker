import Ionicons from '@expo/vector-icons/Ionicons'
import { LinearGradient } from 'expo-linear-gradient'
import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'

import type { ReclaimOption, ReclaimPlan, ScanResult } from '@/features/shortfall/types'
import { formatSol, formatUsd, lamportsToSol } from '@/lib/format'
import { Glass, IconBubble, Pill, Row, T } from '@/ui/kit'
import { PressableScale, Skeleton } from '@/ui/motion'
import { colors, gradients, motion, space } from '@/ui/theme'

const KIND_LABEL: Record<ReclaimOption['kind'], string> = {
  withdraw_excess: 'Trapped rent',
  close_empty: 'Empty account',
  unwrap: 'Unwrap SOL',
  burn_close: 'Burn dust & close',
}
const KIND_ICON: Record<
  ReclaimOption['kind'],
  'layers-outline' | 'cube-outline' | 'swap-horizontal' | 'flame-outline'
> = {
  withdraw_excess: 'layers-outline',
  close_empty: 'cube-outline',
  unwrap: 'swap-horizontal',
  burn_close: 'flame-outline',
}

const EXCLUDED_COPY: Record<string, string> = {
  frozen: 'frozen',
  nft: 'NFT',
  withheld_fee: 'has withheld fees',
  protected: 'worth keeping',
  foreign_close_authority: 'not closable by you',
  not_evaluated: 'no safety data',
}

function Coverage({ frac, covered }: { frac: number; covered: boolean }) {
  const w = useSharedValue(0)
  useEffect(() => {
    w.value = withSpring(Math.max(0.04, Math.min(1, frac)), motion.springSoft)
  }, [frac, w])
  const bar = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }))
  return (
    <View style={{ height: 10, borderRadius: 5, backgroundColor: 'rgba(15,23,42,0.07)', overflow: 'hidden' }}>
      <Animated.View style={[{ height: '100%', borderRadius: 5, overflow: 'hidden' }, bar]}>
        <LinearGradient
          colors={covered ? gradients.teal : gradients.amber}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  )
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
  void forced
  const usd = (l: bigint) => (solUsd ? ` · ${formatUsd(lamportsToSol(l) * solUsd)}` : '')
  const selectedIds = new Set(plan?.selected.map((o) => o.id))
  // Show the chosen options plus every opt-in option (unwrap / unindexed) the user may tick.
  const visible = scan ? scan.options.filter((o) => selectedIds.has(o.id) || !o.autoSelectable) : []
  const need = Number(shortLamports)
  const got = plan ? Number(plan.covered ? shortLamports : shortLamports - plan.remainingLamports) : 0
  return (
    <Glass tint="rgba(14,165,164,0.07)">
      <Row>
        <IconBubble icon="layers" tone="teal" />
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="h3">Shortfall Cover</T>
          <T variant="small">A little short on SOL — we’ll recover some from your wallet.</T>
        </View>
        <Pill tone="teal">{`Need ${formatSol(shortLamports)}`}</Pill>
      </Row>

      {plan ? <Coverage frac={need ? got / need : 1} covered={plan.covered} /> : null}

      {loading ? (
        <View style={{ gap: space.sm }}>
          <Skeleton height={56} radius={16} />
          <Skeleton height={56} radius={16} />
        </View>
      ) : null}

      {visible.map((o, i) => {
        const on = selectedIds.has(o.id)
        const burn = o.kind === 'burn_close'
        return (
          <Animated.View
            key={o.id}
            entering={FadeInDown.delay(i * 50)
              .springify()
              .damping(16)}
          >
            <PressableScale
              onPress={() => onToggle(o.id)}
              sound="select"
              scaleTo={0.98}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.md,
                padding: space.md,
                borderRadius: 16,
                backgroundColor: burn ? 'rgba(239,68,68,0.07)' : 'rgba(255,255,255,0.75)',
                borderWidth: 1,
                borderColor: on ? (burn ? 'rgba(239,68,68,0.4)' : 'rgba(14,165,164,0.45)') : 'rgba(255,255,255,0.9)',
              }}
            >
              <IconBubble icon={KIND_ICON[o.kind]} tone={burn ? 'red' : 'teal'} size={34} soft />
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
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <T variant="number" style={{ fontSize: 14, color: burn ? colors.redText : colors.tealText }}>
                  {`+${formatSol(o.gainLamports)}`}
                </T>
                <Ionicons
                  name={on ? 'checkmark-circle' : 'ellipse-outline'}
                  size={20}
                  color={on ? (burn ? colors.red : colors.teal) : colors.textMuted}
                />
              </View>
            </PressableScale>
          </Animated.View>
        )
      })}

      {plan ? (
        <View style={{ gap: 4 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row gap={6}>
              <Ionicons
                name={plan.covered ? 'checkmark-circle' : 'alert-circle'}
                size={16}
                color={plan.covered ? colors.teal : colors.red}
              />
              <T variant="label" style={{ color: plan.covered ? colors.tealText : colors.redText }}>
                {plan.covered ? 'Covered' : 'Still short'}
              </T>
            </Row>
            <T variant="number" style={{ fontSize: 15, color: plan.covered ? colors.tealText : colors.redText }}>
              {plan.covered
                ? `+${formatSol(plan.netLamports)}${usd(plan.netLamports)}`
                : `${formatSol(plan.remainingLamports)}${usd(plan.remainingLamports)}`}
            </T>
          </Row>
          <T variant="small">{`${plan.txCount} clean-up transaction${plan.txCount === 1 ? '' : 's'} · fee ${formatSol(plan.feeLamports)} · rent read live from Solana`}</T>
          {!plan.covered ? (
            <T variant="small" style={{ color: colors.redText }}>
              Not enough even with clean-up. Add a little SOL or choose another token.
            </T>
          ) : null}
        </View>
      ) : null}
      {scan?.excluded.length ? (
        <Row gap={6} style={{ alignItems: 'flex-start' }}>
          <Ionicons name="lock-closed" size={13} color={colors.textMuted} style={{ marginTop: 2 }} />
          <T
            variant="small"
            style={{ flex: 1 }}
          >{`Never touched: ${scan.excluded.map((e) => `${e.symbol ?? 'token'} (${EXCLUDED_COPY[e.reason] ?? e.reason})`).join(', ')}`}</T>
        </Row>
      ) : null}
    </Glass>
  )
}
