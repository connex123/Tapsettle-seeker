import NfcManager, { Ndef, NfcTech } from 'react-native-nfc-manager'

let started: Promise<boolean> | null = null

export function nfcSupported(): Promise<boolean> {
  started ??= NfcManager.isSupported()
    .then(async (ok) => {
      if (ok) await NfcManager.start()
      return ok
    })
    .catch(() => false)
  return started
}

/** Reads a Solana Pay link from an NFC tag/sticker (NDEF URI or text record). */
export async function readPaymentTag(): Promise<string | null> {
  try {
    await NfcManager.requestTechnology(NfcTech.Ndef, { alertMessage: 'Hold your phone to the merchant’s phone or tag' })
    const tag = await NfcManager.getTag()
    for (const record of tag?.ndefMessage ?? []) {
      const bytes = Uint8Array.from(record.payload as number[])
      let text: string | null = null
      try {
        text = Ndef.uri.decodePayload(bytes)
      } catch {
        try {
          text = Ndef.text.decodePayload(bytes)
        } catch {
          text = null
        }
      }
      if (text?.toLowerCase().startsWith('solana:')) return text
    }
    return null
  } finally {
    await NfcManager.cancelTechnologyRequest().catch(() => undefined)
  }
}

export const cancelNfc = () => NfcManager.cancelTechnologyRequest().catch(() => undefined)

/** Whether this phone can read a tag right now: no NFC chip, NFC switched off, or ready. */
export async function nfcState(): Promise<'unsupported' | 'off' | 'ready'> {
  if (!(await nfcSupported())) return 'unsupported'
  const on = await NfcManager.isEnabled().catch(() => false)
  return on ? 'ready' : 'off'
}

/** Opens Android's NFC settings so the user can switch it on. */
export const openNfcSettings = () => NfcManager.goToNfcSetting().catch(() => false)
