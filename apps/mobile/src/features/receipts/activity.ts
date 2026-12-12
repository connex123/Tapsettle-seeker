import type { ActivityItem } from '@/lib/api'
import { formatSol, formatToken, shortAddress } from '@/lib/format'

export type ActivityView = {
  title: string
  /** Signed amounts, one per asset that moved, e.g. "−1 SKR", "+0.05 SOL". */
  amounts: string[]
  tone: 'in' | 'out' | 'neutral' | 'failed'
}

const abs = (n: bigint) => (n < 0n ? -n : n)

/** Plain words for one on-chain transaction of the wallet. */
export function describeActivity(a: ActivityItem): ActivityView {
  const amounts: string[] = []
  for (const t of a.tokens) {
    const raw = BigInt(t.amount)
    const ui = t.decimals === null ? Number(abs(raw)) : Number(abs(raw)) / 10 ** t.decimals
    amounts.push(`${raw < 0n ? '−' : '+'}${formatToken(ui, t.symbol ?? shortAddress(t.mint))}`)
  }
  const sol = BigInt(a.solMovedLamports)
  if (sol !== 0n) amounts.push(`${sol < 0n ? '−' : '+'}${formatSol(abs(sol))}`)

  if (a.failed) return { title: 'Failed transaction', amounts: [], tone: 'failed' }
  const who = a.counterparty ? shortAddress(a.counterparty) : null
  switch (a.direction) {
    case 'in':
      return {
        title: a.tapsettle ? `Paid by ${who ?? 'a customer'}` : `Received${who ? ` from ${who}` : ''}`,
        amounts,
        tone: 'in',
      }
    case 'out':
      return {
        title: a.tapsettle ? `Paid ${who ?? 'a merchant'}` : `Sent${who ? ` to ${who}` : ''}`,
        amounts,
        tone: 'out',
      }
    case 'swap':
      return { title: 'Swap', amounts, tone: 'neutral' }
    default:
      return { title: 'Wallet activity', amounts: amounts.length ? amounts : ['Network fee only'], tone: 'neutral' }
  }
}
