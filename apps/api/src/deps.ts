import type { Config } from './config.js'
import { createChainReader, type ChainReader } from './services/chain.js'
import { CoinGeckoRest } from './services/coingeckoRest.js'
import { PriceHub } from './services/coingeckoWs.js'
import { IdentityService, createMainnetSeekerReader } from './services/identity.js'
import { IntentStore } from './services/intents.js'
import { JupiterV2 } from './services/jupiterV2.js'
import { SgtAuth } from './services/sgtAuth.js'

/** Everything routes depend on. Tests build this with fakes. */
export type Deps = {
  config: Config
  coingecko: CoinGeckoRest
  priceHub: PriceHub
  identity: IdentityService
  auth: SgtAuth
  chain: ChainReader
  intents: IntentStore
  jupiter: JupiterV2
}

export function createDeps(config: Config): Deps {
  const coingecko = new CoinGeckoRest({ apiKey: config.coingeckoApiKey })
  const identity = new IdentityService(createMainnetSeekerReader(config.mainnetRpcUrl), config.devSgtAllowlist)
  const chain = createChainReader({ mainnet: config.mainnetRpcUrl, devnet: config.devnetRpcUrl })
  return {
    config,
    chain,
    intents: new IntentStore({ chain, logger: console }),
    jupiter: new JupiterV2({ apiKey: config.jupiterApiKey }),
    coingecko,
    priceHub: new PriceHub({ apiKey: config.coingeckoApiKey, rest: coingecko }),
    identity,
    auth: new SgtAuth({ domain: config.siwsDomain, uri: config.siwsUri, sessionSecret: config.sessionSecret, identity }),
  }
}
