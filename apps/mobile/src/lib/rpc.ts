import { createSolanaRpc, type Rpc, type SolanaRpcApi } from '@solana/kit'

const URLS = {
  mainnet: process.env.EXPO_PUBLIC_SOLANA_MAINNET_RPC_URL ?? 'https://api.mainnet-beta.solana.com',
  devnet: process.env.EXPO_PUBLIC_SOLANA_DEVNET_RPC_URL ?? 'https://api.devnet.solana.com',
}

const cache = new Map<string, Rpc<SolanaRpcApi>>()

export function rpcFor(cluster: 'mainnet' | 'devnet'): Rpc<SolanaRpcApi> {
  let rpc = cache.get(cluster)
  if (!rpc) cache.set(cluster, (rpc = createSolanaRpc(URLS[cluster])))
  return rpc
}
