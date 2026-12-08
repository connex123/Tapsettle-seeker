# TapSettle — Complete Autonomous Agent Execution Brief & Master Spec

> **Instructions for Grokbot:** Read this entire document from top to bottom before writing any code. Treat Section 1 as your binding operating orders and Sections 2–10 as your authoritative technical specification. Do not skip Phase 0 or any verification gate.

---

## 1. Autonomous Agent Execution Directives (Read First)

You are building **TapSettle**, a native Android Solana Mobile Seeker application for the **CoinGecko x Superteam "Long Tail: Seeker Mobile Apps"** hackathon.

### Core Mission
Build a phone-native **"Tap or Scan to Pay with Any Token"** P2P and Merchant POS app where:
1. Merchants price bills in local fiat (`USD`, `EUR`, `GBP`, `NGN`, `PHP`, `BRL`, `CAD`, `AUD`) and broadcast payment requests over **NFC NDEF** and **Camera QR** using their **`.skr` domain** and **Seeker Genesis Token (SGT)** verified-merchant badge.
2. Payers scan or tap and pay from **tokens they are currently in profit on** ("Pay From Your Profits"), settling atomically into exact **USDC or `SKR`** via Jupiter Swap v2.
3. Whenever a payer's active balance is slightly short of the bill, TapSettle's **4-Source Shortfall Cover Engine** automatically covers the gap using:
   - **Priority 1:** Closing empty SPL / Token-2022 accounts (`CloseAccount`)
   - **Priority 2:** Unwrapping stray Wrapped SOL dust (`UnwrapLamports`, discriminator `45`)
   - **Priority 3:** Withdrawing 2026 `SIMD-0437` surplus rent from active accounts without closing them (`WithdrawExcessLamports`, discriminator `38`)
   - **Priority 4:** Opt-in burning of **CoinGecko-verified** worthless/rugged dust (`Burn` + `CloseAccount`)

### Non-Negotiable Operating Rules
1. **Install Official 2026 Agent Skills First:**
   Before scaffolding or writing code, install both skill packs so you use exact 2026 SDK and API contracts:
   ~~~bash
   npx skills add solana-mobile/solana-mobile-skills -g -y
   npx skills add coingecko/skills -g -y
   ~~~
2. **Mandatory Phase 0 APK Smoke Test Gate (STOP & REPORT):**
   Before building product screens:
   - Scaffold `apps/mobile` using `npx solana-mobile@latest create --template gh:solana-mobile/templates/mobile/expo-kit-wallet`.
   - Verify TypeScript compiles cleanly, unit tests execute, and an installable Android `.apk` compiles cleanly.
   - **Pause and report** the generated APK path and Fake Wallet connect check before proceeding to Phase 1.
3. **Zero-Disqualification Security & Compliance Rules:**
   - **NEVER** place, reference, or bundle `COINGECKO_PRO_API_KEY` anywhere in `apps/mobile`. Every CoinGecko REST call and WebSocket connection MUST live strictly inside `apps/api`.
   - **NEVER** commit `.env` files or real keys to git history.
   - **NEVER** wrap a web app or PWA. All UI must be native React Native (Expo + Uniwind) using real Android hardware APIs (`expo-camera`, NFC NDEF, `expo-haptics`, `expo-notifications`), with clean emulator fallbacks so judges can test smoothly on both Seeker hardware and Android emulators with Fake Wallet.
   - **NEVER** hardcode `0.00203928` (`2039280` lamports) for Solana rent. Always fetch live `rpc.getMinimumBalanceForRentExemption(BigInt(dataLength)).send()` dynamically so 2026 `SIMD-0437` rent reductions calculate accurately.
   - **NEVER** auto-select unindexed tokens, NFTs (`decimals === 0`), Wrapped SOL, frozen accounts, or Token-2022 accounts with withheld transfer fees for burning.
   - **ALWAYS** render visible CoinGecko attribution (`"Market & safety data powered by CoinGecko"`) on every screen showing prices, PnL, or token safety data.
