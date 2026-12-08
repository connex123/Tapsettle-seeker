import { Redirect } from 'expo-router'

/** Deep link tapsettle://charge (App Shortcut / Quick Settings tile) → Receive keypad. */
export default function Charge() {
  return <Redirect href="/receive" />
}
