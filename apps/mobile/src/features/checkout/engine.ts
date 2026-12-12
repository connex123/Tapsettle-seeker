import { address, createNoopSigner, signature as toSignature, type Address } from '@solana/kit'
import { getAddMemoInstruction } from '@solana-program/memo'
import { TOKEN_PROGRAM_ADDRESS, findAssociatedTokenPda } from '@solana-program/token'

import { demoAccounts } from '@/demo/fixtures'
import { buildDirectTransfer } from '@/features/pay/direct'
import { compileToWire, type Lifetime } from '@/features/pay/tx'
import { batchReclaim } from '@/features/shortfall/build'
import { buildOptions, planReclaim, solShortfall } from '@/features/shortfall/plan'
import { fetchRentTable, scanTokenAccounts } from '@/features/shortfall/scan'
import type { BurnVerdict, ReclaimOption, ReclaimPlan, ScanResult } from '@/features/shortfall/types'
import { api, type IntentView } from '@/lib/api'
import { GAS_RESERVE_LAMPORTS } from '@/lib/constants'
import { rpcFor } from '@/lib/rpc'

export type Cluster = 'mainnet' | 'devnet'

/** Scan + live rent + CoinGecko burn verdicts → reclaim options. Demo uses fixture accounts with live rent. */
export async function loadReclaimOptions(p: {
  owner: string
  cluster: Cluster
  demo: boolean
  solUsd: number
}): Promise<ScanResult> {
  const rpc = rpcFor(p.cluster)
  if (p.demo) {
    const { accounts, verdicts } = demoAccounts()
    const rent = await fetchRentTable(rpc, accounts)
    return buildOptions({ owner: p.owner, accounts, rent, verdicts })
  }
  const accounts = await scanTokenAccounts(rpc, address(p.owner))
  const rent = await fetchRentTable(rpc, accounts)
  const held = accounts.filter((a) => a.amount > 0n && !a.isNative)
  let verdicts = new Map<string, BurnVerdict>()
  if (held.length && p.cluster === 'mainnet') {
    try {
      // One verdict per mint, judged on the wallet's TOTAL balance of it. Verdicts depend on the
      // amount, so asking per account and keying by mint would let a tiny account's "safe" verdict
      // stand for another account of the same mint that holds real value.
      const byMint = new Map<string, { uiAmount: number; lamports: bigint }>()
      for (const a of held) {
        const m = byMint.get(a.mint) ?? { uiAmount: 0, lamports: 0n }
        byMint.set(a.mint, { uiAmount: m.uiAmount + Number(a.uiAmount), lamports: m.lamports + a.lamports })
      }
      const res = await api.burnVerdicts(
        [...byMint].map(([mint, m]) => ({
          mint,
          uiAmount: m.uiAmount,
          recoverableRentUsd: (Number(m.lamports) / 1e9) * p.solUsd,
        })),
      )
      verdicts = new Map(res.map((v) => [v.mint, v]))
    } catch {
      // Oracle unavailable: nothing is burnable (unevaluated mints are never burned).
    }
  }
  return buildOptions({ owner: p.owner, accounts, rent, verdicts })
}

/** "Recover all safe": every non-destructive option that pays for its own fee (A1). */
export function planRecoverSafe(options: ReclaimOption[]): ReclaimPlan {
  const safe = options.filter((o) => o.autoSelectable && (o.kind === 'withdraw_excess' || o.kind === 'close_empty'))
  const total = safe.reduce((s, o) => s + o.gainLamports, 0n)
  return planReclaim({ options: safe, needLamports: total, bufferBps: 0n })
}

export async function latestLifetime(cluster: Cluster): Promise<Lifetime> {
  const { value } = await rpcFor(cluster).getLatestBlockhash({ commitment: 'confirmed' }).send()
  return value
}

export function reclaimWires(options: ReclaimOption[], owner: string, lifetime: Lifetime): Uint8Array[] {
  const signer = createNoopSigner(address(owner))
  return batchReclaim(options, signer).map((ixs) => compileToWire(ixs, signer.address, lifetime))
}

/** SOL a direct transfer costs the payer: fee, plus the merchant's token account if it doesn't exist yet. */
export async function directTransferCost(p: { merchant: string; mint: string; cluster: Cluster }): Promise<bigint> {
  const rpc = rpcFor(p.cluster)
  const [ata] = await findAssociatedTokenPda({
    owner: address(p.merchant),
    mint: address(p.mint),
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
  })
  const { value } = await rpc.getAccountInfo(ata, { encoding: 'base64' }).send()
  if (value) return 5_000n
  const rent = await rpc.getMinimumBalanceForRentExemption(165n).send()
  return 5_000n + rent
}

/** What a payment must deliver, from a TapSettle request (authoritative) or a third-party code. */
export type PaymentTarget = {
  intentId: string | null
  merchant: string
  mint: string
  amountAtomic: bigint
  decimals: number
  reference: string | null
  memo: string
}

export function targetFromIntent(i: IntentView): PaymentTarget {
  return {
    intentId: i.intentId,
    merchant: i.merchant.address,
    mint: i.settlementMint,
    amountAtomic: BigInt(i.tokenAmountAtomic),
    decimals: i.decimals,
    reference: i.reference,
    memo: `tapsettle:${i.intentId}`,
  }
}

export async function directTransferWire(p: {
  payer: string
  target: PaymentTarget
  lifetime: Lifetime
}): Promise<Uint8Array> {
  const signer = createNoopSigner(address(p.payer))
  const ixs = await buildDirectTransfer({
    payer: signer,
    merchant: p.target.merchant,
    mint: p.target.mint,
    amountAtomic: p.target.amountAtomic,
    decimals: p.target.decimals,
    reference: p.target.reference,
    memo: p.target.memo,
  })
  return compileToWire(ixs, signer.address as Address, p.lifetime)
}

export function shortfallFor(p: { solLamports: bigint; payLamports: bigint; feeLamports: bigint; gasless: boolean }) {
  return solShortfall({ ...p, reserveLamports: GAS_RESERVE_LAMPORTS })
}

export { planReclaim }

/** Polls until every signature is confirmed (or fails), up to `timeoutMs`. */
export async function waitForConfirmed(signatures: string[], cluster: Cluster, timeoutMs = 45_000): Promise<void> {
  const rpc = rpcFor(cluster)
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const { value } = await rpc.getSignatureStatuses(signatures.map((s) => toSignature(s))).send()
    if (value.some((v) => v?.err)) throw new Error('A clean-up step failed on Solana. Your payment wasn’t sent.')
    if (value.every((v) => v && (v.confirmationStatus === 'confirmed' || v.confirmationStatus === 'finalized'))) return
    await new Promise((r) => setTimeout(r, 1_000))
  }
  throw new Error('Clean-up is taking longer than usual. Check your wallet’s activity before trying again.')
}

/** Demo Mode: a real wallet signature over a devnet memo (signed only, never sent, costs nothing). */
export async function demoSignatureWire(payer: string, lifetime: Lifetime, memo: string): Promise<Uint8Array> {
  const signer = createNoopSigner(address(payer))
  return compileToWire([getAddMemoInstruction({ memo, signers: [signer] })], signer.address, lifetime)
}
