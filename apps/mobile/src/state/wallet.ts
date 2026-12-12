import { SeekerConnect, type SeekerRequest } from '@solana-mobile/seeker-connect-react-native'
import { useStore } from '@nanostores/react'
import { map } from 'nanostores'

import { api } from '@/lib/api'

import { $settings, setDemo, updateSettings } from './settings'

/**
 * Wallet via Seeker Connect (the Seeker's built-in wallet, or any Mobile Wallet Adapter wallet).
 * identity.uri must be https; it is the TapSettle site, which also hosts the icon (A7).
 */
export const DAPP_IDENTITY = {
  name: 'TapSettle',
  uri: 'https://connex123.github.io/Tapsettle-seeker',
  icon: 'icon.png',
}

type WalletState = {
  address: string | null
  supportsSignAndSend: boolean
  busy: boolean
  ready: boolean
}

export const $wallet = map<WalletState>({ address: null, supportsSignAndSend: true, busy: false, ready: false })

let configuredFor: string | null = null
let configuring: Promise<void> | null = null

async function ensureConfigured() {
  const chain = $settings.get().cluster === 'devnet' ? 'solana:devnet' : 'solana:mainnet'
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
  const s = $settings.get()
  if (s.demo || !s.walletAutoRestore) {
    $wallet.set({ ...$wallet.get(), address: null, ready: true })
    return
  }
  try {
    await ensureConfigured()
    const auth = await SeekerConnect.restore()
    $wallet.setKey('address', auth?.accounts[0]?.address ?? null)
    if (auth) $wallet.setKey('supportsSignAndSend', auth.capabilities.supportsSignAndSendTransactions)
  } catch {
    // No wallet, or not configured: disconnected. Never keep an address from another network.
    $wallet.setKey('address', null)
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
    const auth = await SeekerConnect.connect()
    const address = auth.accounts[0]?.address ?? null
    $wallet.set({ ...$wallet.get(), address, supportsSignAndSend: auth.capabilities.supportsSignAndSendTransactions })
    updateSettings({ walletAutoRestore: true })
    return address
  } finally {
    $wallet.setKey('busy', false)
  }
}

export async function disconnectWallet() {
  // Forget the wallet locally first, and stop launch or a network switch from restoring it.
  // The SDK keeps one authorization per network, so without this a wallet could come back.
  $wallet.setKey('address', null)
  updateSettings({ sessionToken: null, walletAutoRestore: false })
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

export const walletPort = {
  async transact(requests: SeekerRequest[]) {
    await ensureConfigured()
    return SeekerConnect.transact(requests)
  },
}

export async function signTransactions(payloads: Uint8Array[]) {
  await ensureConfigured()
  return SeekerConnect.signTransactions(payloads)
}

/**
 * Prove wallet ownership (SIWS) with a server-issued, single-use nonce; the backend verifies the
 * signature and checks the Seeker Genesis Token.
 *
 * A connected wallet signs the server-built sign-in text with a plain signMessages request. Asking
 * it to re-authorize with a sign-in payload instead is refused by the Seeker wallet when it already
 * holds an authorization (it reads as "declined" without the user doing anything), and the SDK then
 * forgets the connection. With no wallet connected yet, connect first, then sign.
 */
export async function verifySeeker() {
  const address = $wallet.get().address ?? (await connectWallet())
  if (!address) throw new Error('Connect a wallet first.')
  await ensureConfigured()
  const issued = await api.siwsNonce(address)
  if (!issued.message) throw new Error('The server did not return a sign-in message.')
  const message = new TextEncoder().encode(issued.message)
  const [signed] = await SeekerConnect.signMessages([address], [message])
  const signature = signatureFrom(message, signed)
  const verified = await api.siwsVerify({
    address,
    nonce: issued.nonce,
    signature: Array.from(signature),
    signedMessage: Array.from(message),
  })
  updateSettings({ sessionToken: verified.token })
  return verified
}

/**
 * Mobile Wallet Adapter returns each signed message as the message followed by its 64-byte
 * signature; some wallets return the bare signature. Anything else is not what was asked for.
 */
export function signatureFrom(message: Uint8Array, signed: Uint8Array | undefined): Uint8Array {
  if (!signed) throw new Error('Your wallet did not return a signature.')
  if (signed.length === 64) return signed
  if (signed.length === message.length + 64 && message.every((b, i) => signed[i] === b)) return signed.slice(message.length)
  throw new Error('Your wallet signed a different message. Nothing was verified.')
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
      return 'No Solana wallet found on this phone.'
    case 'association-failed':
      return 'Couldn’t reach your wallet. Try again.'
    case 'session-closed':
      return 'The wallet closed before finishing. It may still have gone through: check your wallet’s activity before trying again.'
    case 'wallet-error':
      return 'Your wallet reported an error. Try again.'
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
