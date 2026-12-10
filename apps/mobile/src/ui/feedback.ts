// One place for the app's sensory feedback: sound effects + haptics, both user-switchable.
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio'
import * as Haptics from 'expo-haptics'

import { $settings } from '@/state/settings'

const SOURCES = {
  tap: require('../../assets/sounds/tap.wav'),
  select: require('../../assets/sounds/select.wav'),
  scan: require('../../assets/sounds/scan.wav'),
  success: require('../../assets/sounds/success.wav'),
  received: require('../../assets/sounds/received.wav'),
  error: require('../../assets/sounds/error.wav'),
  swoosh: require('../../assets/sounds/swoosh.wav'),
} as const
export type Sound = keyof typeof SOURCES

const VOLUME: Record<Sound, number> = {
  tap: 0.35,
  select: 0.5,
  scan: 0.7,
  success: 0.85,
  received: 0.9,
  error: 0.6,
  swoosh: 0.45,
}

const players = new Map<Sound, AudioPlayer>()
let ready = false

/** Preload every effect once at startup so the first play has no latency. Never interrupts music. */
export async function initFeedback() {
  if (ready) return
  ready = true
  try {
    await setAudioModeAsync({
      playsInSilentMode: false,
      interruptionMode: 'mixWithOthers',
      shouldPlayInBackground: false,
    })
  } catch {
    // audio focus is best effort
  }
  for (const key of Object.keys(SOURCES) as Sound[]) {
    try {
      const p = createAudioPlayer(SOURCES[key])
      p.volume = VOLUME[key]
      players.set(key, p)
    } catch {
      // a missing effect must never break the app
    }
  }
}

export function play(sound: Sound) {
  if (!$settings.get().sounds) return
  const p = players.get(sound)
  if (!p) return
  try {
    void p.seekTo(0)
    p.play()
  } catch {
    // ignore
  }
}

type HapticKind = 'selection' | 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error'

export function haptic(kind: HapticKind) {
  if (!$settings.get().haptics) return
  switch (kind) {
    case 'selection':
      return void Haptics.selectionAsync()
    case 'light':
      return void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    case 'medium':
      return void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
    case 'heavy':
      return void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)
    case 'success':
      return void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    case 'warning':
      return void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
    case 'error':
      return void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
  }
}

/** Named moments, so every screen feels the same. */
export const feel = {
  tap: () => {
    haptic('selection')
    play('tap')
  },
  select: () => {
    haptic('light')
    play('select')
  },
  scan: () => {
    haptic('medium')
    play('scan')
  },
  paid: () => {
    haptic('success')
    play('success')
  },
  received: () => {
    haptic('success')
    play('received')
  },
  error: () => {
    haptic('error')
    play('error')
  },
  sheet: () => play('swoosh'),
}
