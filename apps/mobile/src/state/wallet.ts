import { SeekerConnect, type SeekerRequest } from '@solana-mobile/seeker-connect-react-native'
import { useStore } from '@nanostores/react'
import { map } from 'nanostores'

import { submitSigned, type ChainPort } from '@/features/pay/submit'
import { api, ApiError } from '@/lib/api'
import { rpcFor } from '@/lib/rpc'
import { signatureFrom } from '@/lib/signed-message'

import { mwaConnect, mwaForget, mwaSaved, mwaSignIn, mwaTransact } from './mwa'
import { $settings, setDemo, updateSettings } from './settings'

/**
 * Two ways to the wallet, picked when connecting:
 * - Seeker Connect, for the Seeker's own certified wallet (Seeker-branded flow).
 * - Plain Mobile Wallet Adapter (./mwa), for every other wallet on any Android phone. Other wallets
 *   refuse Seeker Connect's token replay, which made every payment read as "declined".
 * identity.uri must be https; it is the TapSettle site, which also hosts the icon (A7).
 */
export const DAPP_IDENTITY = {
  name: 'TapSettle',
  uri: 'https://connex123.github.io/Tapsettle-seeker',
  icon: 'icon.png',
}

type WalletState = {
  address: string | null
  /** Which path reaches the wallet: the Seeker's own wallet, or any other Android wallet. */
  via: 'seeker' | 'mwa' | null
  /** Is this a Seeker with its own wallet ('certified')? Drives Seeker-branded UI; null until probed. */
  seekerWallet: 'certified' | 'other' | 'none' | null
  supportsSignAndSend: boolean
  busy: boolean
  ready: boolean
}

export const $wallet = map<WalletState>({
  address: null,
  via: null,
  seekerWallet: null,
  supportsSignAndSend: true,
  busy: false,
  ready: false,
})

let configuredFor: string | null = null
let configuring: Promise<void> | null = null

const chainNow = () => ($settings.get().cluster === 'devnet' ? 'solana:devnet' : 'solana:mainnet')

async function ensureConfigured() {
  const chain = chainNow()
  if (configuredFor === chain && configuring) return configuring
  configuredFor = chain
  configuring = SeekerConnect.configure({ identity: DAPP_IDENTITY, chain })
  return configuring
}

/**
 * One mode at a time, so the app never mixes sample and real data:
 * - Demo mode: the sample wallet on devnet, and no real wallet connected.
 * - A connected wallet: its real data, never Demo mode.
 */

/** Silent restore on launch: reads the cached authorization, never opens the wallet. */
export async function restoreWallet() {
  if ($wallet.get().seekerWallet === null) {
    void ensureConfigured()
      .then(seekerWalletHere)
      .then((v) => $wallet.setKey('seekerWallet', v))
      .catch(() => undefined)
  }
  const s = $settings.get()
  if (s.demo || !s.walletAutoRestore) {
    $wallet.set({ ...$wallet.get(), address: null, via: null, ready: true })
    return
  }
  // Any-Android wallet: the address is the same on every network, and each launch re-authorizes
  // for the current one, so it stays connected across a network switch.
  const mwa = mwaSaved()
  if (mwa) {
    $wallet.set({
      ...$wallet.get(),
      address: mwa.address,
      via: 'mwa',
      supportsSignAndSend: mwa.supportsSignAndSend,
      ready: true,
    })
    return
  }
  try {
    await ensureConfigured()
    const auth = await SeekerConnect.restore()
    $wallet.setKey('address', auth?.accounts[0]?.address ?? null)
    // Connected through Seeker Connect before, but not the Seeker's own wallet (an older version did
    // that): keep the address and move it to the any-wallet path, which authorizes on the next launch.
    const certified = auth ? (await seekerWalletHere()) === 'certified' : false
    $wallet.setKey('via', auth ? (certified ? 'seeker' : 'mwa') : null)
    if (auth) $wallet.setKey('supportsSignAndSend', auth.capabilities.supportsSignAndSendTransactions)
  } catch {
    // No wallet, or not configured: disconnected. Never keep an address from another network.
    $wallet.setKey('address', null)
    $wallet.setKey('via', null)
  } finally {
    $wallet.setKey('ready', true)
  }
}

export async function connectWallet(): Promise<string | null> {
  $wallet.setKey('busy', true)
  try {
    // Leaving Demo mode for a real wallet: Demo forced devnet, so go back to mainnet.
    if ($settings.get().demo) {
      updateSettings({ demo: false, cluster: 'mainnet' })
      configuring = null
    }
    await ensureConfigured()
    if ((await seekerWalletHere()) === 'certified') {
      mwaForget()
      const auth = await SeekerConnect.connect()
      const address = auth.accounts[0]?.address ?? null
      $wallet.set({
        ...$wallet.get(),
        address,
        via: address ? 'seeker' : null,
        supportsSignAndSend: auth.capabilities.supportsSignAndSendTransactions,
      })
      updateSettings({ walletAutoRestore: true })
      return address
    }
    const auth = await mwaConnect(DAPP_IDENTITY, chainNow())
    $wallet.set({ ...$wallet.get(), address: auth.address, via: 'mwa', supportsSignAndSend: auth.supportsSignAndSend })
    updateSettings({ walletAutoRestore: true })
    return auth.address
  } finally {
    $wallet.setKey('busy', false)
  }
}

