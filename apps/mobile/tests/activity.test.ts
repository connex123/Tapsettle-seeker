import { describe, expect, it } from 'vitest'

import { describeActivity } from '../src/features/receipts/activity'
import type { ActivityItem } from '../src/lib/api'

const base: ActivityItem = {
  signature: 's',
  at: 1,
  failed: false,
  direction: 'out',
  solLamports: '-5000',
  solMovedLamports: '0',
  feeLamports: '5000',
  tokens: [],
  counterparty: '4HQy82s9CHTv1GsYKnANHMiHfhcqesYkK6sB3RDSYyqw',
  tapsettle: false,
}

describe('describeActivity', () => {
  it('a token payment out reads as Sent, with a signed amount and no fee noise', () => {
    const v = describeActivity({ ...base, tokens: [{ mint: 'm', amount: '-1000000', decimals: 6, symbol: 'SKR' }] })
    expect(v).toEqual({ title: 'Sent to 4HQy…Yyqw', amounts: ['−1 SKR'], tone: 'out' })
  })

  it('SOL received, TapSettle payments, swaps, fee-only and failed transactions', () => {
    expect(describeActivity({ ...base, direction: 'in', solMovedLamports: '50000000' })).toMatchObject({
      title: 'Received from 4HQy…Yyqw',
      amounts: ['+0.05 SOL'],
      tone: 'in',
    })
    expect(describeActivity({ ...base, direction: 'out', tapsettle: true }).title).toBe('Paid 4HQy…Yyqw')
    expect(describeActivity({ ...base, direction: 'in', tapsettle: true, counterparty: null }).title).toBe(
      'Paid by a customer',
    )
    expect(describeActivity({ ...base, direction: 'swap' }).tone).toBe('neutral')
    expect(describeActivity({ ...base, direction: 'other' }).amounts).toEqual(['Network fee only'])
    expect(describeActivity({ ...base, failed: true })).toMatchObject({ title: 'Failed transaction', amounts: [] })
  })

  it('names an unknown token by its short mint', () => {
    const v = describeActivity({
      ...base,
      tokens: [{ mint: 'So11111111111111111111111111111111111111112', amount: '5', decimals: 0, symbol: null }],
    })
    expect(v.amounts).toEqual(['+5 So11…1112'])
  })
})
