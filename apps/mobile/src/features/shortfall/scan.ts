import { address, type Address, type Rpc, type SolanaRpcApi } from '@solana/kit'
import { TOKEN_PROGRAM_ADDRESS } from '@solana-program/token'
import { TOKEN_2022_PROGRAM_ADDRESS } from '@solana-program/token-2022'

import type { RentTable } from './plan'
import type { ScannedAccount, TokenProgramKind } from './types'

type ParsedInfo = {
  mint: string
  owner: string
  state: 'initialized' | 'frozen' | 'uninitialized'
  isNative: boolean
  closeAuthority?: string
  tokenAmount: { amount: string; decimals: number; uiAmountString: string }
  extensions?: { extension: string; state?: { withheldAmount?: number | string } }[]
}

/** Pure mapper from a jsonParsed getTokenAccountsByOwner entry. Exported for tests. */
export function toScannedAccount(
  pubkey: string,
  account: { lamports: bigint | number; space?: bigint | number; data: { parsed: { info: ParsedInfo } } },
  program: TokenProgramKind,
): ScannedAccount | null {
  const info = account.data.parsed.info
  if (info.state === 'uninitialized') return null
  const withheld = info.extensions?.find((e) => e.extension === 'transferFeeAmount')?.state?.withheldAmount ?? 0
  return {
    address: pubkey,
    mint: info.mint,
    program,
    amount: BigInt(info.tokenAmount.amount),
    decimals: info.tokenAmount.decimals,
    uiAmount: info.tokenAmount.uiAmountString,
    lamports: BigInt(account.lamports),
    space: BigInt(account.space ?? (program === 'token' ? 165 : 0)),
    isNative: info.isNative,
    frozen: info.state === 'frozen',
    withheldAmount: BigInt(withheld),
    closeAuthority: info.closeAuthority ?? null,
  }
}

/** Every token account (Token + Token-2022) owned by `owner`. */
export async function scanTokenAccounts(rpc: Rpc<SolanaRpcApi>, owner: Address): Promise<ScannedAccount[]> {
  const programs: [Address, TokenProgramKind][] = [
    [TOKEN_PROGRAM_ADDRESS, 'token'],
    [TOKEN_2022_PROGRAM_ADDRESS, 'token2022'],
  ]
  const lists = await Promise.all(
    programs.map(async ([programId, kind]) => {
      const { value } = await rpc
        .getTokenAccountsByOwner(owner, { programId }, { encoding: 'jsonParsed', commitment: 'confirmed' })
        .send()
      return value.map((v) =>
        toScannedAccount(v.pubkey, v.account as unknown as Parameters<typeof toScannedAccount>[1], kind),
      )
    }),
  )
  return lists.flat().filter((a): a is ScannedAccount => a !== null && a.space > 0n)
}

/** Live rent-exempt minimum for every distinct size. Never hardcoded. */
export async function fetchRentTable(rpc: Rpc<SolanaRpcApi>, accounts: ScannedAccount[]): Promise<RentTable> {
  const sizes = [...new Set(accounts.map((a) => a.space))]
  const values = await Promise.all(sizes.map((s) => rpc.getMinimumBalanceForRentExemption(s).send()))
  return new Map(sizes.map((s, i) => [s, values[i]!]))
}

export const asAddress = (s: string) => address(s)
