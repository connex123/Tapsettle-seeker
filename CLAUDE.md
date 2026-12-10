# TapSettle

A native Android (Solana Seeker) payments app. `apps/mobile` is Expo / React Native;
`apps/api` is a Hono server deployed to Fly as `tapsettle-api`.

## Hard rules

- `COINGECKO_PRO_API_KEY` and all CoinGecko REST/WebSocket calls live only in `apps/api`.
  Nothing CoinGecko-keyed may appear in `apps/mobile`.
- Never commit `.env` files, keys or keystores.
- Never ship the app as a wrapped web app or PWA. The web build in
  `apps/mobile/web-preview` exists only for screenshot checks.
- Never hardcode Solana rent. Fetch it live with `getMinimumBalanceForRentExemption`.
- Never auto-select unindexed tokens, NFTs (`decimals === 0`), wrapped SOL, frozen
  accounts, or Token-2022 accounts with withheld fees for burning.
- Every screen showing prices, PnL or token safety renders
  "Market & safety data powered by CoinGecko".

## Design system ("Quiet", `apps/mobile/src/ui/theme.ts`)

- Neutral canvas, white cards with hairline borders, Inter throughout, and ink-black primary buttons.
- Colour carries meaning only: green for gains, red for danger, amber for demo. The icon blue is a rare accent for links and selection.
- No gradients, glows, shimmer, confetti or decorative blobs. Elevation only on floating things (tab bar, sheets).
- Use the kit primitives (`Glass`, `Button`, `IconBubble`, `T`) rather than one-off colours.

## Checks before committing

- `apps/api`: `npm test` and `npx tsc --noEmit`. There is no Prettier config here, so don't run Prettier in this app.
- `apps/mobile`: `npm test`, `npx tsc --noEmit`, `npm run lint:check`, `npx prettier --check .`

## UI feedback loop: screenshot every UI change

After changing a screen in `apps/mobile`, look at it before calling it done:

1. `npm run preview:web` (from `apps/mobile`; serves on :8089)
2. `npm run preview:shots`. Then open the PNGs in `web-preview/shots/` and read the console-error count.
3. Fix overlap, clipping, truncated text or blank sections, then repeat.

Device-only behaviour (camera, NFC, wallet signing, haptics) still needs the APK.
Reanimated layout animations (`entering=`/`exiting=`/`layout=`) froze views invisible on
Android. Use `Enter`/`Reveal` from `src/ui/motion.tsx` instead.