4. **Shared CoinGecko Quota Discipline:**
   The CoinGecko Analyst API key (500k monthly calls, 500 RPM, 10 concurrent sockets) is shared across multiple hackathon builds. `apps/api` MUST:
   - Use **at most 1 WebSocket connection** total.
   - Fan out live ticks to mobile clients over Server-Sent Events (SSE).
   - Cache REST endpoints strictly according to Section 4 TTLs.
   - Auto-disconnect the CoinGecko WebSocket after **15 minutes of zero active SSE clients** (wake automatically on the next client request).

---

## 2. Hackathon Context & Judging Alignment

- **Track:** Long Tail: Seeker Mobile Apps with CoinGecko Data
- **Deadlines:**
  - Free CoinGecko Analyst API key claim cutoff: **Dec 12, 2026 at 23:59 UTC**
  - Final submission cutoff: **Dec 15, 2026 at 23:59 UTC**
  - Winners announced: **Dec 22, 2026**
- **Primary Judging Lens:** *"Does this app only make sense on a phone? Could a non-expert use it without help? Does CoinGecko data meaningfully drive the core workflow? Can judges install the APK and sign a transaction via Mobile Wallet Adapter (MWA)?"*
- **Explicit Bonus Criteria Targeted:**
  - Native **Seeker Connect** + MWA (with Fake Wallet compatibility)
  - **`.skr` domain** resolution for human-readable merchant names
  - **Seeker Genesis Token (SGT)** server-side SIWS verification ("Verified Seeker Merchant — 0% Fee")
  - Native **`SKR` token** support for payment and merchant settlement
  - Solana dApp Store readiness (clean native Android build, icon/splash assets, proper permissions)

---

## 3. Verified 2026 Constants & SDK Stack

### Canonical Solana Mainnet Addresses
| Asset / Program | Address | Notes |
| :--- | :--- | :--- |
| **USDC Mint** | `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` | 6 decimals |
| **SKR (Seeker) Mint** | `SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3` | 6 decimals |
| **Wrapped SOL (wSOL) Mint** | `So11111111111111111111111111111111111111112` | 9 decimals |
| **SGT Token-2022 Group** | `GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te` | Seeker Genesis Token verification |
| **SPL Token Program** | `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA` | Classic SPL accounts |
| **Token-2022 Program** | `TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb` | Token Extensions accounts |

### Mobile Dependencies (`apps/mobile`)
Scaffolded strictly from `gh:solana-mobile/templates/mobile/expo-kit-wallet`:
- `@solana/kit` (v8+)
- `@solana-program/token` and `@solana-program/token-2022` (provides `getCloseAccountInstruction`, `getUnwrapLamportsInstruction`, `getWithdrawExcessLamportsInstruction`, `getBurnInstruction`, `getTransferCheckedInstruction`)
- `@solana-mobile/seeker-connect-react-native` (1-tap Seeker Connect with automatic MWA / Fake Wallet fallback)
- `@wallet-ui/react-native-kit` (pre-wired MWA hooks and SIWS `signIn`)
- `expo-camera` (QR code scanning)
- `react-native-nfc-manager` (NFC NDEF tap-to-pay/receive, safely guarded when NFC hardware is absent on emulators)
- `expo-haptics` (tactile confirmation on scan, shortfall toggle, and tx finality)
- `expo-notifications` (instant local push receipt on settlement)
- `react-native-qrcode-svg` (merchant QR code generation)
- `expo-secure-store` (persisting user preferences & receipt history)

### Backend Proxy Dependencies (`apps/api`)
Node.js 24 LTS + TypeScript + Hono (or Fastify):
- `@solana/kit` (v8+)
- `@solana-mobile/skr-domain` (`resolveSkrDomain` — requires mainnet-beta RPC)
- `@solana-mobile/skr-genesis-token` (`hasSeekerGenesisToken` — requires mainnet-beta RPC)
- `ws` (single shared CoinGecko WebSocket client)
- `zod` (strict request/response schema validation)
- `vitest` (deterministic unit test runner)

---

## 4. Monorepo Architecture

