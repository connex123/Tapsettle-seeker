import Ionicons from '@expo/vector-icons/Ionicons'
import { SeekerConnectButton } from '@solana-mobile/seeker-connect-react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { ActivityIndicator, Linking, Pressable, View } from 'react-native'

import { ShortfallSheet } from '@/features/checkout/shortfall-sheet'
import { TokenPicker } from '@/features/checkout/token-picker'
import { useCheckout } from '@/features/checkout/use-checkout'
import { GUARD_MESSAGES } from '@/features/pay/guard'
import { explorerTx, formatSol, formatToken, formatUsd, shortAddress } from '@/lib/format'
import { connectWallet, walletErrorMessage } from '@/state/wallet'
import { Attribution, Banner, Button, Card, Pill, Row, Screen, SgtBadge, Steps, T } from '@/ui/kit'
import { colors, space } from '@/ui/theme'

export default function CheckoutScreen() {
  const { uri } = useLocalSearchParams<{ uri: string }>()
  const c = useCheckout(String(uri ?? ''))
  const [connectError, setConnectError] = useState<string | null>(null)

  const close = () => (router.canGoBack() ? router.back() : router.replace('/pay'))

  if (c.result) {
    return (
      <Screen scroll={false}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xl }}>
          <View
            style={{
              width: 112,
              height: 112,
              borderRadius: 56,
              backgroundColor: colors.profit,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="checkmark" size={64} color="#fff" />
          </View>
          <T variant="hero" style={{ fontSize: 36 }}>
            {c.result.confirming ? 'Sent' : 'Paid'}
          </T>
          <T variant="h2">{c.fiatDisplay}</T>
          <T variant="muted" style={{ textAlign: 'center' }}>
            {`to ${c.intent?.label ?? c.externalIdentity?.label ?? (c.target ? shortAddress(c.target.merchant) : '')}${c.result.confirming ? ' · confirming on-chain' : ''}`}
          </T>
          {c.result.recoveredLamports > 0n ? (
            <Pill tone="teal" icon="layers">{`+${formatSol(c.result.recoveredLamports)} recovered`}</Pill>
          ) : null}
          {c.result.profitUsedUsd ? (
            <Pill
              tone="profit"
              icon="trending-up"
            >{`Used +${formatUsd(c.result.profitUsedUsd)} of profit on ${c.token?.symbol}`}</Pill>
          ) : null}
          {c.demo ? <Pill tone="amber">Demo payment · no real funds moved</Pill> : null}
          {c.result.signature ? (
            <Button
              variant="ghost"
              icon="open-outline"
              onPress={() => Linking.openURL(explorerTx(c.result!.signature!, c.cluster))}
            >
              View on Solscan
            </Button>
          ) : null}
        </View>
        <View style={{ padding: space.lg }}>
          <Button onPress={() => router.replace('/receipts')}>Done</Button>
        </View>
      </Screen>
    )
  }

  const header = (
    <Row style={{ justifyContent: 'space-between' }}>
      <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close" style={{ padding: 4 }}>
        <Ionicons name="close" size={28} color={colors.text} />
      </Pressable>
      {c.demo ? (
        <Pill tone="amber">Demo · devnet</Pill>
      ) : c.cluster === 'devnet' ? (
        <Pill tone="amber">Devnet</Pill>
      ) : null}
    </Row>
  )

  if (c.parseError) {
    return (
      <Screen>
        {header}
        <Banner tone="red" icon="close-circle" title="Can’t pay this code" body={c.parseError} />
      </Screen>
    )
  }

  if (c.intentLoading || !c.guard) {
    return (
      <Screen>
        {header}
        <ActivityIndicator style={{ marginTop: 80 }} color={colors.text} />
      </Screen>
    )
  }

  const merchantName = c.intent?.label ?? c.externalIdentity?.skr ?? (c.target ? shortAddress(c.target.merchant) : '')
  const sgt = c.intent?.merchant.sgt ?? c.externalIdentity?.sgt

  return (
    <Screen footer={<Attribution />}>
      {header}

      <View style={{ alignItems: 'center', gap: space.sm }}>
        <View
          style={{
            width: 64,
            height: 64,
            borderRadius: 32,
            backgroundColor: '#E2E8F0',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <T variant="h2">{merchantName.slice(0, 1).toUpperCase()}</T>
        </View>
        <T variant="h3">{merchantName}</T>
        {sgt ? <SgtBadge {...sgt} /> : null}
        <T variant="hero">{c.fiatDisplay}</T>
        <T variant="muted">{`Merchant receives ${formatToken(c.tokenAmount, c.asset)}`}</T>
      </View>

      {/* A3: QR-swap / fake-sticker protection */}
      {c.guard.blocked ? (
        <Banner
          tone="red"
          icon="warning"
          title="Don’t pay this code"
          body={c.guard.issues.map((i) => GUARD_MESSAGES[i]).join(' ')}
        />
      ) : c.guard.external ? (
        <Banner
          tone="amber"
          icon="alert-circle"
          title="Unregistered request — paying a raw address"
          body="This code wasn’t made by TapSettle, so we can’t confirm the merchant. Check the name above before paying."
        />
      ) : (
        <Banner
          tone="profit"
          icon="shield-checkmark"
          title="Verified request"
          body="This code matches the merchant’s payment request."
        />
      )}

      {c.guard.blocked ? null : !c.payer ? (
        <Card>
          <T variant="h3">Connect a wallet to pay</T>
          <SeekerConnectButton
            onPress={async () => {
              setConnectError(null)
              try {
                await connectWallet()
              } catch (e) {
                setConnectError(walletErrorMessage(e))
              }
            }}
            style={{ height: 56 }}
            theme="light"
          />
          {connectError ? (
            <T variant="small" style={{ color: colors.redText }}>
              {connectError}
            </T>
          ) : null}
        </Card>
      ) : (
        <>
          {c.isDemoPayer ? (
            <Pill tone="amber" icon="flask-outline">
              Sample wallet — connect yours in Profile for a real signature
            </Pill>
          ) : null}
          {c.payableLoading ? <ActivityIndicator color={colors.text} /> : null}
          {c.payableError ? <Banner tone="red" icon="alert-circle" title={c.payableError} /> : null}
          {c.payable ? (
            <TokenPicker data={c.payable} selected={c.token?.mint ?? null} onSelect={c.setChosenMint} />
          ) : null}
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
            <Card>
              {c.quoteLoading ? (
                <Row>
                  <ActivityIndicator color={colors.text} />
                  <T variant="muted">Finding the best price…</T>
                </Row>
              ) : c.quote ? (
                <>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <T variant="muted">You pay</T>
                    <T variant="label">{formatToken(c.quote.inAmountUi, c.token.symbol)}</T>
                  </Row>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <T variant="muted">Value</T>
                    <T variant="label">{formatUsd(c.quote.inAmountUsd)}</T>
                  </Row>
                  <T variant="small">{`Includes ≤${(c.quote.overshootBps / 100).toFixed(2)}% price buffer — the merchant always gets the full amount.${c.quote.gasless ? ' Network fee paid by Jupiter.' : ''}`}</T>
                </>
              ) : c.quoteError ? (
                <T variant="small" style={{ color: colors.redText }}>
                  {c.quoteError}
                </T>
              ) : null}
            </Card>
          ) : null}

          {c.shortLamports > 0n ? (
            <ShortfallSheet
              shortLamports={c.shortLamports}
              scan={c.reclaim}
              plan={c.plan}
              forced={c.forced}
              onToggle={c.toggleForced}
              solUsd={c.solUsd}
              loading={c.reclaimLoading}
            />
          ) : null}

          {c.steps.length ? (
            <Card>
              <Steps steps={c.steps} />
            </Card>
          ) : null}
          {c.payError ? <Banner tone="red" icon="alert-circle" title={c.payError} /> : null}

          <Button disabled={!c.canPay} loading={c.paying} onPress={c.pay} icon="lock-closed">
            {`Pay ${c.fiatDisplay}`}
          </Button>
        </>
      )}
    </Screen>
  )
}
