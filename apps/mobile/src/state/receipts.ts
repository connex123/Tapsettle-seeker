import { useStore } from '@nanostores/react'
import { atom } from 'nanostores'

import type { FiatCode } from '@/lib/constants'

import { readJson, writeJson } from './storage'

export type Receipt = {
  id: string
  kind: 'paid' | 'received' | 'recovered'
  at: number
  cluster: 'mainnet' | 'devnet'
  demo: boolean
  /**
   * The wallet this receipt belongs to (payer for paid and recovered, merchant for received).
   * Receipts from before this field existed have none and are shown only in Demo mode, if demo.
   */
  owner?: string | null
  fiat: FiatCode | null
  fiatAmount: string | null
  /** Merchant (for paid) or payer (for received). */
  counterparty: string | null
  /** e.g. "0.2235 SOL" paid, or "10.97 USDC" received. */
  tokenLabel: string | null
  signature: string | null
  /** SOL recovered from wallet clean-up as part of this payment (or the whole recovery). */
  recoveredLamports: string
  /** A2: realized profit spent, in USD (spent value × unrealized-PnL share at pay time). */
  profitUsedUsd: number | null
  profitToken: string | null
}

const KEY = 'receipts.v1'
export const $receipts = atom<Receipt[]>(readJson<Receipt[]>(KEY, []))
$receipts.listen((v) => writeJson(KEY, v.slice(0, 500)))

export function addReceipt(r: Omit<Receipt, 'id'>) {
  const receipt: Receipt = { ...r, id: `${r.at}-${Math.random().toString(36).slice(2, 8)}` }
  $receipts.set([
    receipt,
    ...$receipts.get().filter((x) => !(x.signature && x.signature === r.signature && x.kind === r.kind)),
  ])
  return receipt
}

export const useReceipts = () => useStore($receipts)

/**
 * The receipts for what the app is showing: Demo mode shows only demo receipts; a connected
 * wallet shows only its own real receipts on the current network. Nothing else mixes in.
 */
export function receiptsFor(
  all: Receipt[],
  view: { sample: boolean; address: string | null; cluster: 'mainnet' | 'devnet' },
): Receipt[] {
  if (view.sample) return all.filter((r) => r.demo)
  if (!view.address) return []
  return all.filter((r) => !r.demo && r.owner === view.address && r.cluster === view.cluster)
}
