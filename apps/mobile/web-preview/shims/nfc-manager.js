// Web-preview stand-in for react-native-nfc-manager (no NFC in a browser).
const NfcManager = {
  isSupported: () => Promise.resolve(false),
  start: () => Promise.resolve(),
  requestTechnology: () => Promise.reject(new Error('NFC unavailable in web preview')),
  getTag: () => Promise.resolve(null),
  cancelTechnologyRequest: () => Promise.resolve(),
  isEnabled: () => Promise.resolve(false),
  goToNfcSetting: () => Promise.resolve(false),
}
export const NfcTech = { Ndef: 'Ndef' }
export const Ndef = { uri: { decodePayload: () => '' }, text: { decodePayload: () => '' } }
export default NfcManager
