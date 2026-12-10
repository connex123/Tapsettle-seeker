import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useMemo, useState, type ComponentProps } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { useFx, useMoney } from '@/data/hooks'
import { usePortfolio } from '@/data/market'
import { DEMO_MERCHANT, DEMO_PAYER } from '@/demo/fixtures'
import { loadReclaimOptions, planRecoverSafe } from '@/features/checkout/engine'
import { summarize } from '@/features/wallet/portfolio'
import { api } from '@/lib/api'
import type { FiatCode } from '@/lib/constants'
import { formatFiat, formatToken, lamportsToSol } from '@/lib/format'
import { useSettings } from '@/state/settings'
import { useWallet } from '@/state/wallet'
import { feel } from '@/ui/feedback'
import { Button } from '@/ui/kit'
import { PressableScale, Skeleton } from '@/ui/motion'
import { colors, fonts, radius, space, toneColors, type Tone } from '@/ui/theme'

type Icon = ComponentProps<typeof Ionicons>['name']

/** A typical bill in each currency, for the live conversion example. */
export function sampleBill(fiat: FiatCode): string {
  return SAMPLE_BILLS[fiat]
}
const SAMPLE_BILLS: Record<FiatCode, string> = {
  USD: '12.50',
  EUR: '11.50',
  GBP: '9.80',
  NGN: '15000',
  PHP: '650',
  BRL: '62',
  CAD: '17',
  AUD: '19',
}

/** Create a demo payment request (devnet, no real funds) and return its Solana Pay URI. */
async function demoRequest(fiat: FiatCode) {
  return api.createIntent({
    merchant: DEMO_MERCHANT,
    settlementAsset: 'USDC',
    fiat,
    fiatAmount: sampleBill(fiat),
    label: 'Ada’s Kitchen (demo)',
    cluster: 'devnet',
    demo: true,
  })
}

function Feature({
  icon,
  title,
  value,
  valueTone,
  loading,
  caption,
  cta,
  onPress,
  busy,
  last,
}: {
  icon: Icon
  title: string
  value: string
  valueTone?: Tone
  loading?: boolean
  caption: string
  cta: string
  onPress: () => void
  busy?: boolean
  last?: boolean
}) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={busy}
      scaleTo={0.99}
      style={[st.row, !last && st.rowDivider]}
      accessibilityRole="button"
      accessibilityLabel={`${title}: ${value}. ${cta}`}
    >
      <View style={st.icon}>
        <Ionicons name={icon} size={18} color={colors.text} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={st.title}>{title}</Text>
        <Text style={st.caption} numberOfLines={1}>
          {busy ? 'Opening…' : caption}
        </Text>
      </View>
      {loading ? (
        <Skeleton height={18} width={56} />
      ) : (
        <Text
          style={[st.value, valueTone && { color: toneColors[valueTone].fg }]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {value}
        </Text>
      )}
      <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
    </PressableScale>
  )
}

/**
 * First-glance showcase: what TapSettle does that other wallets don't, each with a live number
 * from this wallet (or the demo wallet) and a one-tap demo.
 */
