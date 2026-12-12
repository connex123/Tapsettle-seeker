import { SeekerConnectButton } from '@solana-mobile/seeker-connect-react-native'

import { useWallet } from '@/state/wallet'

import { Button } from './kit'

/**
 * On a Seeker, the native "Connect with Seeker" button for its built-in wallet. On any other
 * Android phone, a plain "Connect wallet" that opens Phantom, Solflare or whichever wallet is there.
 */
export function ConnectWalletButton({ onPress, disabled }: { onPress: () => void; disabled?: boolean }) {
  const wallet = useWallet()
  if (wallet.seekerWallet === 'certified') {
    return <SeekerConnectButton enabled={!disabled} onPress={onPress} style={{ height: 56 }} theme="light" />
  }
  return (
    <Button icon="wallet-outline" disabled={disabled} loading={wallet.busy} onPress={onPress}>
      Connect wallet
    </Button>
  )
}
