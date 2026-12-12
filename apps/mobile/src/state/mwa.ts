import {
  SolanaMobileWalletAdapterError,
  SolanaMobileWalletAdapterProtocolError,
  transact,
  type AuthorizationResult,
  type Chain,
  type MobileWallet,
} from '@solana-mobile/mobile-wallet-adapter-protocol'
import type { SeekerRequest } from '@solana-mobile/seeker-connect-react-native'
import { getBase58Decoder, getBase58Encoder, getBase64Decoder, getBase64Encoder } from '@solana/kit'

import { readJson, writeJson } from './storage'

/**
 * Plain Mobile Wallet Adapter, for any wallet on any Android phone (Phantom, Solflare, Backpack…).
 *
 * Seeker Connect replays its cached token for every request, and other wallets refuse that replay
 * outright: the wallet opens for a moment and the request comes back "declined" without the user
 * doing anything. So for wallets other than the Seeker's own, each launch authorizes in its own
 * session: with the token the wallet gave us when it can, and when the wallet won't take it, a fresh
 * authorization in the same launch (the user approves once, then signs). One wallet launch either way.
 */

export type MwaIdentity = { name: string; uri: string; icon: string }

export type MwaAuth = {
  address: string
  authToken: string
  chain: string
  supportsSignAndSend: boolean
}

const KEY = 'wallet.mwa.v1'
let saved: MwaAuth | null = readJson<MwaAuth | null>(KEY, null)

export function mwaSaved(): MwaAuth | null {
  return saved
}

function save(next: MwaAuth | null) {
  saved = next
  writeJson(KEY, next)
}

export function mwaForget() {
  save(null)
}

const b64 = { enc: getBase64Decoder(), dec: getBase64Encoder() }
const b58 = { enc: getBase58Decoder(), dec: getBase58Encoder() }
const toB64 = (bytes: Uint8Array) => b64.enc.decode(bytes)
const fromB64 = (s: string) => new Uint8Array(b64.dec.encode(s))
const addressFromB64 = (s: string) => b58.enc.decode(fromB64(s))
const addressToB64 = (a: string) => toB64(new Uint8Array(b58.dec.encode(a)))

/** The error the rest of the app already understands (same codes as Seeker Connect). */
export class WalletError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'WalletError'
  }
}

/** Map MWA failures onto the codes walletErrorMessage handles. */
export function mwaError(e: unknown): unknown {
  if (e instanceof WalletError) return e
  if (e instanceof SolanaMobileWalletAdapterError) {
    switch (e.code) {
      case 'ERROR_WALLET_NOT_FOUND':
        return new WalletError('no-wallet-found', e.message)
      case 'ERROR_ASSOCIATION_CANCELLED':
        return new WalletError('cancelled', e.message)
      case 'ERROR_SESSION_CLOSED':
        return new WalletError('session-closed', e.message)
      case 'ERROR_SESSION_TIMEOUT':
        return new WalletError('association-failed', e.message)
      default:
        return new WalletError('wallet-error', e.message)
    }
  }
  if (e instanceof SolanaMobileWalletAdapterProtocolError) {
    switch (e.code) {
      case -1:
        return new WalletError('authorization-declined', e.message)
      case -3:
      case -4:
        return new WalletError('request-declined', e.message)
      default:
        return new WalletError('wallet-error', e.message)
    }
  }
  // The native module rejects a cancelled launch with a plain error.
  const m = e instanceof Error ? e.message : ''
  if (/cancel/i.test(m)) return new WalletError('cancelled', m)
  if (/no (compatible )?wallet|activity not found|ActivityNotFound/i.test(m))
    return new WalletError('no-wallet-found', m)
  return e
}

function isAuthorizationFailure(e: unknown) {
  return e instanceof SolanaMobileWalletAdapterProtocolError && e.code === -1
}

async function remember(wallet: MobileWallet, auth: AuthorizationResult, chain: Chain): Promise<MwaAuth> {
  const first = auth.accounts[0]
  if (!first) throw new WalletError('authorization-declined', 'The wallet shared no account.')
  let supportsSignAndSend = true
  try {
    const caps = await wallet.getCapabilities()
    supportsSignAndSend = caps.supports_sign_and_send_transactions !== false
  } catch {
    // Older wallets: assume the mandatory MWA 2 method is there.
  }
  const next: MwaAuth = {
    address: addressFromB64(first.address),
    authToken: auth.auth_token,
    chain,
    supportsSignAndSend,
  }
  save(next)
  return next
}

/**
 * Authorize this launch. With a saved token the wallet usually answers silently; a wallet that
 * won't take it (expired, other network, reinstalled) gets a fresh request in the same launch.
 */
async function authorize(wallet: MobileWallet, identity: MwaIdentity, chain: Chain): Promise<MwaAuth> {
  const prior = saved
  if (prior) {
    try {
      const auth = await wallet.authorize({ identity, chain, auth_token: prior.authToken })
      return await remember(wallet, auth, chain)
    } catch (e) {
      if (!isAuthorizationFailure(e)) throw e
    }
  }
  const auth = await wallet.authorize({ identity, chain })
  return remember(wallet, auth, chain)
}

async function launch<T>(run: (wallet: MobileWallet) => Promise<T>): Promise<T> {
  try {
    return await transact(run)
  } catch (e) {
    throw mwaError(e)
  }
}

export function mwaConnect(identity: MwaIdentity, chain: Chain): Promise<MwaAuth> {
  return launch((wallet) => authorize(wallet, identity, chain))
}

/**
 * Run requests in one wallet launch, in order, one result list per request (Seeker Connect's shape,
 * so the payment code doesn't care which path signs). `expected` stops a wallet that switched
 * accounts from signing a transaction built for another payer.
 */
export function mwaTransact(
  identity: MwaIdentity,
  chain: Chain,
  requests: SeekerRequest[],
  expected: string | null,
): Promise<Uint8Array[][]> {
  return launch(async (wallet) => {
    const auth = await authorize(wallet, identity, chain)
    if (expected && auth.address !== expected) {
      throw new WalletError(
        'account-changed',
        'Your wallet is now on a different account. Nothing was signed. Check the account and try again.',
      )
    }
    const out: Uint8Array[][] = []
    for (const r of requests) {
      switch (r.method) {
        case 'signMessages': {
          const res = await wallet.signMessages({
            addresses: r.addresses.map(addressToB64),
            payloads: r.payloads.map(toB64),
          })
          out.push(res.signed_payloads.map(fromB64))
          break
        }
        case 'signTransactions': {
          const res = await wallet.signTransactions({ payloads: r.payloads.map(toB64) })
          out.push(res.signed_payloads.map(fromB64))
          break
        }
        case 'signAndSendTransactions': {
          const o = r.options
          const res = await wallet.signAndSendTransactions({
            payloads: r.payloads.map(toB64),
            options: o
              ? {
                  min_context_slot: o.minContextSlot,
                  commitment: o.commitment,
                  skip_preflight: o.skipPreflight,
                  max_retries: o.maxRetries,
                  wait_for_commitment_to_send_next_transaction: o.waitForCommitmentToSendNextTransaction,
                }
              : undefined,
          })
          out.push(res.signatures.map(fromB64))
          break
        }
      }
    }
    return out
  })
}
