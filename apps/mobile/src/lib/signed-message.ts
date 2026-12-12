/**
 * Mobile Wallet Adapter returns each signed message as the message followed by its 64-byte
 * signature; some wallets return the bare signature. Anything else is not what was asked for.
 */
export function signatureFrom(message: Uint8Array, signed: Uint8Array | undefined): Uint8Array {
  if (!signed) throw new Error('Your wallet did not return a signature.')
  if (signed.length === 64) return signed
  if (signed.length === message.length + 64 && message.every((b, i) => signed[i] === b))
    return signed.slice(message.length)
  throw new Error('Your wallet signed a different message. Nothing was verified.')
}
