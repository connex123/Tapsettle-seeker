# TapSettle — Detailed Build Plan

Companion to `TapSettle_Grokbot_Master_Brief.md`. Where this plan and the brief disagree, this plan wins: every change below comes from checking the real APIs on 2026-12-08.

---

## 0. What has been verified

| Item | Status | Consequence |
|---|---|---|
| CoinGecko key (`COINGECKO_API_KEY` in env) | ✅ 500 RPM, 500k/month | Backend reads `COINGECKO_API_KEY` (falls back to `COINGECKO_PRO_API_KEY`). |
| `/onchain/wallets/{addr}/balances?networks=solana` | ✅ live | Core of the token picker. |
| `/onchain/wallets/{addr}/pnl?networks=solana` | ✅ live, **can return empty `token_stats`** | Profit bucket needs a fallback (§6). |
| `/simple/price` with NGN/PHP/BRL/... | ✅ | Fiat conversion works. |
| SKR mint `SKRbvo6G…hW3`, 6 decimals, ~$0.0088 | ✅ | SKR settlement amounts are large integers; format carefully. |
| CoinGecko WS `OnchainSimpleTokenPrice` (G1) | ✅ documented | Key goes in URL `?x_cg_pro_api_key=`; max **100 tokens per channel per socket**; server pings every 10 s. |
| `@solana-program/token` 0.18: `getWithdrawExcessLamportsInstruction` (38), `getUnwrapLamportsInstruction` (45) | ✅ both programs | Brief is correct. Still devnet-test on classic SPL before mainnet. |
| **Mainnet rent today**: 165-byte account = **1,488,440** lamports (was 2,039,280) | ✅ | Every token account created before the rent cut holds **550,840 lamports (~$0.033) of withdrawable surplus**. Priority 3 is real and is the headline feature. |
| `@solana-mobile/skr-domain` 1.1.1 | ✅ `resolveSkrDomain`, `getPrimarySkrDomain`, `getSkrDomains` | Mainnet only. RN needs `react-native-quick-crypto` polyfill (template already has it). Only the **primary** name is a trustworthy label. |
| `@solana-mobile/skr-genesis-token` 1.0.1 | ✅ `hasSeekerGenesisToken`, `getSeekerGenesisTokens` (gives member number) | Show "Seeker #1234" on the badge. |
| `@solana-mobile/seeker-connect-react-native` 0.2.0 | ✅ `connect`, `signIn`, `signTransactions`, `signAndSendTransactions`, **`transact`** (many requests, one wallet launch), native `SeekerConnectButton` | RN ≥ 0.81 / Expo SDK ≥ 54, compileSdk 36. `identity.uri` **must be https**. |
| Jupiter Swap v2 `/order` | ✅ `receiver` supported (must differ from taker; **disables Dflow/OKX routes**). **Only `ExactIn`.** Keyless = 0.5 RPS. | Need exact-output emulation (§5.3), a Jupiter API key, and a fallback without `receiver`. |
| Jupiter auto gasless | ✅ taker < 0.01 SOL and trade ≳ $10 → Jupiter pays gas + rent | "No SOL needed" payments for bigger bills. Requires `/execute` path (co-signed), so we need `signTransactions`, not sign-and-send, for swaps. |

**Scale reality check (SOL ≈ $59):** close one empty account ≈ +$0.09; surplus withdraw ≈ +$0.03 per account; dust burn+close ≈ +$0.09. A typical active wallet recovers **$0.50 – $5**. Position Shortfall Cover as "covers the last few cents/dollars", and cap the UI offer at what the scan actually finds — never promise $15.

---

## 1. How we win

Judging lens: *phone-only? non-expert friendly? CoinGecko drives the core? APK installs and signs via MWA?*

The demo story (this drives every priority call):

1. Merchant on a Seeker types **₦15,000**, a QR appears with "**ada.skr** · Verified Seeker Merchant #4821" and a 30 s price ring ticking live from CoinGecko.
2. Payer scans. Picker shows a green card: "**JUP · up +31% · pay from profits**".
3. Payer is $0.42 short. A teal sheet: "**Cover $0.42 from wallet clutter** — 4 empty accounts + surplus rent on 9 accounts = +$0.61". One toggle.
4. **One** wallet prompt (Seeker Connect `transact`) → haptic thump → merchant screen flips to **Paid ✓ ₦15,000** within seconds, push receipt on both phones.

