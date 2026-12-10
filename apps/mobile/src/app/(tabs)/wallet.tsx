import Ionicons from '@expo/vector-icons/Ionicons'
import { router, useIsFocused } from 'expo-router'
import { useMemo, useState } from 'react'
import { ScrollView, Text, View, useWindowDimensions } from 'react-native'
import Animated from 'react-native-reanimated'

import { useMoney } from '@/data/hooks'
import { useLivePrices, useMarkets, usePortfolio } from '@/data/market'
import { ChangeChip, LivePrice, MarketCard, MarketCardSkeleton } from '@/features/wallet/market-card'
import { SHIELD_REASON, summarize, withLivePrices } from '@/features/wallet/portfolio'
import { TokenSheet } from '@/features/wallet/token-sheet'
import type { MarketAsset, PayableToken } from '@/lib/api'
import { WSOL_MINT } from '@/lib/constants'
import { formatCompactUsd, formatPct, formatPrice, formatToken } from '@/lib/format'
import { setDemo, useSettings } from '@/state/settings'
import { onClusterChanged, useWallet } from '@/state/wallet'
import { Sparkline } from '@/ui/illustrations'
import {
  Attribution,
  Button,
  Glass,
  IconBubble,
  InkCard,
  Pill,
  Row,
  Screen,
  SectionLabel,
  T,
  Title,
  TokenAvatar,
} from '@/ui/kit'
import { PressableScale, Reveal, Skeleton, useCountUp, Enter } from '@/ui/motion'
import { colors, fonts, space } from '@/ui/theme'

const NATIVE_SOL_ID = '11111111111111111111111111111111'
/** Live ticks are keyed by mint; native SOL streams as wSOL. */
const tickMint = (mint: string) => (mint === NATIVE_SOL_ID ? WSOL_MINT : mint)

function MarketHero({ asset }: { asset: MarketAsset }) {
  const { width } = useWindowDimensions()
  const chartW = width - 40 - space.lg * 2
  const s = asset.sparkline7d
  const up = s.length > 1 ? s[s.length - 1]! >= s[0]! : (asset.change24hPct ?? 0) >= 0
  const lo = s.length ? Math.min(...s) : null
  const hi = s.length ? Math.max(...s) : null
  return (
    <InkCard>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={10}>
          <TokenAvatar symbol={asset.symbol} imageUrl={asset.imageUrl} size={34} />
          <View>
            <Text style={{ fontFamily: fonts.semibold, fontSize: 15, color: '#fff' }}>{asset.name}</Text>
            <Text
              style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.onInkFaint }}
            >{`${asset.symbol} · USD`}</Text>
          </View>
        </Row>
        <ChangeChip pct={asset.change24hPct} />
      </Row>
      {asset.priceUsd !== null ? (
        <LivePrice dark usd={asset.priceUsd} style={{ fontFamily: fonts.display, fontSize: 40, letterSpacing: -1.5 }} />
      ) : (
        <Skeleton height={40} width={160} />
      )}
      <Enter key={asset.key} variant="fade" style={{ height: 92 }}>
        {s.length > 1 ? (
          <Sparkline
            values={s}
            width={chartW}
            height={92}
            color={up ? '#5BD68A' : '#FF7A70'}
            fit
            id={`hero-${asset.key}`}
          />
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.onInkFaint }}>
              Live onchain price · no 7-day chart for this token
            </Text>
          </View>
        )}
      </Enter>
      <Row style={{ justifyContent: 'space-between' }}>
        {[
          ['Market cap', asset.marketCapUsd !== null ? formatCompactUsd(asset.marketCapUsd) : '—'],
          ['24h volume', asset.volume24hUsd !== null ? formatCompactUsd(asset.volume24hUsd) : '—'],
          ['7d range', lo !== null && hi !== null ? `${formatPrice(lo)} – ${formatPrice(hi)}` : '—'],
        ].map(([k, v]) => (
          <View key={k} style={{ gap: 2, flexShrink: 1 }}>
            <Text style={{ fontFamily: fonts.medium, fontSize: 11, color: colors.onInkFaint }}>{k}</Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{ fontFamily: fonts.semibold, fontSize: 13, color: '#fff' }}
            >
              {v}
            </Text>
          </View>
        ))}
      </Row>
    </InkCard>
  )
}

