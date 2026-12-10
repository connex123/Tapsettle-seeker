import type {
  BurnVerdict,
  ExcludedReason,
  ReclaimKind,
  ReclaimOption,
  ReclaimPlan,
  ScanResult,
  ScannedAccount,
} from './types'

/** Base fee per signature. Priority fees are added by the caller via `priorityLamportsPerTx`. */
export const BASE_FEE_LAMPORTS = 5_000n
/** Instruction weight budget per transaction (burn_close = 2, others = 1); keeps txs < 1232 bytes. */
export const MAX_WEIGHT_PER_TX = 12
/** Never more than 10 token accounts touched per transaction (brief §10, Phase 2). */
export const MAX_ACCOUNTS_PER_TX = 10
/** Planner stops once need × (1 + buffer) is covered (brief: shortfall × 1.03). */
export const COVER_BUFFER_BPS = 300n

export const weightOf = (k: ReclaimKind) => (k === 'burn_close' ? 2 : 1)

/** Rent-exempt minimum for each distinct account size, read live from RPC by the caller. */
export type RentTable = ReadonlyMap<bigint, bigint>

function rentFor(rent: RentTable, space: bigint): bigint {
  const r = rent.get(space)
  if (r === undefined) throw new Error(`Missing live rent for ${space} bytes`)
  return r
}

const canClose = (a: ScannedAccount, owner: string) =>
  !a.frozen && a.withheldAmount === 0n && (a.closeAuthority === null || a.closeAuthority === owner)

/**
 * Turns scanned accounts + live rent + burn verdicts into reclaim options. Safety rules:
 * frozen accounts, NFTs (decimals 0), Token-2022 accounts with withheld fees, protected and
 * unevaluated mints are never burned; wrapped SOL and unindexed tokens are never auto-selected.
 */
export function buildOptions(params: {
  owner: string
  accounts: ScannedAccount[]
  rent: RentTable
  verdicts: ReadonlyMap<string, BurnVerdict>
}): ScanResult {
  const { owner, accounts, rent, verdicts } = params
  const options: ReclaimOption[] = []
  const excluded: ScanResult['excluded'] = []
  const exclude = (account: ScannedAccount, reason: ExcludedReason) =>
    excluded.push({ account, reason, symbol: verdicts.get(account.mint)?.symbol ?? null })

  for (const a of accounts) {
    const v = verdicts.get(a.mint)
    const symbol = v?.symbol ?? null
    const opt = (
      kind: ReclaimKind,
      gainLamports: bigint,
      autoSelectable: boolean,
      note: string,
      valueLostUsd = 0,
    ): ReclaimOption => ({
      id: `${kind}:${a.address}`,
      kind,
      account: a,
      gainLamports,
      valueLostUsd,
      autoSelectable,
      symbol,
      note,
    })

    if (a.frozen) {
      exclude(a, 'frozen')
      continue
    }

    if (a.isNative) {
      if (canClose(a, owner))
        options.push(opt('unwrap', a.lamports, false, 'Unwrap SOL: your wrapped SOL and its deposit come back'))
      else exclude(a, 'foreign_close_authority')
      continue
    }

    if (a.amount === 0n) {
      if (canClose(a, owner)) {
        options.push(opt('close_empty', a.lamports, true, 'Close it and get its deposit back'))
      } else {
        exclude(a, a.withheldAmount > 0n ? 'withheld_fee' : 'foreign_close_authority')
        pushExcess()
      }
      continue
    }

    // Holds tokens. Burning is a last resort and needs a CoinGecko-backed verdict.
    const burnBlock: ExcludedReason | null =
      a.decimals === 0
        ? 'nft'
        : a.withheldAmount > 0n
          ? 'withheld_fee'
          : !canClose(a, owner)
            ? 'foreign_close_authority'
            : !v
              ? 'not_evaluated'
              : v.verdict === 'PROTECTED_DO_NOT_BURN'
                ? 'protected'
                : null
    if (burnBlock === null && v) {
      const auto = v.verdict === 'SAFE_TO_BURN'
      options.push(
        opt(
          'burn_close',
          a.lamports,
          auto,
          auto ? `Burn dust (${v.reason}) and close` : `Not indexed by CoinGecko — only if you choose it (${v.reason})`,
          v.balanceUsd ?? 0,
        ),
      )
    } else if (burnBlock !== null) {
      exclude(a, burnBlock)
    }
    pushExcess()

    function pushExcess() {
      // Withdraw-excess is non-destructive. Verified on mainnet for the classic Token program.
      if (a.program !== 'token') return
      const surplus = a.lamports - rentFor(rent, a.space)
      if (surplus > 0n) options.push(opt('withdraw_excess', surplus, true, 'More SOL than this account needs'))
    }
  }

  const safeLamports = options
    .filter((o) => o.kind === 'withdraw_excess' || o.kind === 'close_empty')
    .reduce((s, o) => s + o.gainLamports, 0n)
  return { options, excluded, safeLamports }
}