Differentiators to protect at all costs: live fiat→token lock, profits picker, rent recovery with real SIMD-0437 surplus, merchant "Paid ✓" confirmation, Seeker identity. Everything else is secondary.

---

## 2. Decisions that change the brief

| # | Brief says | Plan does | Why |
|---|---|---|---|
| D1 | Merchant "broadcasts" NFC NDEF | **Tier 1:** payer reads an NFC sticker/card the merchant wrote (static "pay me" tag → opens amount entry), plus QR. **Tier 2 (stretch):** merchant phone emulates a Type-4 tag via HCE (`react-native-hce`) carrying the live URI. | Android Beam is gone since Android 10; phone-to-phone needs HCE. |
| D2 | Exact settlement via Jupiter | Exact-output emulation: iterate ExactIn until `otherAmountThreshold ≥ target` (§5.3). Merchant receives **≥** billed amount. | Jupiter v2 is ExactIn only. |
| D3 | Tx1 reclaim, then Tx2 settle (2 prompts) | **One wallet launch** with `SeekerConnect.transact([signAndSend(reclaim…), signTransactions(swap)])`, then backend `/execute` after reclaim confirms. Fallback to two prompts on plain MWA wallets. | Better UX; supported by SDK. |
| D4 | No payment confirmation for merchant | Payment-intent registry on the backend + on-chain verification + SSE to merchant (§5.4). Also include Solana Pay `reference` for interoperability. | Without "Paid ✓" the POS is not credible. |
| D5 | Mixed input (token X + reclaimed SOL) unspecified | Settlement uses **one** input asset. Reclaimed SOL covers a shortfall only when the chosen input is SOL, or as a **second** swap (SOL→settlement) bundled in the same `transact`. Planner chooses the cheapest of: (a) pay all in SOL, (b) X + SOL top-up swap. | Jupiter takes one inputMint. |
| D6 | "0% Fee" badge | Non-verified merchants' swaps carry a Jupiter `referralFee` of 50 bps to a TapSettle referral account; SGT-verified merchants get 0. Direct same-token transfers are always free. If no referral account is set up, badge reads "Verified Seeker Merchant" without the fee claim. | Makes the "0% fee" claim honest. |
| D7 | Shortfall up to $15 | Offer cover only up to what the scan found; show "can cover up to $X". | Real recoverable amounts (§0). |
| D8 | Backend at `10.0.2.2` | Hosted backend (Fly.io / Railway / Render) with HTTPS; `10.0.2.2` only for emulator dev. APK ships with the hosted URL. | Judges install on real phones. |
| D9 | Token picker labels | Never show raw mints on primary screens; show symbol + CoinGecko image + liquidity word ("Deep", "OK"). | Design brief. |

---

## 2A. Tier A winning additions (approved 2026-12-08)

| # | Feature | What it is | Builds on |
|---|---|---|---|
| A1 | **Trapped SOL scan on connect** | Right after the first connect: full-screen "You have **$2.14** trapped in your wallet" (empty accounts + SIMD-0437 surplus + wSOL dust), breakdown and a **Recover now** button. Also reachable from Profile → Wallet clean-up. | Shortfall scanner + planner in "recover all" mode (§7.2). |
| A2 | **"You spent profit" receipts** | Every receipt that paid with an in-profit token shows "This used **+$3.10 of profit** on JUP" (realized share = spent amount × unrealized PnL ratio from CoinGecko `/pnl` at pay time). Receipts header totals profit spent. | `/payable-tokens` PnL snapshot stored with the receipt. |
| A3 | **QR-swap / fake-sticker protection** | Before paying, payer app checks the scanned request against the backend intent registry (merchant, mint, amount, expiry) + re-resolves merchant `.skr` primary name and SGT. Outcomes: ✅ "Verified request", 🟡 "Unregistered request — paying a raw address" (third-party Solana Pay QR), 🔴 "This QR doesn't match the merchant's request" (block with explicit override). | Intents (§4, §5.4) + identity (§8). |
| A4 | **Judge-first onboarding** | First launch: 3 calm cards (Pay with profits · Cover the gap · Get paid in your currency) and one big **Try the demo** button that turns on Demo Mode + Devnet and opens a pre-filled sample bill. Skippable; replayable from Profile. | Demo Mode (§10). |
| A5 | **Android App Shortcuts + Quick Settings tile** | Long-press icon → "Scan to pay", "Charge", "Recover trapped SOL" (deep links `tapsettle://pay`, `tapsettle://charge`, `tapsettle://recover`). QS tile "TapSettle Charge" opens Receive keypad. | Expo config plugin (Android `shortcuts.xml` + `TileService`). |
| A6 | **CI + automated APK releases** | GitHub Actions: on every push run typecheck + tests for `apps/api` and `apps/mobile`, plus the APK secret audit; on tag `v*` build release APK and attach it to a GitHub Release. Badge in README. | Phase 4 gates, automated. |
| A7 | **One-page site** | Static page (GitHub Pages): what it is, install APK (direct link + QR), demo video, judge quick start, CoinGecko attribution. Its https URL is the Seeker Connect `identity.uri` and holds the app icon. | — |

