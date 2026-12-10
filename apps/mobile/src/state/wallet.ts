import { SeekerConnect, type SeekerRequest } from '@solana-mobile/seeker-connect-react-native'
import { useStore } from '@nanostores/react'
import { map } from 'nanostores'

import { api } from '@/lib/api'

import { $settings, updateSettings } from './settings'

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

/** Silent restore on launch: reads the cached authorization, never opens the wallet. */
export async function restoreWallet() {
  try {
    await ensureConfigured()
    const auth = await SeekerConnect.restore()
    $wallet.setKey('address', auth?.accounts[0]?.address ?? null)
    if (auth) $wallet.setKey('supportsSignAndSend', auth.capabilities.supportsSignAndSendTransactions)
  } catch {
    // no wallet / not configured: stay disconnected
  } finally {
    $wallet.setKey('ready', true)
  }
}

export async function connectWallet(): Promise<string | null> {
  $wallet.setKey('busy', true)
  try {
    await ensureConfigured()
    const auth = await SeekerConnect.connect()
    const address = auth.accounts[0]?.address ?? null
    $wallet.set({ ...$wallet.get(), address, supportsSignAndSend: auth.capabilities.supportsSignAndSendTransactions })
    return address
  } finally {
    $wallet.setKey('busy', false)
  }
}

export async function disconnectWallet() {
  try {
    await SeekerConnect.disconnect()
  } finally {
    // Forget the wallet locally even if the SDK call fails, so the app never shows a stale address.
    $wallet.setKey('address', null)
    updateSettings({ sessionToken: null })
  }
}

/** Cluster changed: the cached authorization is chain-specific, so reconfigure and re-restore. */
export async function onClusterChanged() {
  configuring = null
  await restoreWallet()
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

/** SIWS with a server-issued, single-use nonce; the backend verifies and checks the SGT. */
export async function verifySeeker() {
  await ensureConfigured()
  const payload = await api.siwsNonce()
  const res = await SeekerConnect.signIn({ ...payload, address: $wallet.get().address ?? undefined })
  $wallet.setKey('address', res.address)
  const verified = await api.siwsVerify({
    address: res.address,
    nonce: payload.nonce,
    signature: Array.from(res.signature),
    signedMessage: Array.from(res.signedMessage),
  })
  updateSettings({ sessionToken: verified.token })
  return verified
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
      return 'The wallet closed before finishing. Check Receipts before retrying — it may have gone through.'
    default:
      return e instanceof Error ? e.message : 'Something went wrong.'
  }
}

export const useWallet = () => useStore($wallet)
