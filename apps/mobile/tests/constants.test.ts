import { isAddress } from '@solana/kit'
import { describe, expect, it } from 'vitest'

import * as c from '../src/lib/constants'

describe('constants', () => {
  it('every mint and program is a valid base58 address', () => {
    for (const a of [c.USDC_MINT, c.SKR_MINT, c.WSOL_MINT, c.SGT_GROUP, c.TOKEN_PROGRAM, c.TOKEN_2022_PROGRAM]) {
      expect(isAddress(a)).toBe(true)
    }
  })
  it('supports the 8 merchant fiat currencies', () => {
    expect(c.SUPPORTED_FIATS).toHaveLength(8)
  })
})
