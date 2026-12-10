import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { LinearGradient } from 'expo-linear-gradient'
import { router } from 'expo-router'
import { useMemo, useState, type ComponentProps } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { useFx } from '@/data/hooks'
import { usePortfolio } from '@/data/market'
import { DEMO_MERCHANT, DEMO_PAYER } from '@/demo/fixtures'
import { loadReclaimOptions, planRecoverSafe } from '@/features/checkout/engine'
import { summarize } from '@/features/wallet/portfolio'
import { api } from '@/lib/api'
import type { FiatCode } from '@/lib/constants'
import { formatFiat, formatToken, formatUsd, lamportsToSol } from '@/lib/format'
import { useSettings } from '@/state/settings'
import { useWallet } from '@/state/wallet'
import { feel } from '@/ui/feedback'
import { Button } from '@/ui/kit'
import { PressableScale, Skeleton } from '@/ui/motion'
import { colors, fonts, shadows, space, toneColors, type Tone } from '@/ui/theme'

type Icon = ComponentProps<typeof Ionicons>['name']

/** A typical bill in each currency, for the live conversion example. */
export function sampleBill(fiat: FiatCode): string {
  return fiat === 'NGN' ? '15000' : fiat === 'PHP' ? '650' : fiat === 'BRL' ? '60' : '12.50'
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
  tone,
  kicker,
  value,
  loading,
  caption,
  cta,
  onPress,
  busy,
}: {
  icon: Icon
  tone: Tone
  kicker: string
  value: string
  loading?: boolean
  caption: string
  cta: string
  onPress: () => void
  busy?: boolean
}) {
  const c = toneColors[tone]
  return (
    <PressableScale
      onPress={onPress}
      disabled={busy}
      scaleTo={0.96}
      style={st.card}
      accessibilityRole="button"
      accessibilityLabel={`${kicker}. ${cta}`}
    >
      <View style={[st.icon, { boxShadow: `0px 6px 14px ${c.solid}55` }]}>
        <LinearGradient
          colors={c.gradient as unknown as [string, string]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <Ionicons name={icon} size={18} color="#fff" />
      </View>
      <Text style={st.kicker}>{kicker}</Text>
      {loading ? (
        <Skeleton height={22} width={90} />
      ) : (
        <Text style={[st.value, { color: c.fg }]} numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </Text>
      )}
      <Text style={st.caption} numberOfLines={2}>
        {caption}
      </Text>
      <View style={st.ctaRow}>
        <Text style={[st.cta, { color: c.fg }]}>{busy ? 'Opening…' : cta}</Text>
        <Ionicons name="arrow-forward" size={13} color={c.fg} />
      </View>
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
  const portfolio = usePortfolio()
  const [busy, setBusy] = useState<'sample' | 'fake' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const owner = wallet.address ?? (settings.demo ? DEMO_PAYER : null)
  const solUsd = fx.data?.pricesUsd.SOL
  // Same key as the Recover screen, so the number matches and loads once.
  const reclaim = useQuery({
    queryKey: ['reclaim', owner, settings.cluster, settings.demo],
    enabled: !!owner && !!solUsd,
    queryFn: () =>
      loadReclaimOptions({ owner: owner!, cluster: settings.cluster, demo: settings.demo, solUsd: solUsd! }),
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
      router.push({ pathname: '/checkout', params: { uri } })
    } catch {
      feel.error()
      setError('Couldn’t reach TapSettle. Check your connection and try again.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <View style={{ gap: space.md }}>
      <View style={st.hero}>
        <LinearGradient
          colors={['#141B33', '#1E1A4D', '#2A1C5C']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={['rgba(91,77,255,0.55)', 'rgba(91,77,255,0)']}
          start={{ x: 1, y: 0 }}
          end={{ x: 0.3, y: 0.8 }}
          style={StyleSheet.absoluteFill}
        />
        <Text style={st.heroKicker}>THE PAYMENT APP FOR SEEKER</Text>
        <Text style={st.heroTitle}>Pay with any token.{'\n'}The merchant gets the exact amount.</Text>
        <Text style={st.heroBody}>
          Spend your gains first, dodge fake QR codes, and recover SOL trapped in your wallet.
        </Text>
        <Button icon="play" loading={busy === 'sample'} onPress={() => void go('sample')}>
          Try a sample payment
        </Button>
        {error ? <Text style={st.heroError}>{error}</Text> : null}
      </View>

      <View style={st.grid}>
        <Feature
          icon="trending-up"
          tone="profit"
          kicker="PAY FROM PROFITS"
          value={profitUsd !== null ? (profitUsd > 0 ? `+${formatUsd(profitUsd)}` : formatUsd(0)) : 'Gains first'}
          loading={!!portfolio.owner && portfolio.isLoading}
          caption={
            profitUsd !== null
              ? 'in gains you can spend, so your stack stays put'
              : 'TapSettle spends tokens that are up before the rest'
          }
          cta="See your wallet"
          onPress={() => router.navigate('/wallet')}
        />
        <Feature
          icon="shield-checkmark"
          tone="red"
          kicker="FAKE-QR SHIELD"
          value="Blocked"
          caption="Swapped stickers can’t redirect your money"
          cta="Try a fake QR"
          busy={busy === 'fake'}
          onPress={() => void go('fake')}
        />
        <Feature
          icon="sparkles"
          tone="teal"
          kicker="TRAPPED SOL"
          value={trappedUsd !== null ? formatUsd(trappedUsd) : 'Rent back'}
          loading={!!owner && reclaim.isLoading}
          caption={
            trappedUsd !== null
              ? 'stuck in old token accounts, yours to recover'
              : 'Get back SOL locked in old token accounts'
          }
          cta="Recover it"
          onPress={() => router.push('/recover')}
        />
        <Feature
          icon="globe"
          tone="blue"
          kicker="ANY CURRENCY"
          value={formatFiat(Number(bill), settings.fiat, { compact: true })}
          caption={
            usdc !== null
              ? `= ${formatToken(usdc, 'USDC')} at the live rate`
              : 'Charge in your currency, settle in USDC'
          }
          cta="Charge someone"
          onPress={() => router.navigate('/receive')}
        />
      </View>
    </View>
  )
}

const st = StyleSheet.create({
  hero: {
    borderRadius: 28,
    padding: space.xl,
    gap: space.md,
    overflow: 'hidden',
    boxShadow: '0px 18px 40px rgba(30,26,77,0.35)',
  },
  heroKicker: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 1.6, color: 'rgba(255,255,255,0.6)' },
  heroTitle: { fontFamily: fonts.display, fontSize: 26, lineHeight: 31, letterSpacing: -0.7, color: '#fff' },
  heroBody: { fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 20, color: 'rgba(255,255,255,0.72)' },
  heroError: { fontFamily: fonts.medium, fontSize: 13, color: '#FCA5A5' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  card: {
    flexBasis: '48%',
    flexGrow: 1,
    padding: space.md,
    gap: 4,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.95)',
    boxShadow: shadows.card,
  },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  kicker: { fontFamily: fonts.semibold, fontSize: 10.5, letterSpacing: 1.1, color: colors.textMuted },
  value: { fontFamily: fonts.display, fontSize: 22, letterSpacing: -0.6 },
  caption: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, color: colors.textSecondary, minHeight: 32 },
  ctaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  cta: { fontFamily: fonts.semibold, fontSize: 12.5 },
})
