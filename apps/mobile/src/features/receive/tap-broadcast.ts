import { useIsFocused } from 'expo-router'
import { useEffect, useState } from 'react'
import { AppState } from 'react-native'

import { hceEnabled, hceSupported, onPayerTap, startBroadcast, stopBroadcast } from '../../../modules/tapsettle-hce'

import { feel } from '@/ui/feedback'

export type TapState = 'unsupported' | 'off' | 'on'

/**
 * Phone-to-phone Tap to pay, merchant side: while a charge is open and on screen, this phone acts
 * as an NFC tag carrying the charge link. The payer taps their phone to the back of this one.
 * Stops when the charge closes, the screen goes away or the app goes to the background.
 */
export function useTapBroadcast(uri: string | null, active: boolean) {
  const focused = useIsFocused()
  const [nfcOn, setNfcOn] = useState(hceEnabled)
  const [foreground, setForeground] = useState(AppState.currentState === 'active')
  // Which charge link a payer's phone has read; a new charge starts untapped.
  const [tappedUri, setTappedUri] = useState<string | null>(null)
  const supported = hceSupported()

  // NFC may be switched on in Settings while we wait: check again whenever the app comes back.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      setForeground(s === 'active')
      if (s === 'active') setNfcOn(hceEnabled())
    })
    return () => sub.remove()
  }, [])

  const live = supported && nfcOn && active && focused && foreground && !!uri
  useEffect(() => {
    if (!live || !uri) return
    startBroadcast(uri)
    return () => stopBroadcast()
  }, [live, uri])

  useEffect(() => {
    if (!live) return
    return onPayerTap(() => {
      feel.select()
      setTappedUri(uri)
    })
  }, [live, uri])

  const state: TapState = !supported ? 'unsupported' : nfcOn ? 'on' : 'off'
  return { state, tapped: !!uri && tappedUri === uri }
}
