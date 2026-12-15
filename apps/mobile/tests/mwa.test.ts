import { beforeEach, describe, expect, it, vi } from 'vitest'

// The adapter's native half can't load under Node: stand in for it with the same error shapes.
vi.mock('@solana-mobile/mobile-wallet-adapter-protocol', () => {
  class SolanaMobileWalletAdapterError extends Error {
    constructor(
      readonly code: string,
      message: string,
    ) {
      super(message)
    }
  }
  class SolanaMobileWalletAdapterProtocolError extends Error {
    constructor(
      readonly jsonRpcMessageId: number,
      readonly code: number,
      message: string,
    ) {
      super(message)
    }
  }
  return { SolanaMobileWalletAdapterError, SolanaMobileWalletAdapterProtocolError, transact: vi.fn() }
})
vi.mock('../src/state/storage', () => ({ readJson: (_k: string, d: unknown) => d, writeJson: () => undefined }))

const proto = await import('@solana-mobile/mobile-wallet-adapter-protocol')
const { launch, mwaConnect, mwaTransact, WalletError } = await import('../src/state/mwa')

const ADDR = '86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY'
const ADDR_B64 = Buffer.from((await import('@solana/kit')).getBase58Encoder().encode(ADDR) as Uint8Array).toString(
  'base64',
)
const identity = { name: 'TapSettle', uri: 'https://example.org', icon: 'icon.png' }

/** A wallet that records each request; authorize always shares ADDR. */
function fakeWallet() {
  const calls: { method: string; params: Record<string, unknown> }[] = []
  const wallet = {
    authorize: async (params: Record<string, unknown>) => {
      calls.push({ method: 'authorize', params })
      return { accounts: [{ address: ADDR_B64 }], auth_token: 'tok' }
    },
    signTransactions: async (params: { payloads: string[] }) => {
      calls.push({ method: 'signTransactions', params })
      return { signed_payloads: params.payloads }
    },
  }
  return { wallet, calls }
}

const transact = proto.transact as unknown as ReturnType<typeof vi.fn>

describe('any-Android wallet (MWA)', () => {
  beforeEach(() => {
    transact.mockReset()
  })

  it('authorizes once per launch, fresh, and never replays a saved token', async () => {
    const { wallet, calls } = fakeWallet()
    transact.mockImplementation((...a: unknown[]) => {
      return (a[0] as (w: unknown) => unknown)(wallet)
    })
    await mwaConnect(identity, 'solana:mainnet')
    await mwaTransact(
      identity,
      'solana:mainnet',
      [{ method: 'signTransactions', payloads: [new Uint8Array([1, 2])] }],
      ADDR,
    )
    const auths = calls.filter((c) => c.method === 'authorize')
    expect(auths).toHaveLength(2) // one per launch
    for (const a of auths) expect(a.params).not.toHaveProperty('auth_token')
    expect(calls.map((c) => c.method)).toEqual(['authorize', 'authorize', 'signTransactions'])
  })

  it('keeps our own error when the adapter re-wraps it', async () => {
    const { wallet } = fakeWallet()
    transact.mockImplementation(async (cb: (w: unknown) => Promise<unknown>) => {
      try {
        return await cb(wallet)
      } catch (e) {
        throw new proto.SolanaMobileWalletAdapterError(
          (e as { code: string }).code as never,
          'wrapped',
          undefined as never,
        )
      }
    })
    const err = await mwaTransact(identity, 'solana:mainnet', [], 'SomeOtherAccount1111111111111111111111111111').catch(
      (e) => e,
    )
    expect(err).toBeInstanceOf(WalletError)
    expect(err.code).toBe('account-changed')
  })

  it('says so when the wallet closes before approval (never silent)', async () => {
    const start = (() =>
      Promise.reject(
        new proto.SolanaMobileWalletAdapterError(
          'Session not established: Local association cancelled by user' as never,
          'Local association cancelled by user',
          undefined as never,
        ),
      )) as never
    const err = await launch(async () => 1, start).catch((e) => e)
    expect(err.code).toBe('closed-early')
  })

  it('maps a wallet refusal to declined', async () => {
    const start = ((cb: (w: unknown) => Promise<unknown>) =>
      cb({
        authorize: () =>
          Promise.reject(new proto.SolanaMobileWalletAdapterProtocolError(0, -1, 'authorization request failed')),
      })) as never
    const err = await launch((w) => w.authorize({} as never), start).catch((e) => e)
    expect(err.code).toBe('authorization-declined')
  })
})
