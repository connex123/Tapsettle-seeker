# Web preview (dev and test only)

TapSettle ships only as a native Android app. This folder exists so screens can be
screenshot-checked without an emulator or a phone. **Never ship or host the web build.**

## Run it

```bash
npm run preview:web      # exports the web build to web-preview/dist and serves it on :8089
npm run preview:shots    # in a second terminal: Playwright screenshots into web-preview/shots
```

`shoot.js` uses a 392×852 phone viewport. It taps **Try the demo**, then visits Pay, Receive,
Wallet, Receipts and Profile, scrolling each one. It also runs the two showcase flows (sample
payment and fake QR) and types into the Receive keypad. It prints any console errors at the end.
It needs Playwright with Chromium installed.

## How the web build differs

Android-only native modules are swapped out on web, and only on web:

| Module                                       | Web stand-in                                                      |
| -------------------------------------------- | ----------------------------------------------------------------- |
| `@solana-mobile/seeker-connect-react-native` | `shims/seeker-connect.js`: connect rejects with `no-wallet-found` |
| `react-native-nfc-manager`                   | `shims/nfc-manager.js`: NFC reports unsupported                   |
| `react-native-quick-crypto` (`polyfill.js`)  | `polyfill.web.js`: the browser's WebCrypto                        |

The aliases live in `metro.config.js` under `WEB_SHIMS` and apply only when
`platform === 'web'`; Android resolution is untouched. Camera, haptics and wallet signing
can't be checked here, so test them on the device. Animated SVG strokes, such as the
onboarding chart, may not draw on web.
