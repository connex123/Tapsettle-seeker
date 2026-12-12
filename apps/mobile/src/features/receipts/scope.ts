import type { Receipt } from '@/state/receipts'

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