function TokenRow({ t, live, onPress }: { t: PayableToken; live?: number; onPress: () => void }) {
  const price = live ?? t.priceUsd
  const value = live ? t.balance * live : t.valueUsd
  const money = useMoney()
  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.98}
      accessibilityRole="button"
      accessibilityLabel={`${t.symbol} details`}
    >
      <Row style={{ paddingVertical: space.md }}>
        <TokenAvatar symbol={t.symbol} imageUrl={t.imageUrl} size={40} />
        <View style={{ flex: 1, gap: 3 }}>
          <Row gap={6}>
            <T variant="label">{t.symbol}</T>
            {t.bucket === 'profit' ? <Ionicons name="sparkles" size={12} color={colors.profit} /> : null}
          </Row>
          <T variant="small" numberOfLines={1}>{`${formatToken(t.balance, '')}· ${formatPrice(price)}`}</T>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          <Text style={{ fontFamily: fonts.displaySemi, fontSize: 15, color: colors.text }}>{money(value)}</Text>
          {t.pnlPct !== null ? (
            <Text
              style={{
                fontFamily: fonts.semibold,
                fontSize: 12,
                color: t.pnlPct >= 0 ? colors.profitText : colors.redText,
              }}
            >
              {formatPct(t.pnlPct, 1)}
            </Text>
          ) : t.isCore ? (
            <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.textMuted }}>Core asset</Text>
          ) : null}
        </View>
      </Row>
    </PressableScale>
  )
}

