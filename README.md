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
_Coming in Phase 1._

## How Solana Mobile is used
_Coming in Phase 1–3._

---
Market & safety data powered by CoinGecko.
