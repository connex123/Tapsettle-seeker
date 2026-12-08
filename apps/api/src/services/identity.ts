import { getSeekerGenesisTokens } from '@solana-mobile/skr-genesis-token'
import { getPrimarySkrDomain, normalizeSkrName, resolveSkrDomain } from '@solana-mobile/skr-domain'
import { address, createSolanaRpc } from '@solana/kit'

import { TtlCache } from './cache.js'

/** Chain reads behind identity, injectable for tests. All reads are MAINNET (SGT and .skr live there). */
export interface SeekerReader {
  resolveName(handle: string): Promise<{ owner: string; expiresAt: bigint | null } | null>
  primaryName(owner: string): Promise<string | null>
  sgtMemberNumbers(owner: string): Promise<bigint[]>
}

export function createMainnetSeekerReader(mainnetRpcUrl: string): SeekerReader {
  const rpc = createSolanaRpc(mainnetRpcUrl)
  return {
    async resolveName(handle) {
      const d = await resolveSkrDomain(rpc, handle, { commitment: 'finalized' })
      return d ? { owner: d.owner, expiresAt: d.expiresAt } : null
    },
    primaryName: (owner) => getPrimarySkrDomain(rpc, address(owner), { commitment: 'finalized' }),
    async sgtMemberNumbers(owner) {
      const tokens = await getSeekerGenesisTokens(rpc, address(owner), { commitment: 'finalized' })
      return tokens.map((t) => t.memberNumber)
    },
  }
}

export type SgtStatus = {
  verified: boolean
  /** Lowest member number held ("Seeker #4821"); null for dev-allowlist previews. */
  memberNumber: number | null
  devPreview: boolean
}

export type MerchantIdentity = {
  address: string
  /** Primary .skr name only — the one name a wallet chose, so it is a trustworthy label. */
  skr: string | null
  sgt: SgtStatus
  /** What to show: ada.skr, else a shortened address. */
  label: string
}

export const shortAddress = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`

/** Normalizes 'Ada', 'ada.skr', ' ADA.SKR ' -> 'ada'. Throws on invalid names. */
export function normalizeHandle(handle: string): string {
  return normalizeSkrName(handle)
}

export class IdentityService {
  private readonly cache: TtlCache

  constructor(
    private readonly reader: SeekerReader,
    private readonly devSgtAllowlist: string[] = [],
    cache?: TtlCache,
  ) {
    this.cache = cache ?? new TtlCache()
  }

  /** SGT status. RPC failures throw (an outage must never read as "not a Seeker"). */
  sgt(owner: string): Promise<SgtStatus> {
    if (this.devSgtAllowlist.includes(owner)) {
      return Promise.resolve({ verified: true, memberNumber: null, devPreview: true })
    }
    return this.cache.getOrLoad(`sgt:${owner}`, { ttlMs: 10 * 60_000 }, async () => {
      const members = await this.reader.sgtMemberNumbers(owner)
      if (members.length === 0) return { verified: false, memberNumber: null, devPreview: false }
      const min = members.reduce((a, b) => (b < a ? b : a))
      return { verified: true, memberNumber: Number(min), devPreview: false }
    })
  }

  /** Forward resolution: 'ada.skr' -> owner. null when unregistered/expired. */
  async resolve(handle: string) {
    const name = normalizeHandle(handle)
    const hit = await this.cache.getOrLoad(`skr:${name}`, { ttlMs: 5 * 60_000 }, () => this.reader.resolveName(name))
    if (!hit) return null
    return { handle: `${name}.skr`, owner: hit.owner, expiresAt: hit.expiresAt === null ? null : Number(hit.expiresAt), sgt: await this.sgt(hit.owner) }
  }

  /** Reverse: address -> primary .skr + SGT, as shown on QR screens and to payers. */
  async describe(owner: string): Promise<MerchantIdentity> {
    const [skr, sgt] = await Promise.all([
      this.cache.getOrLoad(`primary:${owner}`, { ttlMs: 5 * 60_000 }, () => this.reader.primaryName(owner)),
      this.sgt(owner),
    ])
    return { address: owner, skr, sgt, label: skr ?? shortAddress(owner) }
  }
}
