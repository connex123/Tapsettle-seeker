export type TokenProgramKind = 'token' | 'token2022'

/** One SPL token account owned by the payer, as read from chain. */
export type ScannedAccount = {
  address: string
  mint: string
  program: TokenProgramKind
  amount: bigint
  decimals: number
  uiAmount: string
  lamports: bigint
  space: bigint
  isNative: boolean
  frozen: boolean
  /** Token-2022 transfer-fee extension: fees withheld in the account (blocks closing). */
  withheldAmount: bigint
  /** Close authority other than the owner blocks closing. */
  closeAuthority: string | null
}

/** Burn Safety Oracle verdict from the backend (CoinGecko-backed). */
export type BurnVerdict = {
  mint: string
  verdict: 'SAFE_TO_BURN' | 'UNINDEXED_MANUAL_ONLY' | 'PROTECTED_DO_NOT_BURN'
  reason: string
  symbol?: string | null
  balanceUsd?: number | null
}

export type ReclaimKind =
  /** Withdraw lamports above the live rent minimum. Keeps the account and its tokens. */
  | 'withdraw_excess'
  /** Close an empty account; all its lamports come back. */
  | 'close_empty'
  /** Close a wrapped-SOL account: the wrapped SOL and the rent come back. Never auto-selected. */
  | 'unwrap'
  /** Burn the dust balance then close. Only for SAFE_TO_BURN (auto) or UNINDEXED (manual opt-in). */
  | 'burn_close'

export type ExcludedReason =
  'frozen' | 'nft' | 'withheld_fee' | 'protected' | 'foreign_close_authority' | 'not_evaluated'

export type ReclaimOption = {
  id: string
  kind: ReclaimKind
  account: ScannedAccount
  /** Lamports returned to the payer by this action. */
  gainLamports: bigint
  /** Market value of tokens destroyed (burn only). */
  valueLostUsd: number
  /** May the planner pick this without the user ticking it? */
  autoSelectable: boolean
  symbol: string | null
  note: string
}

export type ScanResult = {
  options: ReclaimOption[]
  excluded: { account: ScannedAccount; reason: ExcludedReason; symbol: string | null }[]
  /** Recoverable without destroying anything (withdraw_excess + close_empty). */
  safeLamports: bigint
}

export type ReclaimPlan = {
  selected: ReclaimOption[]
  grossLamports: bigint
  feeLamports: bigint
  netLamports: bigint
  txCount: number
  covered: boolean
  /** Lamports still missing after everything selectable was used. */
  remainingLamports: bigint
  valueLostUsd: number
}
