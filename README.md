# TapSettle

**Tap or scan to pay with any token — on Solana Seeker.**
Merchants charge in their own currency (₦, €, $, £, ₱, R$…) and get USDC or SKR. Payers spend tokens they're in profit on, and if they're a little short, TapSettle covers the gap from wallet clutter and trapped rent.

> Built for the CoinGecko × Superteam "Long Tail: Seeker Mobile Apps" hackathon. 🚧 Work in progress.

- 📄 Spec: [`TAPSETTLE_GROKBOT_MASTER.md`](TAPSETTLE_GROKBOT_MASTER.md) · Build plan: [`TAPSETTLE_PLAN.md`](TAPSETTLE_PLAN.md)
- 📦 APK download: _GitHub Releases (coming soon)_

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
| `POST /api/quote/lock` → `POST /api/quote/execute` | Jupiter v2 exact-output emulation (merchant receives ≥ the bill), then execute + verify |
| `GET /api/identity/resolve/:handle`, `/reverse/:addr` | `.skr` names + Seeker Genesis Token badge |
| `POST /api/siws/nonce`, `/api/siws/verify`, `GET /api/session` | Sign-In With Solana, server-verified, SGT-gated merchant badge |
| `GET /api/stream/prices?mints=` | Live CoinGecko prices over SSE |

Any Solana Pay wallet (Phantom, Solflare…) can pay a TapSettle QR. The backend spots the `reference` key on-chain, so the merchant still gets Paid ✓.

### Deploy

```bash
cd apps/api && docker build -t tapsettle-api .
docker run -p 8787:8787 -e COINGECKO_API_KEY=... tapsettle-api
```

Optional env: `JUPITER_API_KEY`, `SOLANA_MAINNET_RPC_URL`, `SESSION_SECRET`, `JUPITER_REFERRAL_ACCOUNT` (see `apps/api/.env.example`).

## How Solana Mobile is used
_Coming in Phase 1–3._

---
Market & safety data powered by CoinGecko.
