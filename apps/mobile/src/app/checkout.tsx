import Ionicons from '@expo/vector-icons/Ionicons'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { Linking, Text, View } from 'react-native'
import Animated from 'react-native-reanimated'

import { useMoney } from '@/data/hooks'
import { ShortfallSheet } from '@/features/checkout/shortfall-sheet'
import { TokenPicker } from '@/features/checkout/token-picker'
import { requestFromParams } from '@/features/links/payment-link'
import { useCheckout } from '@/features/checkout/use-checkout'
import { GUARD_MESSAGES, MODE_ISSUES } from '@/features/pay/guard'
import { explorerTx, formatSol, formatToken, shortAddress } from '@/lib/format'
import { connectWallet, switchCluster, walletErrorMessage } from '@/state/wallet'
import { Celebration } from '@/ui/celebrate'
import {
  Attribution,
  Avatar,
  Banner,
  Button,
  Divider,
  Glass,
  IconBubble,
  NetworkPill,
  Pill,
  Row,
  Screen,
  SgtBadge,
  SheetHeader,
  Steps,
  T,
} from '@/ui/kit'
import { Reveal, Skeleton, useShake, Enter } from '@/ui/motion'
import { SlideToConfirm } from '@/ui/slide-to-confirm'
import { colors, fonts, space } from '@/ui/theme'
import { ConnectWalletButton } from '@/ui/connect-button'

function QuoteRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <T variant="muted">{label}</T>
      <T variant={strong ? 'number' : 'label'}>{value}</T>
    </Row>
  )
}

