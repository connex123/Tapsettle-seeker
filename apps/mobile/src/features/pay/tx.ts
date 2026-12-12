import {
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  getBase58Decoder,
  getBase64Decoder,
  getBase64Encoder,
  getCompiledTransactionMessageDecoder,
  getTransactionDecoder,
  getTransactionEncoder,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Blockhash,
  type Instruction,
} from '@solana/kit'

export type Lifetime = { blockhash: Blockhash; lastValidBlockHeight: bigint }

/** Unsigned wire bytes for one transaction (what the wallet signs). */
export function compileToWire(instructions: Instruction[], feePayer: Address, lifetime: Lifetime): Uint8Array {
  const tx = compileTransaction(
    pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayer(feePayer, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(lifetime, m),
      (m) => appendTransactionMessageInstructions(instructions, m),
    ),
  )
  const bytes = getTransactionEncoder().encode(tx)
  if (bytes.length > 1232) throw new Error('This payment is too large for one transaction. Try fewer clean-ups.')
  return new Uint8Array(bytes)
}

/** The fee payer's signature (first signature) of a signed wire transaction, base58. */
export function firstSignature(wire: Uint8Array): string {
  const tx = getTransactionDecoder().decode(wire)
  const sig = Object.values(tx.signatures)[0]
  if (!sig) throw new Error('Transaction has no signature')
  return getBase58Decoder().decode(sig)
}

export const fromBase64 = (b64: string) => new Uint8Array(getBase64Encoder().encode(b64))
export const toBase64 = (bytes: Uint8Array) => getBase64Decoder().decode(bytes)

/**
 * Checks a Jupiter /order transaction before asking the wallet to sign it: it must require the
 * payer's signature, and the payer must be the only signer besides Jupiter's fee payer/maker
 * (gasless RFQ). Returns the bytes to sign.
 */
export function inspectJupiterTransaction(
  base64: string,
  taker: string,
): { bytes: Uint8Array; signers: string[]; feePayer: string } {
  const bytes = fromBase64(base64)
  const tx = getTransactionDecoder().decode(bytes)
  const signers = Object.keys(tx.signatures)
  if (!signers.includes(taker))
    throw new Error('This swap isn’t for your wallet, so TapSettle stopped it. Nothing was sent.')
  if (signers.length > 2)
    throw new Error('This swap asks for unexpected signers, so TapSettle stopped it. Nothing was sent.')
  const message = getCompiledTransactionMessageDecoder().decode(tx.messageBytes)
  return { bytes, signers, feePayer: message.staticAccounts[0]! }
}