~~~text
tapsettle-seeker/
├── TAPSETTLE_GROKBOT_MASTER.md
├── README.md
├── apps/
│   ├── api/                           # Backend proxy (ONLY place COINGECKO_PRO_API_KEY exists)
│   │   ├── .env.example
│   │   ├── package.json
│   │   ├── src/
│   │   │   ├── server.ts
│   │   │   ├── config.ts
│   │   │   ├── services/
│   │   │   │   ├── cache.ts           # In-memory TTL cache with stale-while-revalidate safety
│   │   │   │   ├── coingeckoRest.ts   # Typed CoinGecko Pro REST client
│   │   │   │   ├── coingeckoWs.ts     # Single shared WSS (G1) + 10s ping/pong + 15m idle sleep
│   │   │   │   ├── burnOracle.ts      # CoinGecko Burn Safety Oracle classifier
│   │   │   │   ├── jupiterV2.ts       # Jupiter Swap API v2 (/order + /execute)
│   │   │   │   ├── skrDomain.ts       # @solana-mobile/skr-domain mainnet resolver
│   │   │   │   └── sgtAuth.ts         # Server-side SIWS nonce store + Ed25519 verify + SGT check
│   │   │   └── routes/
│   │   │       ├── health.ts          # GET /health
│   │   │       ├── wallet.ts          # GET /api/wallet/:address/payable-tokens
│   │   │       ├── shortfall.ts       # POST /api/shortfall/evaluate-burn-candidates
│   │   │       ├── quote.ts           # POST /api/quote/lock & POST /api/quote/execute
│   │   │       ├── identity.ts        # GET /api/identity/resolve/:handle
│   │   │       ├── siws.ts            # POST /api/siws/nonce & POST /api/siws/verify
│   │   │       └── stream.ts          # GET /api/stream/prices (SSE fan-out)
│   │   └── tests/
│   │       ├── burnOracle.test.ts
│   │       ├── quoteMath.test.ts
│   │       └── sgtAuth.test.ts
│   └── mobile/                        # Native Android Expo app (ZERO CoinGecko keys)
│       ├── .env.example
│       ├── app.json
│       ├── app/
│       │   ├── _layout.tsx
│       │   └── (tabs)/
│       │       ├── pay.tsx            # Tab 1: Scan QR / Tap NFC / Paste URI + Checkout + Shortfall Sheet
│       │       ├── receive.tsx        # Tab 2: Merchant Fiat POS Keypad + Live QR & NFC Emit
│       │       ├── receipts.tsx       # Tab 3: Payment & Rent-Recovered History
│       │       └── profile.tsx        # Tab 4: Seeker Connect, .skr ID, SGT Badge, Demo Mode
│       ├── src/
│       │   ├── features/
│       │   │   ├── wallet/            # Seeker Connect + MWA provider + SIWS hook
│       │   │   ├── shortfall/
│       │   │   │   ├── scanner.ts     # SPL + Token-2022 scanner + live SIMD-0437 rent lookup
│       │   │   │   ├── planner.ts     # Deterministic 4-source shortfall cover optimizer
│       │   │   │   └── txBuilder.ts   # Builds <=10-account reclaim txs with @solana-program/token(-2022)
│       │   │   ├── checkout/          # Pay-From-Profits picker + 2-tx MWA settlement orchestrator
│       │   │   ├── hardware/          # NFC NDEF read/write, QR URI parser/encoder, haptics, notifications
│       │   │   └── demo/              # Emulator-friendly Demo Shortfall & Profits fixtures
│       │   └── components/            # Light-mode fintech UI primitives + CoinGeckoAttribution
│       └── tests/
│           ├── shortfallPlanner.test.ts
│           ├── shortfallExclusions.test.ts
│           └── paymentUri.test.ts
~~~

---

## 5. CoinGecko Analyst API & WebSocket Spec (`apps/api` Only)

- **Base REST URL:** `https://pro-api.coingecko.com/api/v3`
- **Auth Header:** `x-cg-pro-api-key: ${process.env.COINGECKO_PRO_API_KEY}`
- **Base WebSocket URL:** `wss://stream.coingecko.com/v1`