/** Is the Seeker's own wallet the one a connect would reach? Never launches anything. */
async function seekerWalletHere(): Promise<'certified' | 'other' | 'none'> {
  try {
    return await SeekerConnect.walletAvailability()
  } catch {
    return 'other'
  }
}

export async function disconnectWallet() {
  // Forget the wallet locally first, and stop launch or a network switch from restoring it.
  // The SDK keeps one authorization per network, so without this a wallet could come back.
  $wallet.setKey('address', null)
  $wallet.setKey('via', null)
  mwaForget()
  updateSettings({ sessionToken: null, verifiedAddress: null, walletAutoRestore: false })
  try {
    await SeekerConnect.disconnect()
  } catch {
    // Already forgotten locally.
  }
}

/** Switch to Demo mode: disconnects any real wallet first, then runs the sample wallet on devnet. */
export async function enterDemo() {
  if ($wallet.get().address) await disconnectWallet()
  setDemo(true)
  configuring = null
}

/** Leave Demo mode without connecting a wallet: back to mainnet, where real wallets live. */
export async function leaveDemo() {
  setDemo(false)
  updateSettings({ cluster: 'mainnet' })
  configuring = null
  await restoreWallet()
}

/**
 * Switch network. The wallet authorizes one network at a time, so a wallet connected on the
 * old network may need connecting again: 'reconnect' tells the caller to say so.
 */
export async function switchCluster(cluster: 'mainnet' | 'devnet'): Promise<'ok' | 'reconnect'> {
  const had = $wallet.get().address
  const s = $settings.get()
  if (s.cluster === cluster) return 'ok'
  updateSettings({ cluster, demo: cluster === 'mainnet' ? false : s.demo })
  configuring = null
  await restoreWallet()
  return had && !$wallet.get().address ? 'reconnect' : 'ok'
}

function chainPort(): ChainPort {
  const rpc = rpcFor($settings.get().cluster)
  return {
    send: (wire) =>
      rpc
        .sendTransaction(wire as never, { encoding: 'base64', preflightCommitment: 'confirmed', maxRetries: 5n })
        .send()
        .then(String),
    status: async (sig) => {
      const { value } = await rpc.getSignatureStatuses([sig as never]).send()
      const st = value[0]
      if (!st) return null
      if (st.err) return 'failed'
      return st.confirmationStatus === 'confirmed' || st.confirmationStatus === 'finalized' ? 'confirmed' : null
    },
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  }
}

/**
 * Any-Android wallets only sign; TapSettle submits. Asked to sign *and send*, Phantom and others
 * can stall on "connect" and never show the transaction (they submit through their own RPC, which
 * may be on another network). Signing alone works everywhere, and the app sends to the network
 * the payment is on. The wallet launch closes before anything is sent, so the app is in front.
 */
async function signThenSubmit(requests: SeekerRequest[]): Promise<Uint8Array[][]> {
  const asSign: SeekerRequest[] = requests.map((r) =>
    r.method === 'signAndSendTransactions' ? { method: 'signTransactions', payloads: r.payloads } : r,
  )
  const results = await mwaTransact(DAPP_IDENTITY, chainNow(), asSign, $wallet.get().address)
  const out: Uint8Array[][] = []
  for (let k = 0; k < requests.length; k++) {
    const r = requests[k]!
    const signed = results[k] ?? []
    if (r.method !== 'signAndSendTransactions') {
      out.push(signed)
      continue
    }
    if (signed.length !== r.payloads.length) throw new Error('Your wallet didn’t sign every step. Nothing was sent.')
    out.push(
      await submitSigned(chainPort(), signed, {
        waitBetween: r.options?.waitForCommitmentToSendNextTransaction ?? true,
      }),
    )
  }
  return out
}

export const walletPort = {
  /** One wallet launch for every request, in order, whichever path the wallet uses. */
  async transact(requests: SeekerRequest[]) {
    if ($wallet.get().via === 'mwa') return signThenSubmit(requests)
    await ensureConfigured()
    return SeekerConnect.transact(requests)
  },
}

/**
 * Prove wallet ownership (SIWS) with a server-issued, single-use nonce; the backend verifies the
 * signature and checks the Seeker Genesis Token.
 *
 * - The Seeker's own wallet signs the server-built sign-in text with a plain signMessages request:
 *   re-authorizing it with a sign-in payload is refused when it already holds an authorization.
 * - Every other wallet signs in during the same launch that authorizes it (Mobile Wallet Adapter
 *   sign-in, with the adapter's signMessages fallback), for whichever account it shares. One wallet
 *   launch, no second hop, and no "wrong account" dead end.
 */
