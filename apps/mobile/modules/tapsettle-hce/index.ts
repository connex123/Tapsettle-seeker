import { requireOptionalNativeModule, type EventSubscription } from 'expo'

/**
 * Phone-to-phone Tap to pay, merchant side (Android only).
 *
 * While a charge is open, the merchant's phone acts as an NFC Forum Type 4 tag carrying the
 * charge's Solana Pay link. The payer's phone reads it with its normal NFC tag reader.
 * Everywhere else (iOS, web, tests) the native module is missing and every call is a no-op.
 */
type NativeHce = {
  isSupported(): boolean
  isEnabled(): boolean
  start(uri: string): void
  stop(): void
  addListener(event: 'onTap', listener: () => void): EventSubscription
}

const Native = requireOptionalNativeModule<NativeHce>('TapSettleHce')

/** This phone can act as an NFC tag (NFC with host card emulation). */
export function hceSupported(): boolean {
  try {
    return Native?.isSupported() ?? false
  } catch {
    return false
  }
}

/** NFC is switched on. */
export function hceEnabled(): boolean {
  try {
    return Native?.isEnabled() ?? false
  } catch {
    return false
  }
}

/** Offer this Solana Pay link to the next phone that taps. */
export function startBroadcast(uri: string): void {
  Native?.start(uri)
}

/** Stop offering the link. */
export function stopBroadcast(): void {
  Native?.stop()
}

/** Called when a payer's phone reads the link. */
export function onPayerTap(listener: () => void): () => void {
  const sub = Native?.addListener('onTap', listener)
  return () => sub?.remove()
}
