import {
  SolanaMobileWalletAdapterError,
  SolanaMobileWalletAdapterProtocolError,
  transact,
  type AuthorizationResult,
  type Chain,
  type MobileWallet,
  type SignInPayload,
} from '@solana-mobile/mobile-wallet-adapter-protocol'
import type { SeekerRequest } from '@solana-mobile/seeker-connect-react-native'
import { getBase58Decoder, getBase58Encoder, getBase64Decoder, getBase64Encoder } from '@solana/kit'

import { fromAnyB64 } from '@/lib/signed-message'

import { readJson, writeJson } from './storage'

/**
 * Plain Mobile Wallet Adapter, for any wallet on any Android phone (Phantom, Solflare, Backpack…).
 *
 * Each wallet launch makes exactly ONE authorize request, a fresh one, then signs in the same
 * launch. Replaying a saved auth token does not work for TapSettle: Phantom refuses the replay
 * for apps without a Digital Asset Link (TapSettle has none), and the follow-up authorize in that
 * same launch shows "Connect" for a moment and is torn down, with nothing to approve. A single
 * fresh authorize is the path every wallet handles: the wallet shows Connect (or approves silently
 * for an app it already trusts), then the request, in one launch.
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
    // The wallet's screen went away before the request finished (user backed out, or the wallet
    // closed itself). Nothing was signed; say so rather than staying silent.
    if (/cancel/i.test(`${e.code} ${e.message}`) && e.code !== 'ERROR_ASSOCIATION_CANCELLED')
      return new WalletError('closed-early', e.message)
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
  // Anything else the native module or wallet says: keep the wallet's own words, so a failure is
  // never silent (treating every "cancel" as the user backing out hid real errors).
  if (e instanceof Error && e.name === 'NotSentError') return e
  const m = e instanceof Error ? e.message : String(e)
  if (/no (compatible )?wallet|activity not found|ActivityNotFound/i.test(m))
    return new WalletError('no-wallet-found', m)
  return new WalletError('wallet-error', m)
}

async function remember(auth: AuthorizationResult, chain: Chain): Promise<MwaAuth> {
  const first = auth.accounts[0]
  if (!first) throw new WalletError('authorization-declined', 'The wallet shared no account.')
  // Signing only: TapSettle submits transactions itself, so no wallet capability check is needed.
  const next: MwaAuth = {
    address: addressFromB64(first.address),
    authToken: auth.auth_token,
    chain,
    supportsSignAndSend: true,
  }
  save(next)
  return next
}

/** Authorize this launch: one fresh request, never a replayed token (see the note at the top). */
async function authorize(
  wallet: MobileWallet,
  identity: MwaIdentity,
  chain: Chain,
  signIn?: SignInPayload,
): Promise<{ auth: MwaAuth; signInResult: AuthorizationResult['sign_in_result'] }> {
  const res = await wallet.authorize({ identity, chain, ...(signIn ? { sign_in_payload: signIn } : {}) })
  return { auth: await remember(res, chain), signInResult: res.sign_in_result }
}

export type MwaSignIn = { address: string; signedMessage: Uint8Array; signature: Uint8Array }

/**
 * Sign-In-With-Solana in one wallet launch: authorize with the server's sign-in payload, and the
 * wallet signs it for whichever account it shares (wallets without native sign-in get the same
 * message through signMessages, done by the adapter in the same launch). Nothing touches the
 * network while the wallet is open.
 */
export function mwaSignIn(identity: MwaIdentity, chain: Chain, payload: SignInPayload): Promise<MwaSignIn> {
  return launch(async (wallet) => {
    const { auth, signInResult } = await authorize(wallet, identity, chain, payload)
    if (!signInResult) throw new WalletError('wallet-error', 'Your wallet didn’t return a sign-in signature.')
    const signed = fromAnyB64(signInResult.signed_message)
    const signature = fromAnyB64(signInResult.signature)
    // Some wallets return the message with the signature appended; keep just the message.
    const message =
      signed.length > 64 && signed.slice(-64).every((b, i) => b === signature[i]) ? signed.slice(0, -64) : signed
    if (signature.length !== 64) throw new WalletError('wallet-error', 'Your wallet returned an unreadable signature.')
    const address = signInResult.address ? addressFromB64(signInResult.address) : auth.address
    return { address, signedMessage: message, signature }
  })
}

/**
 * One wallet launch. The adapter re-wraps anything thrown inside the session as its own error, so
 * keep the original: our own WalletErrors (wrong account, unreadable signature) and the wallet's
 * mapped errors reach the screen with their real meaning.
 */
export async function launch<T>(
  run: (wallet: MobileWallet) => Promise<T>,
  start: typeof transact = transact,
): Promise<T> {
  let inner: unknown = null
  try {
    return await start(async (wallet) => {
      try {
        return await run(wallet)
      } catch (e) {
        inner = e
        throw e
      }
    })
  } catch (e) {
    throw mwaError(inner ?? e)
  }
}

export function mwaConnect(identity: MwaIdentity, chain: Chain): Promise<MwaAuth> {
  return launch(async (wallet) => (await authorize(wallet, identity, chain)).auth)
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
    const { auth } = await authorize(wallet, identity, chain)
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