export async function verifySeeker() {
  try {
    return await verifyOnce()
  } catch (e) {
    throw friendlyVerifyError(e)
  }
}

async function verifyOnce() {
  const connected = $wallet.get().address
  // The Seeker's own wallet: sign the server-built text with a plain signMessages request.
  if (connected && $wallet.get().via === 'seeker') {
    await ensureConfigured()
    const issued = await api.siwsNonce({ address: connected, cluster: $settings.get().cluster })
    if (!issued.message) throw new Error('The server did not return a sign-in message.')
    const message = new TextEncoder().encode(issued.message)
    const [[signed] = []] = await walletPort.transact([
      { method: 'signMessages', addresses: [connected], payloads: [message] },
    ])
    return finishVerify(connected, issued.nonce, signatureFrom(message, signed), message)
  }
  if (!connected && $wallet.get().seekerWallet === 'certified') {
    // Not connected on a Seeker: connect with Seeker Connect first, then sign as above.
    if (!(await connectWallet()) || $wallet.get().via !== 'seeker') throw new Error('Connect your wallet first.')
    return verifyOnce()
  }
  // Any other wallet, connected or not: connect (if needed) and sign in during ONE wallet launch,
  // for whichever account the wallet shares. Nothing is fetched while the wallet is open.
  if ($settings.get().demo) {
    updateSettings({ demo: false, cluster: 'mainnet' })
    configuring = null
  }
  const { message: _unused, ...payload } = await api.siwsNonce({ cluster: $settings.get().cluster })
  const r = await mwaSignIn(DAPP_IDENTITY, chainNow(), payload)
  if (r.address !== connected) {
    $wallet.set({ ...$wallet.get(), address: r.address, via: 'mwa', supportsSignAndSend: true })
    updateSettings({ walletAutoRestore: true })
  } else if ($wallet.get().via !== 'mwa') {
    $wallet.setKey('via', 'mwa')
  }
  return finishVerify(r.address, payload.nonce, r.signature, r.signedMessage)
}

async function finishVerify(address: string, nonce: string, signature: Uint8Array, signedMessage: Uint8Array) {
  const verified = await api.siwsVerify({
    address,
    nonce,
    signature: Array.from(signature),
    signedMessage: Array.from(signedMessage),
  })
  updateSettings({ sessionToken: verified.token, verifiedAddress: address })
  return verified
}

/** Server answers in its own terms; say what happened and what to do. */
function friendlyVerifyError(e: unknown): unknown {
  if (!(e instanceof ApiError)) return e
  switch (e.code) {
    case 'bad_signature':
      return new Error('Your wallet’s signature didn’t match the sign-in request. Try Verify again.')
    case 'bad_nonce':
      return new Error('The sign-in request expired before it was signed. Try Verify again.')
    case 'rpc_unavailable':
      return new Error('Couldn’t reach the Solana network to finish verifying. Try again in a moment.')
    default:
      return new Error('TapSettle couldn’t check the signature right now. Try again.')
  }
}

/** Seeker Connect rejects with a code; `cancelled` is a normal outcome, never an error. */
export function walletErrorMessage(e: unknown): string | null {
  const code = (e as { code?: string }).code
  switch (code) {
    case 'cancelled':
      return null
    case 'authorization-declined':
      return 'You declined the connection in your wallet.'
    case 'request-declined':
      return 'Your wallet declined to sign.'
    case 'no-wallet-found':
      return 'No Solana wallet found on this phone. Install one, like Phantom or Solflare, then try again.'
    case 'association-failed':
      return 'Couldn’t reach your wallet. Try again.'
    case 'session-closed':
      return 'The wallet closed before finishing. It may still have gone through: check your wallet’s activity before trying again.'
    case 'closed-early':
      return 'Your wallet closed before anything was approved. Nothing was signed or sent. Try again.'
    case 'account-changed':
      return (e as Error).message
    case 'wallet-error': {
      const detail = e instanceof Error ? e.message.replace(/\s+/g, ' ').trim().slice(0, 140) : ''
      console.warn('Wallet error', e)
      return detail ? `Your wallet stopped the request: ${detail}` : 'Your wallet reported an error. Try again.'
    }
    case 'not-configured':
    case 'no-activity':
      return 'Couldn’t open your wallet. Try again.'
    default:
      return readableMessage(e)
  }
}

/**
 * Our own errors are written for people; library and RPC errors are not. Show a sentence that
 * reads like one, and keep anything technical out of the UI (it still goes to the log).
 */
export function readableMessage(e: unknown): string {
  const m = e instanceof Error ? e.message.trim() : ''
  if (m && m.length <= 160 && /^[A-Z][^{}<>\[\]`=_]*[.!?]$/.test(m) && !/0x[0-9a-f]/i.test(m)) return m
  console.warn('Unexpected error', e)
  return 'Something went wrong. Try again.'
}

export const useWallet = () => useStore($wallet)