Order: A6 and A7 early (they unblock identity URI and release flow), A3 with intents, A2 with receipts, A1 with shortfall, A4/A5 with polish.

---

## 3. Architecture

```
 Seeker / Android phone (Expo, RN ≥0.81)                    apps/api (Hono, Node 22/24)              External
 ┌──────────────────────────────────────┐   HTTPS/SSE   ┌──────────────────────────────┐
 │ Pay | Receive | Receipts | Profile   │──────────────▶│ routes/*  (zod validated)    │──▶ CoinGecko REST (cached)
 │ features/wallet  (Seeker Connect)    │◀── SSE ───────│ priceHub (1 WS, fan-out)     │──▶ CoinGecko WS G1 (≤1 socket)
 │ features/shortfall (scan/plan/build) │──── RPC ─────▶│ intents (payment registry)   │──▶ Jupiter v2 /order /execute
 │ features/checkout (orchestrator)     │               │ identity (.skr, SGT, SIWS)   │──▶ Solana mainnet RPC
 │ features/hardware (QR/NFC/haptics)   │               │ verifier (on-chain check)    │
 └──────────────────────────────────────┘               └──────────────────────────────┘
```

- Mobile talks to Solana RPC directly for the account scan and simple transfers (no secret involved); everything CoinGecko/Jupiter goes through `apps/api`.
- Backend state: in-memory TTL cache + in-memory intent store (Map with TTL). No database needed; optional SQLite only if we want receipts server-side (we don't — receipts live on device).
- RPC: use a free Helius/Triton key on the backend for `getProgramAccounts`-heavy calls; public RPC is fine for the mobile scan (`getTokenAccountsByOwner`).

---

## 4. Backend contracts (`apps/api`)

All responses JSON, zod-validated, errors as `{ error: { code, message } }`.

| Method & path | Input | Output | Notes |
|---|---|---|---|
| `GET /health` | – | `{ ok, ws: 'connected'\|'sleeping', cacheEntries, uptime }` | |
| `GET /api/fx?fiat=NGN` | fiat code | `{ fiat, usdPerFiat, usdcPrice, skrPrice, solPrice, asOf }` | `/simple/price` (30 s) + SKR onchain price (15 s). |
| `GET /api/wallet/:addr/payable-tokens?targetUsd&settlementMint` | | `{ buckets: { profit[], ready[], blocked[] }, solBalanceUsd, pnlAvailable: bool, attribution }` each token `{ mint, symbol, name, image, decimals, balance, balanceUsd, pnlPct?, pnlUsd?, liquidity: 'deep'\|'ok'\|'thin', gtScore, coversTarget }` | Merges balances(30 s) + pnl(60 s) + info(5 m) + pools(60 s). Info/pools only fetched for tokens with balanceUsd ≥ $1 (quota). |
| `POST /api/shortfall/evaluate-burn-candidates` | `{ candidates: [{ mint, uiAmount, recoverableRentUsd }] }` (≤ 30) | `[{ mint, verdict: 'SAFE_TO_BURN'\|'UNINDEXED_MANUAL_ONLY'\|'PROTECTED_DO_NOT_BURN', reason, symbol?, balanceUsd? }]` | Pure classifier + fetchers, unit-tested. |
| `POST /api/intents` | merchant: `{ merchant, settlementMint, tokenAmount, fiat, fiatAmount, label }` | `{ intentId, reference, uri, expiresAt }` | Creates payment intent, returns Solana Pay URI with `reference`. TTL 10 min; quote lock 30 s refreshable. |
| `GET /api/intents/:id` | | intent + `status: 'open'\|'pending'\|'paid'\|'expired'` | |
| `GET /api/intents/:id/stream` | | SSE `status` events | Merchant screen subscribes. |
| `POST /api/quote/lock` | `{ intentId, inputMint, taker }` | `{ requestId, transaction(base64), inAmount, outAmountMin, priceImpactPct, gasless, lockExpiresAt }` | Exact-output emulation (§5.3). |
| `POST /api/quote/execute` | `{ intentId, requestId, signedTransaction }` | `{ signature, status }` | Calls Jupiter `/execute`, then verifier marks intent paid. |
| `POST /api/intents/:id/claim` | `{ signature }` | `{ status }` | For direct transfers / other wallets: backend verifies the tx on-chain then marks paid. |
| `GET /api/identity/resolve/:handle` | `ada` or `ada.skr` | `{ handle, owner, expiresAt, sgt: { verified, memberNumber? } }` | |
| `GET /api/identity/reverse/:addr` | | `{ primary: 'ada.skr'\|null, sgt }` | Uses `getPrimarySkrDomain` only (trustworthy). |
| `POST /api/siws/nonce` | `{ address }` | SIWS payload `{ domain, statement, uri, version:'1', chainId:'solana:mainnet', nonce, issuedAt, expirationTime }` | Nonce 5 min, single use. |
| `POST /api/siws/verify` | `{ address, signedMessage(b64), signature(b64) }` | `{ token(JWT 24h), sgt: { verified, memberNumber } }` | Parse message, check domain/nonce/expiry/chainId, Ed25519 verify, consume nonce, SGT check (+ `DEV_SGT_ALLOWLIST`). |
| `GET /api/stream/prices?mints=a,b` | | SSE `{ mint, usd, ts }` | Subscribes those mints on the single shared socket; ref-counted. |

### 4.1 PriceHub (the shared socket)
- One `ws` client. Ref-count per mint across SSE clients; `set_tokens` on first ref, `unset_tokens` when refs hit 0. Hard cap 100 mints (per-channel limit) — LRU-evict least-recently-requested.
- Lazy connect on first SSE client; disconnect after 15 min with 0 clients; exponential backoff reconnect (1 s → 30 s, jitter) that re-sends the full mint set.
- If the socket is down, SSE clients get REST-polled prices every 15 s (from the cached `token_price` endpoint) flagged `source: 'rest'`. UI never stalls.
- SSE heartbeat comment every 15 s (keeps mobile/proxy connections open).

### 4.2 Quota budget
At 500k/month ≈ 11.5k/day shared across 3 builds, budget TapSettle at ~3k/day. Caching per §5 of the brief plus "info/pools only for tokens ≥ $1" keeps a payer lookup at ~4–8 calls cold, ~0 warm. Add a `/health` counter of upstream calls per hour so we can see it.

---

## 5. Payment protocol

### 5.1 URI (Solana Pay transfer request, interoperable)
```
solana:<merchant>?amount=<ui_amount>&spl-token=<mint>&reference=<ref_pubkey>&label=<ada.skr>&message=<₦15,000>&memo=tapsettle:<intentId>
```
- `amount` in UI units with exactly `decimals` precision, never exponent notation.
- Any Solana Pay wallet (Phantom, Solflare) can pay it directly → backend sees the `reference` → merchant gets Paid ✓. Free interoperability point for the README.
- Parser: strict, rejects unknown mints for settlement (only USDC/SKR), validates base58 + lengths. Unit-tested with fuzz cases.

### 5.2 Settlement paths
- **A. Same token (USDC→USDC, SKR→SKR):** mobile builds `createAssociatedTokenIdempotent` (merchant ATA) + `transferChecked` + reference as read-only key + memo. `signAndSendTransactions`. Then `POST /intents/:id/claim`.
- **B. Swap (anything → USDC/SKR):** backend `/quote/lock` → Jupiter `/order` with `taker`, `receiver=merchant`, `referralAccount/Fee` if merchant not verified. Mobile `signTransactions`, backend `/execute`. Fallback if `/order` with receiver returns no route: order **without** receiver into payer's own ATA + append a transfer in a second tx (bundled in the same `transact`).
- **C. Shortfall:** reclaim tx(s) first (`signAndSend`), then A or B. With Seeker Connect: one `transact` call. With generic MWA: two prompts.

### 5.3 Exact-output emulation (ExactIn only)
```
target = intent.tokenAmount (atomic)
in0 = ceil(target / spotPrice(input→output) * (1 + slippageBps/1e4 + 0.002))
order = GET /order?amount=in0
repeat up to 2×: if order.otherAmountThreshold < target:
    in = ceil(in * target / order.otherAmountThreshold * 1.001); order = GET /order?amount=in
fail with "price moved, retry" if still short
```
Merchant always gets ≥ target; overshoot shown to payer as "incl. ≤0.6% price buffer". Unit-test the math with fixtures (`quoteMath.test.ts`).

### 5.4 Merchant confirmation (Paid ✓)
1. Receive screen creates an intent → subscribes `GET /api/intents/:id/stream`.
2. Payer's app reports signature (`/execute` or `/claim`).
3. Backend **verifies on-chain** (never trusts the client): fetch tx at `confirmed`, check merchant ATA post-balance − pre-balance ≥ target for the settlement mint, and (path A) reference present. Marks `paid`, pushes SSE.
4. Safety net for third-party wallets: backend polls `getSignaturesForAddress(reference)` every 3 s while an intent is open and a merchant is subscribed.
5. Merchant phone: full-screen green "Paid ✓", heavy haptic, local notification, receipt saved.

---

## 6. Pay-From-Profits classification

For each holding with `balanceUsd ≥ $0.50`:
- `liquidity`: top pool reserve ≥ $250k "deep", ≥ $25k "ok", else "thin" → blocked.
- `gtScore < 50` → blocked (unless USDC/SKR/SOL/wSOL, always ready).
- **profit** if `pnlPct > 3%` and not blocked. Sorted by `pnlUsd` desc; top one is the green featured card.
- **ready**: everything else not blocked; USDC, SKR, SOL pinned first.
- If `pnl` is empty/unavailable → no profit bucket, small grey note "Profit data unavailable for this wallet", picker still works. In Demo Mode, fixtures supply the PnL.
- `coversTarget = balanceUsd * 0.99 ≥ targetUsd` (keeps 1% for swap buffer). If no token covers alone → shortfall sheet opens pre-computed for the best token.

---

## 7. Shortfall Cover engine (refined)

### 7.1 Scanner (mobile, `scanner.ts`)
- `getTokenAccountsByOwner` × 2 programs, `jsonParsed`. Plus native SOL balance.
- Per unique `dataLength`: `getMinimumBalanceForRentExemption(BigInt(len))` (never hardcoded). Cache per session.
- Derive per account: `closeYield = lamports` (if closable), `surplus = lamports - minRent`, `unwrapYield = lamports - minRent` for wSOL.
- Token-2022: read `transferFeeAmount.withheldAmount` from parsed extensions; treat missing as 0. Also exclude accounts with `confidentialTransferAccount` non-zero pending balances and with `nonTransferable`/`permanentDelegate` mints from burn.

### 7.2 Planner (`planner.ts`, pure, fully unit-tested)
Inputs: accounts, solPriceUsd, shortfallUsd, burnVerdicts, userToggles. Output: ordered `ReclaimItem[]`, totals, per-priority counts.
- Hard exclusions exactly as brief §6.3 Step 2.
- Priority 1 → 2 → 3 → 4; within a priority sort by yield desc (fewest accounts to cover = smaller tx).
- Stop when `recoveredUsd ≥ shortfallUsd × 1.03 + txFeesUsd`.
- Gas guard: final SOL after all txs ≥ 5,000,000 lamports **unless** Jupiter gasless will apply (then guard is fee of reclaim txs only).
- Items from priority 4 are only included if verdict `SAFE_TO_BURN` (auto) or user manually checked an `UNINDEXED` one.
- "Recover all" mode (Profile → Wallet clean-up) ignores the shortfall stop. Good secondary feature: shows the user's total trapped SOL even when not paying.

### 7.3 Tx builder (`txBuilder.ts`)
- ≤ 10 accounts per tx, v0 messages, compute-budget ix (limit sized per ix type + small priority fee from `getRecentPrioritizationFees`).
- Burn uses `getBurnCheckedInstruction` (decimals-checked) then close.
- **Serialize-and-measure**: after building, assert `bytes ≤ 1232`; if over, split. Test with worst case (10 × Token-2022 burn+close).
- Simulate each tx (`simulateTransaction`) before opening the wallet; drop failing items and rebuild, so the wallet never shows a doomed tx.

### 7.4 Pre-sign card copy
`Closing 6 empty accounts (+0.0089 SOL) · Freeing surplus rent on 9 accounts (+0.0050 SOL) = +0.0139 SOL ($0.82)` — numbers come from planner totals, never hardcoded.

---

## 8. Identity & SGT
- Profile: `SeekerConnectButton variant="sign-in"` → `SeekerConnect.signIn(payloadFromServer)` → `/siws/verify` → store JWT in `expo-secure-store`.
- Badge: "Verified Seeker Merchant · #4821" (member number from `getSeekerGenesisTokens`).
- Label shown on QR/receipts: primary `.skr` name from `/identity/reverse`, else short address. Never use `getSkrDomains()[0]` as identity (spoofable).
- Payer side: when scanning, `label` in the URI is **not trusted**; app re-resolves the merchant address → shows primary name + SGT badge from backend. If URI label ≠ resolved name → amber "Name doesn't match this wallet".
- Non-Seeker devices (`walletAvailability() !== 'certified'`): Seeker Connect falls back to MWA chooser automatically; we also keep `@wallet-ui/react-native-kit` only if the template requires it — avoid two wallet stacks if possible.

---

## 9. Mobile UX (per tab)

Design tokens per brief §8. Typography: system font, large numerals (tabular). One primary action per screen.

**Pay**
- Default: big camera viewfinder (expo-camera barcode scanning) + two chips: "Tap NFC" (hidden if unsupported) · "Paste link".
- After scan: Merchant header (avatar, `ada.skr`, badge), amount in fiat big, token amount small.
- Token picker sheet: green featured profit card, then Ready list. Blocked collapsed: "3 tokens hidden — low liquidity".
- Shortfall sheet (teal) if needed; toggle per priority; burn items listed individually with red/amber styling.
- Confirm button: "Pay ₦15,000" → wallet → progress steps (Recovering rent ✓ → Paying ✓) → success screen with confetti-free calm check, haptic, "View on Solscan".
- Errors in plain language: "Price moved — tap to refresh (2 s)", "Wallet declined", "Not enough even with clean-up: short $1.20".

**Receive**
- Fiat selector (flag + code) and settlement toggle USDC/SKR at top; keypad; "Charge" button.
- Charge screen: QR (high contrast, quiet zone), fiat big, token amount + 30 s ring (refreshes intent quote automatically while open), Copy link, NFC ready pill (Tier 2), Paid ✓ takeover.
- Attribution footer.

**Receipts**
- List grouped by day; each: fiat amount, merchant/payer name, token, "+0.0139 SOL recovered" teal pill, Solscan.
- Header totals: "Paid ₦45,000 · Received $36 · Recovered 0.041 SOL".

**Profile**
- Seeker Connect / sign-in, `.skr` + badge, preferred settlement (USDC/SKR), default fiat, network toggle, Demo Mode toggle, "Wallet clean-up" (recover-all) entry, about/attribution.

Permissions in `app.json`: CAMERA, NFC (`uses-feature required=false`), POST_NOTIFICATIONS, VIBRATE. No location, no storage.

---

## 10. Demo Mode
- Live CoinGecko prices/FX/WS always real.
- Fixtures replace: wallet holdings + PnL (realistic profit card), scanner accounts (mix of empty, old-rent accounts with real surplus computed from **live** `getMinimumBalanceForRentExemption`, wSOL dust, a frozen account, an NFT, a T22 withheld-fee account, unindexed dust) — so judges see every exclusion rule visibly working.
- Signing in Demo Mode: on Devnet, a real tiny self-transfer/memo tx signed via MWA so judges still experience a real signature; settlement panel clearly labelled "Demo".
- Second-device-free demo: Receive screen has "Simulate payer" that opens Pay with the current URI on the same phone.

---

## 11. Testing
- **API (vitest):** burnOracle verdict table (every branch), quoteMath (exact-out iteration, decimals, overshoot cap), sgtAuth (nonce reuse, expiry, wrong domain, bad sig, allowlist), cache TTL/SWR, priceHub ref-counting (mock ws), intent verifier with recorded tx fixtures.
- **Mobile (vitest/jest for pure TS):** planner priority/stop rule, all exclusions, gas guard, tx size ≤ 1232 worst case, URI parse/encode round-trip + malicious inputs, fiat formatting for all 8 currencies.
- **Devnet integration script** (`scripts/devnet-smoke.ts`): create accounts, simulate WithdrawExcessLamports/UnwrapLamports on both token programs. Run once before enabling on mainnet.
- **Manual device matrix:** Seeker (Seed Vault), Android phone + Phantom/Solflare, emulator + Fake Wallet.
- **Release gates:** brief §10 Phase 4 checklist + `grep` secret audit on APK + `git log -p | grep` audit.

---

## 12. Risks

| Risk | Mitigation |
|---|---|
| `signTransactions` unsupported/disabled by some MWA wallets | Detect via capabilities; fall back to Jupiter `/build` + `signAndSendTransactions` (loses gasless). |
| Jupiter `receiver` → no route for exotic tokens | Fallback route without receiver + transfer (§5.2 B). |
| Withdraw-excess/unwrap not yet on classic SPL in some cluster | Devnet smoke; feature-flag per program at runtime via `simulateTransaction`. |
| PnL empty for many wallets | Graceful fallback; Demo fixtures. |
| CoinGecko WS drops | REST fallback in priceHub. |
| Seeker Connect needs https identity URI | Use hosted backend domain or project landing page URL. |
| Shared CoinGecko quota exhausted by other builds | Per-app hourly counter + circuit breaker serving stale cache. |
| Judges have no SOL | Demo Mode + Devnet + Jupiter gasless for ≥$10 swaps. |

---

## 13. Build order (dependency-ordered, no dates)

1. **Phase 0** — repo, skills, scaffold mobile (template) + api (Hono), debug APK installs on phone, Seeker Connect connect works. **STOP & report.**
2. API foundation: config, cache, CoinGecko REST client, `/fx`, `/health`, deploy to host. Tests.
3. PriceHub + SSE. Tests.
4. Identity: `.skr` reverse/resolve, SIWS + SGT. Tests. Profile tab wired (first real end-to-end on device).
5. Intents + URI encode/parse + Receive tab (keypad, FX, QR, live ring, Paid ✓ via SSE).
6. Pay tab path A (same-token transfer) + verifier → **first real mainnet payment between two wallets.**
7. Payable-tokens + picker + path B (Jupiter, exact-out emulation, execute).
8. Shortfall: scanner → planner → builder → devnet smoke → sheet UI → `transact` bundling.
9. Burn oracle + priority 4 UI.
10. Receipts, notifications, haptics polish, Demo Mode fixtures.
11. NFC Tier 1 → Tier 2 (HCE) if stable.
12. Release build, audits, README, screenshots, video.

Each step ends with tests green + APK installable.

---

## 14. Submission package
- GitHub Release with signed `app-release.apk` (+ keystore kept out of git).
- README sections per brief §10 + "Verified numbers" (rent before/after table — great judge hook).
- 3 min video following §1 story exactly; 4 screenshots (Receive QR, Profit picker, Shortfall sheet, Paid ✓).
- dApp Store readiness: icon, splash, adaptive icon, `versionCode`, privacy note (no data collected, receipts on-device).

---

## 15. Open inputs needed from the project owner
1. ~~GitHub repo~~ → `connex123/tapsettle-seeker` ✅
2. Hosting choice/account (Fly.io / Railway / Render) and a domain or https URL for Seeker Connect identity.
3. Jupiter API key (free at developers.jup.ag/portal) — keyless 0.5 RPS is too slow for exact-out iteration.
4. Optional: Helius (or similar) RPC key for the backend.
5. Optional: Jupiter referral account for the "0% fee" model (D6), or drop the fee claim.
6. Test wallets: which wallet app on the Seeker (Seed Vault?), and a second wallet/phone for merchant↔payer tests.
