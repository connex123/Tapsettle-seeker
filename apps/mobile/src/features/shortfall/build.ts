import { address, type Address, type Instruction, type TransactionSigner } from '@solana/kit'
import {
  TOKEN_PROGRAM_ADDRESS,
  getBurnCheckedInstruction,
  getCloseAccountInstruction,
  getWithdrawExcessLamportsInstruction,
} from '@solana-program/token'
import { TOKEN_2022_PROGRAM_ADDRESS } from '@solana-program/token-2022'

import { MAX_WEIGHT_PER_TX, weightOf } from './plan'
import type { ReclaimOption } from './types'

const programOf = (o: ReclaimOption): Address =>
  o.account.program === 'token' ? TOKEN_PROGRAM_ADDRESS : TOKEN_2022_PROGRAM_ADDRESS

/** Instructions for one reclaim action; lamports always go back to the owner. */
export function instructionsFor(o: ReclaimOption, owner: TransactionSigner): Instruction[] {
  const account = address(o.account.address)
  const programAddress = programOf(o)
  const config = { programAddress } as { programAddress: typeof TOKEN_PROGRAM_ADDRESS }
  const close = () => getCloseAccountInstruction({ account, destination: owner.address, owner }, config)
  switch (o.kind) {
    case 'withdraw_excess':
      return [
        getWithdrawExcessLamportsInstruction({ source: account, destination: owner.address, authority: owner }, config),
      ]
    case 'close_empty':
    case 'unwrap':
      return [close()]
    case 'burn_close':
      return [
        getBurnCheckedInstruction(
          {
            account,
            mint: address(o.account.mint),
            authority: owner,
            amount: o.account.amount,
            decimals: o.account.decimals,
          },
          config,
        ),
        close(),
      ]
  }
}

/** Splits selected actions into per-transaction instruction groups within the size budget. */
export function batchReclaim(options: ReclaimOption[], owner: TransactionSigner): Instruction[][] {
  const batches: Instruction[][] = []
  let current: Instruction[] = []
  let weight = 0
  for (const o of options) {
    const w = weightOf(o.kind)
    if (weight + w > MAX_WEIGHT_PER_TX) {
      batches.push(current)
      current = []
      weight = 0
    }
    current.push(...instructionsFor(o, owner))
    weight += w
  }
  if (current.length) batches.push(current)
  return batches
}
