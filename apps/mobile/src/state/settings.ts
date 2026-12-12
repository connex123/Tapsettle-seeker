import { useStore } from '@nanostores/react'
import { map } from 'nanostores'

import type { FiatCode } from '@/lib/constants'

import { readJson, writeJson } from './storage'

export type Settings = {
  fiat: FiatCode
  settlementAsset: 'USDC' | 'SKR'
  cluster: 'mainnet' | 'devnet'
  demo: boolean
  onboarded: boolean
  /** A1: trapped-SOL prompt already shown for these wallets. */
  recoverPromptedFor: string[]
  sessionToken: string | null
  /** The wallet that last proved ownership (Verify): shown as verified until it disconnects. */
  verifiedAddress: string | null
  /** UI sound effects and haptic feedback. */
  sounds: boolean
  haptics: boolean
  /** False after the user disconnects: never silently bring a wallet back on launch. */
  walletAutoRestore: boolean
}

const DEFAULTS: Settings = {
  fiat: 'USD',
  settlementAsset: 'USDC',
  cluster: 'mainnet',
  demo: false,
  onboarded: false,
  recoverPromptedFor: [],
  sessionToken: null,
  verifiedAddress: null,
  sounds: true,
  haptics: true,
  walletAutoRestore: true,
}

const KEY = 'settings.v1'
export const $settings = map<Settings>({ ...DEFAULTS, ...readJson<Partial<Settings>>(KEY, {}) })
$settings.listen((v) => writeJson(KEY, v))

export function updateSettings(patch: Partial<Settings>) {
  $settings.set({ ...$settings.get(), ...patch })
}

/** Demo Mode always runs on devnet, so no real funds can move. */
export function setDemo(on: boolean) {
  updateSettings(on ? { demo: true, cluster: 'devnet' } : { demo: false })
}

export const useSettings = () => useStore($settings)