export default function Wallet() {
  const focused = useIsFocused()
  const { width } = useWindowDimensions()
  const markets = useMarkets()
  const portfolio = usePortfolio()
  const wallet = useWallet()
  const settings = useSettings()
  const [selected, setSelected] = useState<MarketAsset['key']>('SOL')
  const [sheet, setSheet] = useState<PayableToken | null>(null)
  const [showShielded, setShowShielded] = useState(false)

  const summary = useMemo(() => (portfolio.data ? summarize(portfolio.data) : null), [portfolio.data])
  const streamMints = useMemo(() => {
    const m = (markets.data?.assets ?? []).map((a) => a.mint)
    for (const t of summary?.tokens ?? []) if (!portfolio.demo) m.push(tickMint(t.mint))
    return [...new Set(m)].slice(0, 25)
  }, [markets.data, summary, portfolio.demo])
  const { ticks, live } = useLivePrices(streamMints, focused)
  const assets = useMemo(() => withLivePrices(markets.data?.assets ?? [], ticks), [markets.data, ticks])
  const hero = assets.find((a) => a.key === selected) ?? assets[0]

  const liveTotal = useMemo(() => {
    if (!summary) return 0
    return summary.tokens.reduce((s, t) => {
      const px = ticks[tickMint(t.mint)]?.usd
      return s + (px && !portfolio.demo ? t.balance * px : t.valueUsd)
    }, 0)
  }, [summary, ticks, portfolio.demo])
  const counted = useCountUp(liveTotal, 900)
  const money = useMoney()
  const cardW = Math.min(150, (width - 40 - space.sm * 2) / 2.6)

  return (
    <Screen tabbed aurora="wallet" footer={<Attribution />}>
      <Reveal i={0}>
        <Title
          sub="Markets & wallet"
          right={
            <Pill tone={live ? 'profit' : 'neutral'} live={live} icon={live ? undefined : 'cloud-offline-outline'}>
              {live ? 'Live' : 'Connecting'}
            </Pill>
          }
        >
          Wallet
        </Title>
      </Reveal>

      <Reveal i={1}>
        {hero ? (
          <MarketHero asset={hero} />
        ) : markets.isError ? (
          <Glass>
            <Row>
              <IconBubble icon="cloud-offline-outline" tone="amber" size={36} />
              <T variant="small" style={{ flex: 1 }}>
                Market data is unavailable right now.
              </T>
              <Button size="md" variant="secondary" onPress={() => void markets.refetch()}>
                Retry
              </Button>
            </Row>
          </Glass>
        ) : (
          <InkCard>
            <Skeleton height={34} width={140} />
            <Skeleton height={40} width={180} />
            <Skeleton height={92} />
          </InkCard>
        )}
      </Reveal>

      <Reveal i={2}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -20 }}
          contentContainerStyle={{ paddingHorizontal: 20, gap: space.sm, paddingVertical: 6 }}
        >
          {assets.length
            ? assets.map((a) => (
                <View
                  key={a.key}
                  style={{
                    borderRadius: 22,
                    borderWidth: 2,
                    borderColor: a.key === hero?.key ? colors.brand : 'transparent',
                    padding: 1,
                  }}
                >
                  <MarketCard asset={a} width={cardW} onPress={() => setSelected(a.key)} />
                </View>
              ))
            : [0, 1, 2].map((i) => <MarketCardSkeleton key={i} width={cardW} />)}
        </ScrollView>
      </Reveal>

      <Reveal i={3} style={{ gap: space.sm }}>
        <SectionLabel
          right={
            portfolio.demo ? (
              <Pill tone="amber">Demo wallet</Pill>
            ) : settings.cluster === 'devnet' && wallet.address ? (
              <Pill>Mainnet holdings</Pill>
            ) : undefined
          }
        >
          Your wallet
        </SectionLabel>
        {portfolio.demo && !wallet.address ? (
          <PressableScale onPress={() => router.navigate('/profile')} scaleTo={0.98} accessibilityRole="button">
            <Glass padding={space.md} tint={colors.amberSoft}>
              <Row>
                <IconBubble icon="flask" tone="amber" size={34} />
                <View style={{ flex: 1 }}>
                  <T variant="label">You’re viewing the demo wallet</T>
                  <T variant="small">Connect your own wallet in Profile, or switch Demo mode off.</T>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </Row>
            </Glass>
          </PressableScale>
        ) : null}
        {!portfolio.owner ? (
          <Glass strong>
            <View style={{ alignItems: 'center', gap: space.sm }}>
              <IconBubble icon="wallet" tone="brand" size={52} />
              <T variant="h3" center>
                See what your tokens can pay for
              </T>
              <T variant="small" center>
                CoinGecko prices every token you hold, shows your profit on each, and screens out unsafe ones before you
                pay.
              </T>
            </View>
            <Button icon="person-circle-outline" onPress={() => router.navigate('/profile')}>
              Connect wallet
            </Button>
            <Button
              variant="ghost"
              icon="flask-outline"
              onPress={() => {
                setDemo(true)
                void onClusterChanged()
              }}
            >
              Try with the demo wallet
            </Button>
          </Glass>
        ) : !summary ? (
          portfolio.isError ? (
            <Glass>
              <T variant="small">Couldn’t load your tokens right now. Check your connection and try again.</T>
              <Button size="md" variant="secondary" onPress={() => void portfolio.refetch()}>
                Try again
              </Button>
            </Glass>
          ) : (
            <Glass>
              <Skeleton height={34} width={160} />
              <Skeleton height={18} width={220} />
              <Skeleton height={44} />
              <Skeleton height={44} />
            </Glass>
          )
        ) : (
          <>
            <Glass strong>
              <T variant="overline">Total value</T>
              <Text style={{ fontFamily: fonts.display, fontSize: 36, letterSpacing: -1.2, color: colors.text }}>
                {money(counted)}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {summary.pnlUsd !== null ? (
                  <Pill
                    tone={summary.pnlUsd >= 0 ? 'profit' : 'red'}
                    icon={summary.pnlUsd >= 0 ? 'trending-up' : 'trending-down'}
                  >
                    {`${summary.pnlUsd >= 0 ? '+' : '−'}${money(Math.abs(summary.pnlUsd))}${summary.pnlPct !== null ? ` · ${formatPct(summary.pnlPct, 1)}` : ''} unrealized`}
                  </Pill>
                ) : (
                  <Pill tone="neutral" icon="time-outline">
                    PnL not available for this wallet
                  </Pill>
                )}
                {summary.shielded.length ? (
                  <Pill tone="blue" icon="shield-checkmark">{`${summary.shielded.length} shielded`}</Pill>
                ) : null}
              </View>
              {summary.spendableProfitUsd > 0 ? (
                <Enter variant="up" delay={300}>
                  <Row
                    style={{
                      padding: space.md,
                      borderRadius: 16,
                      backgroundColor: colors.profitSoft,
                    }}
                  >
                    <IconBubble icon="sparkles" tone="profit" size={34} />
                    <View style={{ flex: 1 }}>
                      <T variant="label" style={{ color: colors.profitText }}>
                        {`${money(summary.spendableProfitUsd)} in spendable profit`}
                      </T>
                      <T variant="small">TapSettle pays from your gains first.</T>
                    </View>
                  </Row>
                </Enter>
              ) : null}
            </Glass>

            <Glass padding={space.md} style={{ paddingVertical: 0 }}>
              {summary.tokens.length === 0 ? (
                <View style={{ paddingVertical: space.lg }}>
                  <T variant="small" center>
                    No priced tokens in this wallet yet.
                  </T>
                </View>
              ) : null}
              {summary.tokens.map((t, i) => (
                <Enter key={t.mint} variant="up" delay={40 * i}>
                  {i > 0 ? <View style={{ height: 1, backgroundColor: colors.hairline, marginLeft: 52 }} /> : null}
                  <TokenRow
                    t={t}
                    live={portfolio.demo ? undefined : ticks[tickMint(t.mint)]?.usd}
                    onPress={() => setSheet(t)}
                  />
                </Enter>
              ))}
            </Glass>

            {summary.shielded.length ? (
              <Animated.View>
                <Glass padding={space.md} style={{ paddingVertical: space.xs }}>
                  <PressableScale onPress={() => setShowShielded((v) => !v)} scaleTo={0.99} accessibilityRole="button">
                    <Row style={{ paddingVertical: space.md }}>
                      <IconBubble icon="shield-checkmark" tone="blue" size={36} />
                      <View style={{ flex: 1 }}>
                        <T variant="label">{`${summary.shielded.length} token${summary.shielded.length > 1 ? 's' : ''} shielded`}</T>
                        <T variant="small">Kept out of payments by CoinGecko safety data</T>
                      </View>
                      <Ionicons
                        name={showShielded ? 'chevron-up' : 'chevron-down'}
                        size={18}
                        color={colors.textMuted}
                      />
                    </Row>
                  </PressableScale>
                  {showShielded
                    ? summary.shielded.map((t) => (
                        <Enter key={t.mint} variant="fade">
                          <PressableScale onPress={() => setSheet(t)} scaleTo={0.98}>
                            <Row style={{ paddingVertical: 10 }}>
                              <TokenAvatar symbol={t.symbol} imageUrl={t.imageUrl} size={32} />
                              <View style={{ flex: 1 }}>
                                <T variant="label">{t.symbol}</T>
                                <T variant="small">{t.blockReason ? SHIELD_REASON[t.blockReason] : 'Not payable'}</T>
                              </View>
                              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                            </Row>
                          </PressableScale>
                        </Enter>
                      ))
                    : null}
                </Glass>
              </Animated.View>
            ) : null}
            {summary.dustCount ? (
              <T
                variant="small"
                center
              >{`${summary.dustCount} dust or unpriced token${summary.dustCount > 1 ? 's' : ''} hidden`}</T>
            ) : null}
          </>
        )}
      </Reveal>

      <TokenSheet token={sheet} onClose={() => setSheet(null)} />
    </Screen>
  )
}
