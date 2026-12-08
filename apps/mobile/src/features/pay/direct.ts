import { AccountRole, address, type Instruction, type TransactionSigner } from '@solana/kit'
import { getAddMemoInstruction } from '@solana-program/memo'
import {
  TOKEN_PROGRAM_ADDRESS,
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  getTransferCheckedInstruction,
} from '@solana-program/token'

/**
 * Path A (same token): create the merchant's ATA if needed, transferChecked with the Solana Pay
 * reference attached as a read-only key (so the backend can find it), and a memo.
 * USDC and SKR are classic SPL Token mints.
 */
export async function buildDirectTransfer(p: {
  payer: TransactionSigner
  merchant: string
  mint: string
  amountAtomic: bigint
  decimals: number
  /** Solana Pay reference key; optional for third-party codes that carry none. */
  reference: string | null
  memo: string
}): Promise<Instruction[]> {
  const mint = address(p.mint)
  const merchant = address(p.merchant)
  const tokenProgram = TOKEN_PROGRAM_ADDRESS
  const [[source], [destination]] = await Promise.all([
    findAssociatedTokenPda({ owner: p.payer.address, mint, tokenProgram }),
    findAssociatedTokenPda({ owner: merchant, mint, tokenProgram }),
  ])
  const createAta = getCreateAssociatedTokenIdempotentInstruction({
    payer: p.payer,
    ata: destination,
    owner: merchant,
    mint,
  })
  const transfer = getTransferCheckedInstruction({
    source,
    mint,
    destination,
    authority: p.payer,
    amount: p.amountAtomic,
    decimals: p.decimals,
  })
  const transferWithRef: Instruction = p.reference
    ? { ...transfer, accounts: [...transfer.accounts, { address: address(p.reference), role: AccountRole.READONLY }] }
    : transfer
  return [createAta, transferWithRef, getAddMemoInstruction({ memo: p.memo })]
}