| Feature | Exact Endpoint / Channel | Purpose & Key Response Fields | Server Cache TTL |
| :--- | :--- | :--- | :--- |
| **Wallet Holdings** | `GET /onchain/wallets/{address}/balances?networks=solana` | Lists all Solana tokens held by the payer with live USD values (always query `solana` explicitly) | `30s` |
| **Pay-From-Profits PnL** | `GET /onchain/wallets/{address}/pnl?networks=solana` | Per-token unrealized PnL % and USD gain to bubble up "In Profit" tokens | `60s` |
| **Token Safety Score** | `GET /onchain/networks/solana/tokens/{address}/info` | GeckoTerminal `gt_score` and metadata to filter spam/honeypots and inform Burn Oracle | `5m` |
| **Pool Liquidity Guard** | `GET /onchain/networks/solana/tokens/{address}?include=top_pools` | Top pool `reserve_in_usd`; blocks paying with tokens whose top pool is `< $25,000` and verifies dead pools for Burn Oracle | `60s` |
| **Spot Token Prices** | `GET /onchain/simple/networks/solana/token_price/{addresses}` | Batch-prices Solana mints (payment tokens, SOL, SKR, and Priority 4 burn candidates) | `15s` |
| **Local Fiat FX Rates** | `GET /simple/price?ids=usd-coin,solana&vs_currencies=usd,eur,gbp,ngn,php,brl,cad,aud` | Converts merchant local fiat (`₦15,000`, `€14.50`, `$12.00`, etc.) into exact USDC or `SKR` target amounts | `30s` |
| **30s Live Quote Lock** | WSS Channel `OnchainSimpleTokenPrice` (`G1`) | Subscribes to `{"network_id:token_addresses":["solana:<mint>"]}`; responds to 10s pings, fans out via SSE (`/api/stream/prices`), auto-sleeps after 15m idle | Live SSE |

---

## 6. Core Feature & Technical Contracts

### 6.1 Merchant POS & P2P Request Flow (NFC + QR + `.skr`)
1. Merchant picks local fiat currency (`USD`, `EUR`, `GBP`, `NGN`, `PHP`, `BRL`, `CAD`, `AUD`), settlement asset (`USDC` or `SKR`), and enters the amount on a clean fintech keypad (e.g., `₦15,000` or `$12.00`).
2. App converts fiat to exact settlement token amount using CoinGecko FX + live SSE price tick (30-second countdown ring).
3. App encodes a Solana Pay–compatible TapSettle URI:
   ~~~text
   solana:<merchant_pubkey>?amount=<token_amount>&spl-token=<settlement_mint>&label=<skr_handle_or_name>&memo=tapsettle:<fiat_code>:<fiat_amount>:<quote_id>
   ~~~
4. Merchant screen simultaneously displays:
   - High-contrast scannable **QR code** (`react-native-qrcode-svg`).
   - **NFC NDEF Tap Ready** broadcast (gracefully hidden if `NfcManager.isSupported()` returns false on an emulator).
   - **Copy Payment URI** button (essential for quick emulator/judge testing).

### 6.2 "Pay From Your Profits" Smart Token Picker
When the payer scans a QR, taps NFC, or pastes a Payment URI:
1. Mobile parses the URI and resolves the merchant's `.skr` domain (`GET /api/identity/resolve/:handle`) and Verified Seeker Merchant (SGT) badge.
2. Mobile calls `GET /api/wallet/:payerPubkey/payable-tokens?targetUsd=<amount>&settlementMint=<mint>`.
3. Backend merges CoinGecko `/balances`, `/pnl`, `/info`, and `/top_pools` and classifies every token into 3 buckets:
   - **Bucket 1 — In Profit (Featured Green Card):** Unrealized PnL `> +3%`, `reserve_in_usd >= $25,000`, `gt_score >= 50`, balance covers target (or partial balance if paired with Shortfall Cover). Copy: *"Up +31.4% · Pay from profits · Deep liquidity"*.
   - **Bucket 2 — Ready to Pay:** `USDC`, `SKR`, `SOL`, or verified liquid tokens (`reserve_in_usd >= $25,000`, `gt_score >= 50`).
   - **Bucket 3 — Blocked / Dust:** Hidden from the main token picker (illiquid `< $25,000` or low `gt_score`) so beginners never attempt broken swaps; low-value dust is evaluated separately by the Shortfall Cover Engine.