export function Showcase() {
  const settings = useSettings()
  const wallet = useWallet()
  const fx = useFx(settings.fiat)
  const money = useMoney()
  const portfolio = usePortfolio()
  const [busy, setBusy] = useState<'sample' | 'fake' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const sample = settings.demo && !wallet.address
  const owner = wallet.address ?? (sample ? DEMO_PAYER : null)
  const solUsd = fx.data?.pricesUsd.SOL
  // Same key as the Recover screen, so the number matches and loads once.
  const reclaim = useQuery({
    queryKey: ['reclaim', owner, settings.cluster, sample],
    enabled: !!owner && !!solUsd,
    queryFn: () => loadReclaimOptions({ owner: owner!, cluster: settings.cluster, demo: sample, solUsd: solUsd! }),
    staleTime: 60_000,
  })
  const trappedUsd = useMemo(() => {
    if (!reclaim.data || !solUsd) return null
    return lamportsToSol(planRecoverSafe(reclaim.data.options).netLamports) * solUsd
  }, [reclaim.data, solUsd])
  const profitUsd = useMemo(
    () => (portfolio.data ? summarize(portfolio.data).spendableProfitUsd : null),
    [portfolio.data],
  )

  const bill = sampleBill(settings.fiat)
  const usdc = fx.data ? Number(bill) / fx.data.prices.USDC : null

  const go = async (kind: 'sample' | 'fake') => {
    setBusy(kind)
    setError(null)
    try {
      const intent = await demoRequest(settings.fiat)
      // Fake sticker: same request, but the money would go to someone else's wallet.
      const uri = kind === 'fake' ? intent.uri.replace(intent.merchant.address, DEMO_PAYER) : intent.uri
      router.push({ pathname: '/checkout', params: { uri, from: kind === 'fake' ? 'fake' : undefined } })
    } catch {
      feel.error()
      setError('Couldn’t reach TapSettle. Check your connection and try again.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <View style={{ gap: space.lg }}>
      <View style={st.hero}>
        <Text style={st.heroTitle}>Pay with any token. The merchant gets the exact amount.</Text>
        <Text style={st.heroBody}>
          TapSettle spends your gains first, blocks swapped QR codes, and finds SOL stuck in old accounts.
        </Text>
        <Button icon="play" loading={busy === 'sample'} onPress={() => void go('sample')}>
          Try a sample payment
        </Button>
        {error ? <Text style={st.heroError}>{error}</Text> : null}
      </View>

      <View style={{ gap: space.sm }}>
        <Text style={st.section}>What makes it different</Text>
        <View style={st.list}>
          <Feature
            icon="trending-up"
            title="Pay from profits"
            value={profitUsd !== null ? (profitUsd > 0 ? `+${money(profitUsd)}` : money(0)) : 'Gains first'}
            valueTone={profitUsd ? 'profit' : undefined}
            loading={!!portfolio.owner && portfolio.isLoading}
            caption="Gains are spent first"
            cta="See your wallet"
            onPress={() => router.navigate('/wallet')}
          />
          <Feature
            icon="shield-checkmark-outline"
            title="Fake-QR shield"
            value="Try it"
            caption="Swapped codes are stopped"
            cta="Try a fake QR"
            busy={busy === 'fake'}
            onPress={() => void go('fake')}
          />
          <Feature
            icon="sparkles-outline"
            title="Trapped SOL"
            value={trappedUsd !== null ? money(trappedUsd) : 'Check'}
            loading={!!owner && reclaim.isLoading}
            caption="In empty token accounts"
            cta="Recover it"
            onPress={() => router.push('/recover')}
          />
          <Feature
            icon="globe-outline"
            title="Any currency"
            value={formatFiat(Number(bill), settings.fiat, { compact: true })}
            caption={usdc !== null ? `= ${formatToken(usdc, 'USDC')} live` : 'Settles in USDC'}
            cta="Charge someone"
            onPress={() => router.navigate('/receive')}
            last
          />
        </View>
      </View>
    </View>
  )
}

const st = StyleSheet.create({
  hero: {
    borderRadius: radius.card,
    padding: space.xl,
    gap: space.md,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: colors.hairline,
  },
  heroTitle: { fontFamily: fonts.display, fontSize: 24, lineHeight: 30, letterSpacing: -0.7, color: colors.text },
  heroBody: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.textSecondary, marginBottom: 4 },
  heroError: { fontFamily: fonts.medium, fontSize: 13, color: colors.redText },
  section: { fontFamily: fonts.medium, fontSize: 13, color: colors.textMuted, paddingHorizontal: 4 },
  list: {
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: colors.hairline,
    paddingHorizontal: space.lg,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 14 },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth * 2, borderBottomColor: colors.hairline },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.fill,
  },
  title: { fontFamily: fonts.semibold, fontSize: 15, letterSpacing: -0.1, color: colors.text },
  caption: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted },
  value: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text, maxWidth: 96 },
})