export default function CheckoutScreen() {
  // from: 'charge' = the merchant's own phone simulated a payer, so Done returns to the live charge;
  // 'fake' = the Pay showcase's swapped-sticker demo.
  const params = useLocalSearchParams<Record<string, string>>()
  const from = params.from as 'charge' | 'fake' | undefined
  // A payment link arrives as `r` (base64url); scans and pastes as `uri`. Either way, whole.
  const c = useCheckout(requestFromParams(params))
  const money = useMoney()
  const [connectError, setConnectError] = useState<string | null>(null)
  const { style: shakeStyle, shake } = useShake()

  const close = () => (router.canGoBack() ? router.back() : router.replace('/pay'))
  const blocked = !!c.guard?.blocked
  useEffect(() => {
    if (blocked) shake()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocked])

  const merchantName = c.intent?.label ?? c.externalIdentity?.skr ?? (c.target ? shortAddress(c.target.merchant) : '')

  if (c.result) {
    const r = c.result
    return (
      <Celebration
        title={r.confirming ? 'Payment sent' : 'Paid'}
        amount={c.fiatDisplay}
        subtitle={`to ${merchantName}${
          c.demo ? ' · demo, nothing moved on-chain' : r.confirming ? ' · confirming on-chain' : ' · settled on Solana'
        }`}
        sound="paid"
        actions={
          <>
            {r.signature ? (
              <Button
                variant="secondary"
                icon="open-outline"
                onPress={() => Linking.openURL(explorerTx(r.signature!, c.cluster))}
              >
                View on Solscan
              </Button>
            ) : null}
            <Button
              icon="checkmark"
              onPress={() => (from === 'charge' && router.canGoBack() ? router.back() : router.replace('/receipts'))}
            >
              {from === 'charge' ? 'Back to the charge' : 'Done'}
            </Button>
            {r.profitUsedUsd ? <Attribution /> : null}
          </>
        }
      >
        <View style={{ gap: space.sm, alignItems: 'center' }}>
          {r.problem ? <Banner tone="amber" icon="time-outline" title="Not confirmed yet" body={r.problem} /> : null}
          {r.profitUsedUsd ? (
            <Pill
              tone="profit"
              icon="trending-up"
              solid
            >{`Used +${money(r.profitUsedUsd)} of profit on ${c.token?.symbol}`}</Pill>
          ) : null}
          {r.recoveredLamports > 0n ? (
            <Pill tone="teal" icon="layers">{`+${formatSol(r.recoveredLamports)} recovered to cover fees`}</Pill>
          ) : null}
          {c.demo ? (
            <Pill tone="amber" icon="flask">
              Demo payment · no real funds moved
            </Pill>
          ) : null}
        </View>
      </Celebration>
    )
  }

  const header = <SheetHeader onClose={close} right={<NetworkPill demo={c.demo} cluster={c.cluster} />} />

  if (c.parseError) {
    return (
      <Screen aurora="pay">
        {header}
        <Banner tone="red" icon="close-circle" title="Can’t pay this code" body={c.parseError} />
      </Screen>
    )
  }

  if (c.loadError) {
    return (
      <Screen aurora="pay">
        {header}
        <Glass>
          <T variant="h3">Can’t load this payment</T>
          <T variant="small">
            TapSettle couldn’t reach the network to check this code. Nothing has been paid. Check your connection and
            try again.
          </T>
          <Button variant="secondary" icon="refresh" onPress={c.retryLoad}>
            Try again
          </Button>
        </Glass>
      </Screen>
    )
  }

  if (c.intentLoading || !c.guard) {
    return (
      <Screen aurora="pay">
        {header}
        <View style={{ alignItems: 'center', gap: space.md, paddingTop: space.xl }}>
          <Skeleton width={64} height={64} radius={32} />
          <Skeleton width={160} height={18} />
          <Skeleton width={220} height={44} radius={14} />
        </View>
        <Skeleton height={64} radius={24} />
        <Skeleton height={180} radius={24} />
      </Screen>
    )
  }

  const sgt = c.intent?.merchant.sgt ?? c.externalIdentity?.sgt

  return (
    <Screen aurora="pay" footer={<Attribution />} header={header}>
      <Reveal i={0}>
        <View style={{ alignItems: 'center', gap: space.sm, paddingTop: space.sm }}>
          <Avatar name={merchantName} size={68} />
          <T variant="h3">{merchantName}</T>
          {sgt ? <SgtBadge {...sgt} /> : null}
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={{
              fontFamily: fonts.display,
              fontSize: 52,
              lineHeight: 58,
              letterSpacing: -1.6,
              color: colors.text,
              marginTop: 4,
            }}
          >
            {c.fiatDisplay}
          </Text>
          <T variant="small">{`Merchant receives ${formatToken(c.tokenAmount, c.asset)}`}</T>
        </View>
      </Reveal>

      {/* A3: QR-swap / fake-sticker protection */}
      <Reveal i={1}>
        <Animated.View style={shakeStyle}>
          {c.guard.blocked && c.guard.issues.every((i) => MODE_ISSUES.includes(i)) ? (
            <Glass tint={colors.amberSoft}>
              <Row style={{ alignItems: 'flex-start' }}>
                <IconBubble icon="flask" tone="amber" size={36} />
                <View style={{ flex: 1, gap: 2 }}>
                  <T variant="label">
                    {c.guard.issues.includes('network_mismatch') ? 'Different network' : 'Demo mode is on'}
                  </T>
                  <T variant="small">{c.guard.issues.map((i) => GUARD_MESSAGES[i]).join(' ')}</T>
                </View>
              </Row>
              {c.guard.issues.includes('network_mismatch') && c.req ? (
                <Button
                  size="md"
                  variant="secondary"
                  icon="swap-horizontal"
                  onPress={() => void switchCluster(c.req!.cluster)}
                >
                  {`Switch to ${c.req.cluster === 'devnet' ? 'Devnet' : 'Mainnet'}`}
                </Button>
              ) : (
                <Button
                  size="md"
                  variant="secondary"
                  icon="settings-outline"
                  onPress={() => router.replace('/profile')}
                >
                  Open Profile
                </Button>
              )}
            </Glass>
          ) : c.guard.blocked ? (
            <Banner
              tone="red"
              icon="warning"
              title="Don’t pay this code"
              body={c.guard.issues
                .filter((i) => !MODE_ISSUES.includes(i))
                .map((i) => GUARD_MESSAGES[i])
                .join(' ')}
            />
          ) : null}
          {c.guard.blocked && from === 'fake' ? (
            <Glass style={{ marginTop: space.md }}>
              <T variant="label">That was the fake-QR demo</T>
              <T variant="small">
                The code looked like Ada’s Kitchen, but its wallet address had been swapped. TapSettle checked it
                against the merchant’s signed request and stopped the payment before anything was sent.
              </T>
              <Button size="md" variant="secondary" icon="arrow-back" onPress={close}>
                Back to Pay
              </Button>
            </Glass>
          ) : null}
          {c.guard.blocked ? null : c.guard.external ? (
            <Banner
              tone="amber"
              icon="alert-circle"
              title="Unregistered request"
              body="This code wasn’t made by TapSettle, so we can’t confirm the merchant. Check the name above before paying."
            />
          ) : (
            <Glass tint={colors.profitSoft} padding={space.md}>
              <Row>
                <IconBubble icon="shield-checkmark" tone="profit" size={34} />
                <View style={{ flex: 1 }}>
                  <T variant="label" style={{ color: colors.profitText }}>
                    Verified request
                  </T>
                  <T variant="small">Matches the merchant’s signed payment request.</T>
                </View>
              </Row>
            </Glass>
          )}
        </Animated.View>
      </Reveal>

      {c.guard.blocked ? null : !c.payer ? (
        <Reveal i={2}>
          <Glass strong>
            <Row>
              <IconBubble icon="wallet" tone="brand" />
              <View style={{ flex: 1 }}>
                <T variant="h3">Connect to pay</T>
                <T variant="small">Your Seeker’s wallet, Phantom, Solflare or any Solana wallet on this phone.</T>
              </View>
            </Row>
            <ConnectWalletButton
              onPress={async () => {
                setConnectError(null)
                try {
                  await connectWallet()
                } catch (e) {
                  setConnectError(walletErrorMessage(e))
                }
              }}
            />
            {connectError ? (
              <T variant="small" style={{ color: colors.redText }}>
                {connectError}
              </T>
            ) : null}
          </Glass>
        </Reveal>
      ) : (
        <>
          {c.isDemoPayer ? (
            <Reveal i={2}>
              <Pill tone="amber" icon="flask-outline">
                Sample wallet · no real funds move
              </Pill>
            </Reveal>
          ) : null}

          <Reveal i={3}>
            {c.payableLoading ? (
              <View style={{ gap: space.sm }}>
                <Skeleton width={90} height={12} />
                <Skeleton height={92} radius={24} />
                <Skeleton height={68} radius={20} />
                <Skeleton height={68} radius={20} />
              </View>
            ) : null}
            {c.payableError ? <Banner tone="red" icon="alert-circle" title={c.payableError} /> : null}
            {c.payable ? (
              <TokenPicker
                data={c.payable}
                selected={c.token?.mint ?? null}
                onSelect={c.setChosenMint}
                receives={c.asset}
                swaps={c.cluster === 'mainnet' && !c.isExternal}
              />
            ) : null}
            {c.payable && c.req?.cluster === 'devnet' ? (
              <T variant="small" style={{ marginTop: space.sm }}>
                Devnet is Solana’s test network and has no token swaps, so only devnet USDC can pay here. On mainnet you
                can pay with SOL or any listed token you hold: TapSettle swaps it into what the merchant receives.
              </T>
            ) : null}
          </Reveal>

          {c.payable && !c.token ? (
            <Banner
              tone="amber"
              icon="wallet-outline"
              title="No token covers this bill"
              body="Top up, or ask the merchant for a smaller amount."
            />
          ) : null}
          {c.isExternal && c.token && !c.isDirect ? (
            <Banner
              tone="amber"
              icon="information-circle"
              title={`This code needs ${c.asset}`}
              body="Swaps are only available for TapSettle requests. Pay with the requested token."
            />
          ) : null}

          {c.token && !c.isDirect && !c.isExternal ? (
            <Enter variant="up">
              <Glass>
                {c.quoteLoading ? (
                  <View style={{ gap: space.md }}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <Skeleton width={80} height={14} />
                      <Skeleton width={110} height={18} />
                    </Row>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <Skeleton width={60} height={14} />
                      <Skeleton width={70} height={18} />
                    </Row>
                    <T variant="small">Finding the best price across Solana…</T>
                  </View>
                ) : c.quote ? (
                  <Enter variant="fade" style={{ gap: space.md }}>
                    <Row gap={8}>
                      <Ionicons name="swap-horizontal" size={16} color={colors.text} />
                      <T variant="label" style={{ flex: 1 }}>
                        {`${c.token.symbol} → ${c.asset}, swapped in this payment`}
                      </T>
                    </Row>
                    <QuoteRow label="You pay" value={`≈ ${formatToken(c.quote.inAmountUi, c.token.symbol)}`} strong />
                    <QuoteRow label="Merchant gets" value={`exactly ${formatToken(c.tokenAmount, c.asset)}`} />
                    <QuoteRow label="Value" value={money(c.quote.inAmountUsd)} />
                    {Number(c.quote.inAmountUi) > 0 ? (
                      <QuoteRow
                        label="Rate"
                        value={`1 ${c.token.symbol} ≈ ${money.price(c.quote.inAmountUsd / Number(c.quote.inAmountUi))}`}
                      />
                    ) : null}
                    {/* Jupiter reports price impact as a fraction (0.005 = 0.5%); show it once it matters. */}
                    {Math.abs(c.quote.priceImpactPct) >= 0.005 ? (
                      <QuoteRow
                        label="Price impact"
                        value={`${(Math.abs(c.quote.priceImpactPct) * 100).toFixed(2)}%`}
                      />
                    ) : null}
                    {c.quote.referralFeeBps > 0 ? (
                      <QuoteRow
                        label="TapSettle fee"
                        value={`${(c.quote.referralFeeBps / 100).toFixed(1)}% · included`}
                      />
                    ) : null}
                    <Divider />
                    <Row gap={8} style={{ alignItems: 'flex-start' }}>
                      <IconBubble icon="shield-half-outline" tone="blue" size={26} soft />
                      <T variant="small" style={{ flex: 1 }}>
                        {`Swap by Jupiter. Includes ≤${(c.quote.overshootBps / 100).toFixed(2)}% price buffer, so the merchant always gets the full amount.${c.quote.gasless ? ' Network fee paid by Jupiter.' : ''}`}
                      </T>
                    </Row>
                  </Enter>
                ) : c.quoteError ? (
                  <T variant="small" style={{ color: colors.redText }}>
                    {c.quoteError}
                  </T>
                ) : null}
              </Glass>
            </Enter>
          ) : null}

          {c.shortLamports > 0n ? (
            <Enter variant="up">
              <ShortfallSheet
                shortLamports={c.shortLamports}
                scan={c.reclaim}
                plan={c.plan}
                forced={c.forced}
                onToggle={c.toggleForced}
                solUsd={c.solUsd}
                loading={c.reclaimLoading}
              />
            </Enter>
          ) : null}

          {c.steps.length ? (
            <Enter variant="up">
              <Glass strong>
                <T variant="overline">Settling</T>
                <Steps steps={c.steps} />
              </Glass>
            </Enter>
          ) : null}
          {c.payError ? <Banner tone="red" icon="alert-circle" title={c.payError} /> : null}

          <Reveal i={5}>
            <SlideToConfirm
              label={`Slide to pay ${c.fiatDisplay}`}
              disabled={!c.canPay}
              loading={c.paying}
              onConfirm={c.pay}
              icon="lock-closed"
            />
          </Reveal>
        </>
      )}
    </Screen>
  )
}
