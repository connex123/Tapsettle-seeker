import { createMMKV } from 'react-native-mmkv'

export const storage = createMMKV({ id: 'tapsettle' })

export function readJson<T>(key: string, fallback: T): T {
  const raw = storage.getString(key)
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export const writeJson = (key: string, value: unknown) => storage.set(key, JSON.stringify(value))