### 6.3 The 4-Source "Shortfall Cover" Engine (Flagship Feature)
Triggered automatically whenever the user's selected liquid balance leaves a shortfall (e.g., `$0.10` to `$15.00` short), OR when the user taps **"Cover with Wallet Clutter & Trapped Rent"** on the checkout sheet.

#### Step 1: Onchain Account Scanner (`apps/mobile/src/features/shortfall/scanner.ts`)
- Fetch all token accounts owned by the payer across **both** `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA` (SPL Token) and `TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb` (Token-2022) using `getTokenAccountsByOwner` (`encoding: 'jsonParsed'`).
- Extract per account: `address`, `programId`, `mint`, `decimals`, `rawAmount`, `uiAmount`, `state` (`initialized` / `frozen`), `lamports`, `dataLength`, and Token-2022 extensions (specifically `transferFeeAmount`).
- **Dynamic `SIMD-0437` Rent Lookup (MANDATORY):** Collect unique `dataLength` values (e.g., `165` bytes for classic SPL; larger lengths for Token-2022 extensions) and query live:
  ~~~ts
  const minRentLamports = await rpc
    .getMinimumBalanceForRentExemption(BigInt(dataLength))
    .send();
  ~~~
  Never add 128 bytes manually and never hardcode `2039280`.

#### Step 2: Hard Pre-Filter Exclusions (`planner.ts`)
Enforce these guards before any account enters the reclaim plan:
1. **Frozen Accounts (`state === 'frozen'`):** STRICTLY EXCLUDED from Priority 1 (`CloseAccount`) and Priority 4 (`Burn`). Allowed ONLY in Priority 3 (`WithdrawExcessLamports`), because withdrawing excess lamports does not mutate frozen token state.
2. **NFTs & Semi-Fungible Assets (`decimals === 0`):** STRICTLY EXCLUDED from Priority 4 (`Burn`).
3. **Wrapped SOL (`So11111111111111111111111111111111111111112`):** Route ONLY to Priority 2 (`UnwrapLamports`) or Priority 1 (`CloseAccount` if balance is 0). NEVER pass to `Burn`.
4. **Token-2022 Withheld Transfer Fees:** If `transferFeeAmount.withheldAmount > 0`, exclude from `CloseAccount` and `Burn` so the batch transaction cannot fail onchain.
5. **Gas Reserve Protection:** Always preserve at least `0.005 SOL` (`5_000_000n` lamports) of native SOL in the payer's wallet for transaction fees.

#### Step 3: Strict 4-Tier Safety Priority Order
Accumulate reclaimable accounts strictly in priority order and **stop adding items once `recoveredSolUsd >= shortfallUsd * 1.03`** (3% slippage & fee cushion):

| Priority | Source | Condition | Instruction (`@solana-program/token` / `token-2022`) | Default UI State |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **Empty Accounts** | `rawAmount === 0n` and not frozen and no withheld fees | `getCloseAccountInstruction({ account, destination: owner, owner })` | Auto-checked (Zero risk) |
| **2** | **Stray Wrapped SOL** | `mint === wSOL` and `lamports > minRentLamports` | `getUnwrapLamportsInstruction({ source, destination: owner, authority: owner })` (disc. `45`) | Auto-checked (Zero risk) |
| **3** | **2026 `SIMD-0437` Surplus Rent** | Active account where `lamports - minRentLamports > 10_000n` | `getWithdrawExcessLamportsInstruction({ source, destination: owner, authority: owner })` (disc. `38`) | Auto-checked (Zero risk — keeps all tokens!) |
| **4** | **Dead / Rugged Dust** | Non-zero SPL/T22 (`decimals > 0`, not frozen, not wSOL, no withheld fees) classified by CoinGecko Burn Safety Oracle | `getBurnInstruction(...)` + `getCloseAccountInstruction(...)` | Auto-checked ONLY if `SAFE_TO_BURN`; `UNINDEXED_MANUAL_ONLY` ALWAYS unchecked with yellow warning |

