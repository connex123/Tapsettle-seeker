import type { ChainReader, Cluster, ParsedTx } from './chain.js'

/** One wallet transaction, reduced to what changed for that wallet. */
export type ActivityItem = {
  signature: string
  at: number | null
  failed: boolean
  /** in: the wallet received value; out: it sent value; other: neither (fees only, swaps both ways…). */
  direction: 'in' | 'out' | 'swap' | 'other'
  /** Net SOL change in lamports, fee included (negative when SOL left the wallet). */
  solLamports: string
  /** SOL sent or received apart from the network fee this wallet paid. */
  solMovedLamports: string
  feeLamports: string | null
  /** Net token changes for this wallet, smallest units, signed. */
  tokens: { mint: string; amount: string; decimals: number | null }[]
  /** The other side of the largest transfer, when there is a single obvious one. */
  counterparty: string | null
  /** A TapSettle payment (its memo names a request). */
  tapsettle: boolean
}

export function summarizeTx(tx: ParsedTx, owner: string): ActivityItem {
  const idx = tx.accountKeys.indexOf(owner)
  const lam = tx.lamports
  const solDelta = lam && idx >= 0 && idx < lam.pre.length ? lam.post[idx]! - lam.pre[idx]! : 0n
  const fee = tx.feeLamports ?? null
  // A fee alone is not a transfer: judge direction on SOL moved apart from the fee this wallet paid.
  const feePaid = fee !== null && tx.signers[0] === owner ? fee : 0n
  const solMoved = solDelta + feePaid

  const mints = new Set([...tx.pre, ...tx.post].filter((b) => b.owner === owner).map((b) => b.mint))
  const tokens: { mint: string; amount: bigint }[] = []
  for (const mint of mints) {
    const sum = (l: ParsedTx['pre']) => l.filter((b) => b.owner === owner && b.mint === mint).reduce((a, b) => a + b.amount, 0n)
    const d = sum(tx.post) - sum(tx.pre)
    if (d !== 0n) tokens.push({ mint, amount: d })
  }

  const ins = tokens.filter((t) => t.amount > 0n).length + (solMoved > 0n ? 1 : 0)
  const outs = tokens.filter((t) => t.amount < 0n).length + (solMoved < 0n ? 1 : 0)
  const direction = ins && outs ? 'swap' : ins ? 'in' : outs ? 'out' : 'other'

  return {
    signature: tx.signature,
    at: tx.blockTimeMs,
    failed: tx.failed,
    direction,
    solLamports: solDelta.toString(),
    solMovedLamports: solMoved.toString(),
    feeLamports: fee === null ? null : fee.toString(),
    tokens: tokens.map((t) => ({
      mint: t.mint,
      amount: t.amount.toString(),
      decimals: [...tx.post, ...tx.pre].find((b) => b.mint === t.mint && b.decimals !== undefined)?.decimals ?? null,
    })),
    counterparty: counterpartyOf(tx, owner, tokens, solMoved),
    tapsettle: (tx.memos ?? []).some((m) => m.startsWith('tapsettle')),
  }
}

/** Whoever's balance moved the opposite way by the largest amount: the payee or the payer. */
function counterpartyOf(tx: ParsedTx, owner: string, tokens: { mint: string; amount: bigint }[], solMoved: bigint): string | null {
  const main = [...tokens].sort((a, b) => (abs(b.amount) > abs(a.amount) ? 1 : -1))[0]
  if (main) {
    const others = new Map<string, bigint>()
    for (const b of tx.post) if (b.owner !== owner && b.mint === main.mint) others.set(b.owner, (others.get(b.owner) ?? 0n) + b.amount)
    for (const b of tx.pre) if (b.owner !== owner && b.mint === main.mint) others.set(b.owner, (others.get(b.owner) ?? 0n) - b.amount)
    const best = [...others].filter(([, d]) => (main.amount > 0n ? d < 0n : d > 0n)).sort((a, b) => (abs(b[1]) > abs(a[1]) ? 1 : -1))[0]
    return best?.[0] ?? null
  }
  if (solMoved !== 0n && tx.lamports) {
    let best: [string, bigint] | null = null
    tx.accountKeys.forEach((k, i) => {
      if (k === owner || i >= tx.lamports!.pre.length) return
      const d = tx.lamports!.post[i]! - tx.lamports!.pre[i]!
      if ((solMoved > 0n ? d < 0n : d > 0n) && (!best || abs(d) > abs(best[1]))) best = [k, d]
    })
    return best ? (best as [string, bigint])[0] : null
  }
  return null
}

const abs = (n: bigint) => (n < 0n ? -n : n)

/** The wallet's latest transactions, newest first. Reads a few at a time to stay polite to the RPC. */
export async function walletActivity(chain: ChainReader, owner: string, cluster: Cluster, limit = 15): Promise<ActivityItem[]> {
  const sigs = await chain.signaturesForAddress(owner, cluster, limit)
  const out: (ActivityItem | null)[] = new Array(sigs.length).fill(null)
  let next = 0
  const worker = async () => {
    while (next < sigs.length) {
      const i = next++
      const tx = await chain.getTransaction(sigs[i]!.signature, cluster).catch(() => null)
      if (tx) out[i] = summarizeTx(tx, owner)
    }
  }
  await Promise.all([worker(), worker(), worker()])
  return out.filter((x): x is ActivityItem => x !== null)
}
