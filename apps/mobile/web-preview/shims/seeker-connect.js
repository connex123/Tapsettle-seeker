// Web-preview stand-in for @solana-mobile/seeker-connect-react-native (Android-only native module).
// Used only by `expo start --web` / `expo export -p web` via metro.config.js; never in the APK.
import { Pressable, Text } from 'react-native'

const noWallet = () => Promise.reject(Object.assign(new Error('No wallet in web preview'), { code: 'no-wallet-found' }))

export const SeekerConnect = {
  configure: () => Promise.resolve(),
  restore: () => Promise.resolve(null),
  connect: noWallet,
  disconnect: () => Promise.resolve(),
  transact: noWallet,
  signTransactions: noWallet,
  signIn: noWallet,
  signMessages: noWallet,
  walletAvailability: () => Promise.resolve('none'),
}

export function SeekerConnectButton({ onPress, enabled = true, style }) {
  return (
    <Pressable
      onPress={enabled ? onPress : undefined}
      style={[{ backgroundColor: '#0B1222', borderRadius: 16, alignItems: 'center', justifyContent: 'center' }, style]}
    >
      <Text style={{ color: '#fff', fontWeight: '600', fontSize: 16 }}>Connect with Seeker</Text>
    </Pressable>
  )
}