/** Number of transactions needed for a set of options. */
export function txCountFor(options: ReclaimOption[]): number {
  return chunkByBudget(options).length
}

/** Greedy split respecting both the instruction-weight and the 10-accounts-per-tx limits. */
export function chunkByBudget<T extends { kind: ReclaimKind }>(options: T[]): T[][] {
  const out: T[][] = []
  let cur: T[] = []
  let weight = 0
  for (const o of options) {
    const w = weightOf(o.kind)
    if (cur.length && (weight + w > MAX_WEIGHT_PER_TX || cur.length + 1 > MAX_ACCOUNTS_PER_TX)) {
      out.push(cur)
      cur = []
      weight = 0
    }
    cur.push(o)
    weight += w
  }
  if (cur.length) out.push(cur)
  return out
}

/**
 * Chooses the cheapest set of options that covers `needLamports` net of fees: first everything
 * non-destructive (biggest first), then burns of the least valuable dust. `forced` options (the
 * user ticked them) are always included; non-auto options are used only when forced.
 * When an account is both burned and excess-withdrawn, only the burn is kept.
 */
export function planReclaim(params: {
  options: ReclaimOption[]
  needLamports: bigint
  forcedIds?: ReadonlySet<string>
  priorityLamportsPerTx?: bigint
  /** Safety buffer over the need, in bps. Default 300 (3%). */
  bufferBps?: bigint
}): ReclaimPlan {
  const forced = params.forcedIds ?? new Set<string>()
  const target = params.needLamports + (params.needLamports * (params.bufferBps ?? COVER_BUFFER_BPS) + 9_999n) / 10_000n
  const perTx = BASE_FEE_LAMPORTS + (params.priorityLamportsPerTx ?? 0n)
  const selected = new Map<string, ReclaimOption>() // by account address

  const add = (o: ReclaimOption) => {
    const prev = selected.get(o.account.address)
    if (prev && prev.kind === 'burn_close') return
    selected.set(o.account.address, o)
  }
  const net = () => {
    const list = [...selected.values()]
    return list.reduce((s, o) => s + o.gainLamports, 0n) - BigInt(txCountFor(list)) * perTx
  }

  for (const o of params.options) if (forced.has(o.id)) add(o)

  const tier0 = params.options
    .filter((o) => o.autoSelectable && (o.kind === 'withdraw_excess' || o.kind === 'close_empty'))
    .sort((a, b) => (b.gainLamports > a.gainLamports ? 1 : b.gainLamports < a.gainLamports ? -1 : 0))
  const tier1 = params.options
    .filter((o) => o.autoSelectable && o.kind === 'burn_close')
    .sort((a, b) => a.valueLostUsd - b.valueLostUsd || (b.gainLamports > a.gainLamports ? 1 : -1))

  for (const o of [...tier0, ...tier1]) {
    if (net() >= target) break
    if (selected.has(o.account.address) && selected.get(o.account.address)!.kind === o.kind) continue
    const before = net()
    const prev = selected.get(o.account.address)
    add(o)
    // Skip an action whose gain does not pay for its share of fees.
    if (net() <= before && !forced.has(o.id)) {
      if (prev) selected.set(o.account.address, prev)
      else selected.delete(o.account.address)
    }
  }

  const list = [...selected.values()]
  const txCount = txCountFor(list)
  const grossLamports = list.reduce((s, o) => s + o.gainLamports, 0n)
  const feeLamports = BigInt(txCount) * perTx
  const netLamports = grossLamports - feeLamports
  const remaining = params.needLamports - netLamports
  return {
    selected: list,
    grossLamports,
    feeLamports,
    netLamports,
    txCount,
    covered: remaining <= 0n,
    remainingLamports: remaining > 0n ? remaining : 0n,
    valueLostUsd: list.reduce((s, o) => s + (o.kind === 'burn_close' ? o.valueLostUsd : 0), 0),
  }
}

/**
 * Lamports the payer is short. `payLamports` is SOL leaving the wallet for the bill (0 when
 * paying with a token), `feeLamports` the payment's own fees. The gas reserve is kept unless
 * Jupiter will pay gas (gasless).
 */
export function solShortfall(params: {
  solLamports: bigint
  payLamports: bigint
  feeLamports: bigint
  reserveLamports: bigint
  gasless: boolean
}): bigint {
  const required = params.payLamports + (params.gasless ? 0n : params.feeLamports + params.reserveLamports)
  const short = required - params.solLamports
  return short > 0n ? short : 0n
}
