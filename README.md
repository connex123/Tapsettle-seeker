# TapSettle

**Tap or scan to pay with any token — on Solana Seeker.**
Merchants charge in their own currency (₦, €, $, £, ₱, R$…) and get USDC or SKR. Payers spend tokens they're in profit on, and if they're a little short, TapSettle covers the gap from wallet clutter and trapped rent.

> Built for the CoinGecko × Superteam "Long Tail: Seeker Mobile Apps" hackathon.

- ▶️ **Demo video (2:16):** [YouTube](https://youtu.be/ydSgaYo5iuo) · [X](https://x.com/tadesalpha/status/2132866001163182396)
- 📄 Spec: [`TAPSETTLE_GROKBOT_MASTER.md`](TAPSETTLE_GROKBOT_MASTER.md) · Build plan: [`TAPSETTLE_PLAN.md`](TAPSETTLE_PLAN.md)
- 📦 APK download: [GitHub Releases](https://github.com/connex123/Tapsettle-seeker/releases/latest) · Site: [connex123.github.io/Tapsettle-seeker](https://connex123.github.io/Tapsettle-seeker)

## Screenshots

Demo mode, from the app's own screens. Every screen with prices or safety data carries the CoinGecko attribution.

| Charge by QR or payment link | Pay with any token | Live CoinGecko markets | Recover trapped SOL |
|---|---|---|---|
| <img src="docs/screenshots/receive-payment-link.png" width="200" alt="Receive: a $25 payment link with QR, rate locked in USDC"> | <img src="docs/screenshots/checkout-pay-with-any-token.png" width="200" alt="Checkout: pay a $12.50 bill from a token in profit, auto-swapped to USDC"> | <img src="docs/screenshots/wallet-coingecko-markets.png" width="200" alt="Wallet: SOL, USDC and SKR prices with 7-day charts from CoinGecko"> | <img src="docs/screenshots/recover-trapped-sol.png" width="200" alt="Wallet clean-up: SOL locked in empty token accounts"> |

## Repo layout

| Path | What |
|---|---|
| `apps/api` | Node + Hono backend proxy. The **only** place the CoinGecko key lives. |
| `apps/mobile` | Native Android app (Expo, React Native, `@solana/kit`, Seeker Connect / MWA). No API keys. |

## Run locally

```bash
# Backend
cd apps/api && cp .env.example .env   # put your CoinGecko key in .env
npm install && npm run dev            # http://localhost:8787/health
```

```bash
# Mobile (needs Android SDK + a device or emulator; Expo Go will NOT work — MWA needs a dev build)
cd apps/mobile && cp .env.example .env  # emulator: 10.0.2.2 reaches your laptop; phone: use your LAN IP
npm install && npm run android
```

Tests: `npm test` at the repo root runs both apps' unit tests.

## How CoinGecko API is used

Every CoinGecko call happens in `apps/api`, against `https://pro-api.coingecko.com/api/v3` with the `x-cg-pro-api-key` header. The mobile app never sees the key; CI greps the APK to prove it.

| Feature in the app | CoinGecko endpoint | Cache |
|---|---|---|
| **Pay in your own currency**: ₦15,000 → exact USDC/SKR | `/simple/price` (USDC + SOL in 8 fiats) + `/onchain/simple/networks/solana/token_price/{SKR}` | 30 s / 15 s |
| **Pay From Profits** token picker | `/onchain/wallets/{addr}/balances` + `/onchain/wallets/{addr}/pnl` | 30 s / 60 s |
| **Scam & impostor guard** (fake "SKR" with fake liquidity is blocked) | `/onchain/networks/solana/tokens/{mint}/info` (GT score, honeypot, mint/freeze authority) + `/tokens/{mint}?include=top_pools` (reserve) | 5 min / 60 s |
| **Burn Safety Oracle**: which dust is safe to close for rent | Same token info + pools; unindexed tokens are never auto-selected | 5 min |
| **Exact-out swap sizing** (first Jupiter guess) | `/onchain/simple/networks/solana/token_price/{a,b}` | 15 s |
| **Wallet tab: live markets** (SOL / USDC / SKR price, 24h change, market cap, volume, 7-day chart) | `/coins/markets?sparkline=true&price_change_percentage=24h`; SKR's coin id read from its GeckoTerminal token record | 60 s |
| **Wallet tab: portfolio + per-token safety sheet** (value, unrealized PnL, spendable profit, trust gauge, mint/freeze authority, holders, top pools) | Wallet balances + PnL above, plus token info + top pools | 30 s – 5 min |
| **Live prices on screen** | **WebSocket** `wss://stream.coingecko.com/v1` channel `OnchainSimpleTokenPrice`, fanned out to phones over SSE | live |

Quota discipline: **one** WebSocket for all users (ref-counted subscriptions, ≤100 tokens, sleeps after 15 min idle, REST fallback every 15 s if it drops), stale-while-revalidate caching with in-flight de-duplication, an hourly call budget, and `Retry-After`-aware back-off. `GET /health` shows live call counts.

Every screen with prices, PnL or safety verdicts shows **"Market & safety data powered by CoinGecko"**.

## Backend API (`apps/api`)

| Endpoint | Purpose |
|---|---|
| `GET /api/fx?fiat=NGN`, `GET /api/fx/convert` | Settlement asset prices in local fiat |
| `GET /api/wallet/:addr/payable-tokens?targetUsd=` | Profit / ready / blocked buckets with reasons |
| `POST /api/shortfall/evaluate-burn-candidates` | `SAFE_TO_BURN` / `UNINDEXED_MANUAL_ONLY` / `PROTECTED_DO_NOT_BURN` |
| `POST /api/intents` → `GET /api/intents/:id/stream` | Merchant payment request (Solana Pay URI with `reference`) and live Paid ✓ over SSE |
| `POST /api/intents/:id/claim` | Payer reports a signature; **verified on-chain** (reference + merchant balance delta) |
| `POST /api/intents/:id/cancel` | Merchant cancels an open request. Needs the `cancelToken` returned only at creation, so payers can’t cancel it |
| `POST /api/quote/lock` → `POST /api/quote/execute` | Jupiter v2 exact-output emulation (merchant receives ≥ the bill), then execute + verify |
| `GET /api/identity/resolve/:handle`, `/reverse/:addr` | `.skr` names + Seeker Genesis Token badge |
| `POST /api/siws/nonce`, `/api/siws/verify`, `GET /api/session` | Sign-In With Solana, server-verified, SGT-gated merchant badge |
| `GET /api/stream/prices?mints=` | Live CoinGecko prices over SSE |
| `GET /api/markets` | SOL / USDC / SKR market rows with 7-day sparklines |
| `GET /api/token/:mint/safety` | GeckoTerminal trust score, honeypot, authorities, holders, top pools |

Any Solana Pay wallet (Phantom, Solflare…) can pay a TapSettle QR. The backend spots the `reference` key on-chain, so the merchant still gets Paid ✓.

### Deploy

```bash
cd apps/api && docker build -t tapsettle-api .
docker run -p 8787:8787 -e COINGECKO_API_KEY=... tapsettle-api
```

Optional env: `JUPITER_API_KEY`, `SOLANA_MAINNET_RPC_URL`, `SESSION_SECRET`, `JUPITER_REFERRAL_ACCOUNT` (see `apps/api/.env.example`).

## How Solana Mobile is used

TapSettle is a native Android app (Expo dev build, not a web wrapper) built for the Seeker.

| Feature | How |
|---|---|
| **Wallet** | On a Seeker, `@solana-mobile/seeker-connect-react-native` talks to the device's own wallet. On any other Android phone, Mobile Wallet Adapter opens Phantom, Solflare or Backpack. Each wallet hand-off is one fresh MWA session: Sign-In With Solana rides along with `authorize`, and Shortfall Cover signs the reclaim transactions and the payment in the **same** session, so the wallet opens only once. |
| **Sign in with Solana** | The server issues a single-use nonce, the wallet signs a SIWS message, and the server verifies it before minting a session. |
| **Seeker Genesis Token** | After SIWS, the backend checks the wallet holds an SGT (Token-2022, mint authority and group verified) and shows a Seeker badge on the merchant's charge screen. |
| **`.skr` names** | Shown in place of raw addresses on the profile and at checkout (resolved server-side). |
| **Payments** | Solana Pay URIs over QR (camera) and NFC tags, with a `reference` key and a `tapsettle:` memo. The merchant screen flips to Paid over SSE once the backend verifies the transfer on-chain. |
| **Rent recovery** | Live `getMinimumBalanceForRentExemption` for every account size. Closes empty accounts and runs `WithdrawExcessLamports` on legacy over-funded accounts. Never touches NFTs, wSOL balances, frozen or unindexed tokens, or Token-2022 accounts with withheld fees. |
| **Android integration** | Launcher shortcuts (Pay / Charge / Recover SOL) and a Quick Settings "TapSettle Charge" tile (`plugins/with-shortcuts-tile.js`), haptics, and local notifications. |
| **Demo Mode** | Devnet only: sample holdings, live prices and live rent, plus a server-side simulated payer, so judges can try the full loop without funds. |

### Build the APK

```bash
cd apps/mobile && npm ci && npx expo prebuild -p android
cd android && ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
```

Set `EXPO_PUBLIC_API_BASE_URL` (see `apps/mobile/.env.example`) to point the app at your backend. The app holds no API keys.

---
Market & safety data powered by CoinGecko.
