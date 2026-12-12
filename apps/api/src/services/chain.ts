import { address, createSolanaRpc, signature as toSignature } from '@solana/kit'

export type Cluster = 'mainnet' | 'devnet'

export type TokenBalance = { owner: string; mint: string; amount: bigint; decimals?: number }

/** The parts of a confirmed transaction the payment verifier needs. */
export type ParsedTx = {
  signature: string
  failed: boolean
  blockTimeMs: number | null
  accountKeys: string[]
  signers: string[]
  pre: TokenBalance[]
  post: TokenBalance[]
  /** Lamports per account (same order as accountKeys), for wallet activity. Optional for fakes. */
  lamports?: { pre: bigint[]; post: bigint[] }
  feeLamports?: bigint
  /** Memo texts, from the program logs. */
  memos?: string[]
}

export interface ChainReader {
  getTransaction(sig: string, cluster: Cluster): Promise<ParsedTx | null>
  /** Newest first. */
  signaturesForAddress(addr: string, cluster: Cluster, limit?: number): Promise<{ signature: string; failed: boolean; blockTimeMs: number | null }[]>
}

type RawBalance = { owner?: string; mint: string; uiTokenAmount: { amount: string; decimals?: number } }
type RawKey = string | { pubkey: string; signer?: boolean }

export function parseRawTx(sig: string, raw: unknown): ParsedTx | null {
  if (!raw) return null
  const r = raw as {
    blockTime?: number | bigint | null
    meta?: {
      err: unknown
      fee?: number | bigint
      preBalances?: (number | bigint)[]
      postBalances?: (number | bigint)[]
      logMessages?: string[] | null
      preTokenBalances?: RawBalance[]
      postTokenBalances?: RawBalance[]
      loadedAddresses?: { writable?: string[]; readonly?: string[] }
    } | null
    transaction: { message: { accountKeys: RawKey[] } }
  }
  const keys = r.transaction.message.accountKeys.map((k) => (typeof k === 'string' ? k : k.pubkey))
  const signers = r.transaction.message.accountKeys.filter((k) => typeof k !== 'string' && k.signer).map((k) => (k as { pubkey: string }).pubkey)
  const loaded = [...(r.meta?.loadedAddresses?.writable ?? []), ...(r.meta?.loadedAddresses?.readonly ?? [])]
  const bal = (list: RawBalance[] | undefined) =>
    (list ?? []).filter((b) => b.owner).map((b) => ({ owner: b.owner!, mint: b.mint, amount: BigInt(b.uiTokenAmount.amount), decimals: b.uiTokenAmount.decimals }))
  return {
    signature: sig,
    failed: !r.meta || r.meta.err !== null,
    blockTimeMs: r.blockTime === null || r.blockTime === undefined ? null : Number(r.blockTime) * 1000,
    accountKeys: [...keys, ...loaded],
    signers,
    pre: bal(r.meta?.preTokenBalances),
    post: bal(r.meta?.postTokenBalances),
    lamports: r.meta?.preBalances && r.meta.postBalances ? { pre: r.meta.preBalances.map(BigInt), post: r.meta.postBalances.map(BigInt) } : undefined,
    feeLamports: r.meta?.fee === undefined ? undefined : BigInt(r.meta.fee),
    memos: (r.meta?.logMessages ?? []).flatMap((l) => {
      const m = /^Program log: Memo \(len \d+\): "(.*)"$/.exec(l)
      return m ? [m[1]!] : []
    }),
  }
}

/** Net change of `owner`'s balance of `mint` across the transaction (accounts created in-tx count from 0). */
export function tokenDelta(tx: ParsedTx, owner: string, mint: string): bigint {
  const sum = (l: TokenBalance[]) => l.filter((b) => b.owner === owner && b.mint === mint).reduce((a, b) => a + b.amount, 0n)
  return sum(tx.post) - sum(tx.pre)
}

export function createChainReader(urls: Record<Cluster, string>): ChainReader {
  const rpcs = { mainnet: createSolanaRpc(urls.mainnet), devnet: createSolanaRpc(urls.devnet) }
  return {
    async getTransaction(sig, cluster) {
      const raw = await rpcs[cluster]
        .getTransaction(toSignature(sig), { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'confirmed' })
        .send()
      return parseRawTx(sig, raw)
    },
    async signaturesForAddress(addr, cluster, limit = 20) {
      const list = await rpcs[cluster].getSignaturesForAddress(address(addr), { limit, commitment: 'confirmed' }).send()
      return list.map((s) => ({ signature: s.signature, failed: s.err !== null, blockTimeMs: s.blockTime === null ? null : Number(s.blockTime) * 1000 }))
    },
  }
}