#### Step 4: CoinGecko Burn Safety Oracle (`apps/api/src/services/burnOracle.ts`)
Endpoint: `POST /api/shortfall/evaluate-burn-candidates`
For each Priority 4 candidate (`mint`, `uiAmount`, `recoverableRentUsd`), backend queries CoinGecko `/onchain/simple/networks/solana/token_price/{mints}`, `/tokens/{mint}/info`, and `/tokens/{mint}?include=top_pools`:
- **`SAFE_TO_BURN`:** CoinGecko recognizes the mint AND `userBalanceUsd < 0.10` AND `userBalanceUsd < recoverableRentUsd * 0.5` AND (`topPoolReserveUsd < 5000` OR `gt_score < 35`).
- **`UNINDEXED_MANUAL_ONLY`:** CoinGecko has no record (404/null). Never auto-check; display amber warning *"Unindexed token — verify manually before burning"*.
- **`PROTECTED_DO_NOT_BURN`:** `userBalanceUsd >= 0.10` OR `topPoolReserveUsd >= 5000` OR mint is USDC/SKR/SOL/known RWA/LP token. Omit completely from burn options.

#### Step 5: Transaction Size Cap & 2-Step MWA Execution (`txBuilder.ts`)
- **Hard Size Cap:** Maximum **10 accounts per reclaim transaction** (keeps serialized transaction safely under Solana's 1,232-byte limit even when pairing `Burn` + `CloseAccount`). If more than 10 accounts are needed, chunk into sequential reclaim batches.
- **Note on RPC Environment:** `WithdrawExcessLamports` (disc. `38`) and `UnwrapLamports` (disc. `45`) are live on Solana mainnet-beta and devnet; do NOT test them against an outdated local validator.
- **Transparent Pre-Sign Breakdown Card:** Always show exact counts and recovered SOL/USD before opening the MWA wallet prompt:
  > `Closing 6 empty accounts (+0.0122 SOL) · Withdrawing 2026 surplus rent from 4 active accounts (+0.0022 SOL) · Burning 2 dead tokens (+0.0040 SOL) = +0.0184 SOL ($1.12)`
- **Execution Flow:**
  1. **Tx 1 (Reclaim Batch):** Sign and submit via Seeker Connect / MWA (`signAndSendTransactions`) and await `confirmed` status so reclaimed SOL is immediately available.
  2. **Tx 2 (Atomic Merchant Settlement):**
     - If `inputMint === settlementMint`: build a direct SPL `transferChecked` instruction to the merchant's ATA via `@solana-program/token`.
     - Otherwise: call `POST /api/quote/lock` → backend queries **Jupiter Swap API v2**:
       ~~~text
       GET https://api.jup.ag/swap/v2/order
         ?inputMint=<payer_token_or_wSOL>
         &outputMint=<merchant_usdc_or_skr_mint>
         &amount=<atomic_units>
         &taker=<payer_pubkey>
         &receiver=<merchant_pubkey>
       ~~~
       Mobile signs the returned base64 transaction via MWA and calls `POST /api/quote/execute` → backend posts `{ signedTransaction, requestId }` to `POST https://api.jup.ag/swap/v2/execute`.
  3. On finality: trigger `Haptics.notificationAsync(NotificationFeedbackType.Success)` + local push notification receipt (`expo-notifications`) displaying the fiat amount paid, token spent, rent reclaimed, and Solscan link.

---

## 7. Seeker Ecosystem Bonus Features

1. **Seeker Connect + MWA Fallback:**
   - Primary wallet button uses `@solana-mobile/seeker-connect-react-native` ("Connect with Seeker") for 1-tap connect on Seeker phones, automatically falling back to standard MWA wallet chooser on other Android devices and Android emulators running **Fake Wallet**.
2. **Server-Side SIWS + Seeker Genesis Token (SGT) Verification:**
   - `POST /api/siws/nonce`: generates a single-use cryptographic nonce (5-minute TTL) and SIWS payload pinned server-side to `chainId: 'solana:mainnet'`.
   - Mobile signs via MWA `signIn({ ...issued, address })` and submits `{ address, nonce, signature, signedMessage }` to `POST /api/siws/verify`.
   - Backend verifies the Ed25519 signature, consumes the nonce, and calls `hasSeekerGenesisToken(mainnetRpc, address)` from `@solana-mobile/skr-genesis-token`.
   - Verified holders receive a **"Verified Seeker Merchant · 0% Fee"** badge on their Profile and POS QR screens.
   - Support an optional `DEV_SGT_ALLOWLIST` env var on `apps/api` (empty by default in production) so judges testing with Fake Wallet can preview the SGT badge locally.
3. **`.skr` Domain Resolution:**
   - `GET /api/identity/resolve/:handle` calls `resolveSkrDomain(mainnetRpc, handle, { commitment: 'finalized' })`.
   - Always point the `.skr` resolver to a **mainnet-beta** RPC URL even when the app is toggled to Devnet for test transactions.
4. **Judge-Friendly Demo Mode (`Profile` Tab):**
   - Include a clean **Network Toggle (`Mainnet` / `Devnet`)** and **"Interactive Shortfall & Profits Demo"** toggle.
   - When Demo Mode is active on an unfunded emulator wallet, the app still fetches **real live CoinGecko prices and WebSocket ticks**, displays realistic Pay-From-Profits and 4-Source Shortfall Cover breakdowns (showing live `SIMD-0437` surplus rent math), and lets judges preview the full checkout flow alongside real MWA signing on Devnet/Mainnet.

---

## 8. Design System (Anti-AI-Slop Mobile Fintech UX)

- **Visual Direction:** Light-mode modern fintech (Apple Pay / Wise / Cash App). **Strictly ban** dark-mode neon purple gradients, glowing borders, tiny crypto tables, and raw contract addresses on primary screens.
- **Color Tokens:**
  - Canvas: `#F8FAFC`
  - Surface / Cards: `#FFFFFF` (1px border `#E2E8F0`, generous 16–20px radius)
  - Primary Text: `#0F172A` | Secondary Text: `#475569`
  - Profit Green: `#10B981` (soft pill `#ECFDF5`)
  - Shortfall Cover Teal: `#0D9488` (soft pill `#F0FDFA`)
  - Warning Amber: `#F59E0B` (soft pill `#FFFBEB`)
  - Destructive Burn Red: `#DC2626` (soft pill `#FEF2F2`)
- **Navigation:** Exactly **4 bottom tabs** — `Pay` | `Receive` | `Receipts` | `Profile`.
- **Attribution:** Render a crisp footer attribution badge on `Pay`, `Receive`, and `Receipts`: *"Market & safety data powered by CoinGecko"*.

---

## 9. Environment Templates (`.env.example`)

### `apps/api/.env.example`
~~~env
PORT=8787
COINGECKO_PRO_API_KEY=your_coingecko_analyst_api_key_here
SOLANA_MAINNET_RPC_URL=https://api.mainnet-beta.solana.com
SOLANA_DEVNET_RPC_URL=https://api.devnet.solana.com
JUPITER_API_KEY=optional_jupiter_api_key
DEV_SGT_ALLOWLIST=
~~~

### `apps/mobile/.env.example`
~~~env
EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:8787
EXPO_PUBLIC_SOLANA_MAINNET_RPC_URL=https://api.mainnet-beta.solana.com
EXPO_PUBLIC_SOLANA_DEVNET_RPC_URL=https://api.devnet.solana.com
~~~
*(Notice: ZERO CoinGecko variables exist in `apps/mobile`.)*

---

## 10. Phased Execution Plan & Final Verification Gate

### Phase 0: Skills, Scaffold & APK Smoke Test (MANDATORY STOP GATE)
1. Install `solana-mobile-skills` and `coingecko/skills`.
2. Initialize monorepo (`apps/api` + `apps/mobile` via `npx solana-mobile@latest create --template gh:solana-mobile/templates/mobile/expo-kit-wallet`).
3. Verify `apps/mobile` compiles an Android `.apk` cleanly and connects to Fake Wallet via MWA.
4. **Report status and APK path before moving to Phase 1.**

### Phase 1: Backend Proxy (`apps/api`)
1. Implement `coingeckoRest.ts` (all 6 REST endpoints + TTL cache) and `coingeckoWs.ts` (1 shared `OnchainSimpleTokenPrice` socket + 10s ping/pong + 15m idle sleep + SSE `/api/stream/prices`).
2. Implement `burnOracle.ts`, `jupiterV2.ts`, `skrDomain.ts`, and `sgtAuth.ts`.
3. Write and pass Vitest unit tests (`burnOracle.test.ts`, `quoteMath.test.ts`, `sgtAuth.test.ts`).

### Phase 2: Shortfall Cover Engine (`apps/mobile/src/features/shortfall`)
1. Implement `scanner.ts` (SPL + Token-2022 + dynamic `getMinimumBalanceForRentExemption`), `planner.ts` (4-tier priority + hard safety exclusions), and `txBuilder.ts` (`<= 10` accounts/tx).
2. Write and pass Vitest unit tests (`shortfallPlanner.test.ts`, `shortfallExclusions.test.ts`) proving:
   - Priority order stops as soon as `shortfallUsd * 1.03` is covered.
   - Frozen accounts are excluded from Close/Burn but allowed for `WithdrawExcessLamports`.
   - NFTs (`decimals === 0`), wSOL, and Token-2022 withheld-fee accounts are never burned.
   - Unindexed tokens are never auto-checked.
   - Batches never exceed 10 accounts per transaction.

### Phase 3: Native Hardware & 4-Tab Mobile UI (`apps/mobile`)
1. Implement `Pay` (Camera QR + NFC NDEF + Paste URI + Pay-From-Profits picker + Shortfall Cover sheet + 2-step MWA settlement + haptics + push receipt).
2. Implement `Receive` (Fiat POS keypad + live 30s WebSocket FX lock + QR + NFC emit + `.skr` & SGT badge).
3. Implement `Receipts` (Local history + rent-recovered totals + Solscan links).
4. Implement `Profile` (Seeker Connect / MWA, SIWS SGT verification, `.skr` lookup, `USDC`/`SKR` preference, Mainnet/Devnet & Demo Mode toggles).

### Phase 4: Release APK Build, Security Audit & Packaging
Run every check below and report PASS/FAIL before declaring completion:
- [ ] `npm run test` passes 100% in `apps/api` and `apps/mobile`.
- [ ] Release APK builds cleanly (`apps/mobile/android/app/build/outputs/apk/release/app-release.apk`).
- [ ] Secret audit passes with **0 matches**:
  ~~~bash
  strings apps/mobile/android/app/build/outputs/apk/release/app-release.apk | grep -iE "CG-|COINGECKO_PRO|x-cg-pro"
  ~~~
- [ ] Git history contains zero `.env` files or API keys.
- [ ] `README.md` includes:
  - Direct APK download link placeholder (GitHub Releases)
  - Exact local run steps for `apps/api` and `apps/mobile` (including Android emulator `10.0.2.2` note)
  - **"How CoinGecko API is used"** section listing all endpoints + WebSocket + Burn Safety Oracle
  - **"How Solana Mobile is used"** section covering MWA, Seeker Connect, `.skr`, SGT, `SKR`, `SIMD-0437` `WithdrawExcessLamports`, `UnwrapLamports`, and Jupiter v2
  - Slots for 3–4 app screenshots/GIFs and the sub-3-minute demo video link

**Begin Phase 0 now.**