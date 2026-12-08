import type { Config } from './config.js'
import { CoinGeckoRest } from './services/coingeckoRest.js'
import { PriceHub } from './services/coingeckoWs.js'
import { IdentityService, createMainnetSeekerReader } from './services/identity.js'
import { SgtAuth } from './services/sgtAuth.js'

/** Everything routes depend on. Tests build this with fakes. */
export type Deps = {
  config: Config
  coingecko: CoinGeckoRest
  priceHub: PriceHub
  identity: IdentityService
  auth: SgtAuth
}

export function createDeps(config: Config): Deps {
  const coingecko = new CoinGeckoRest({ apiKey: config.coingeckoApiKey })
  const identity = new IdentityService(createMainnetSeekerReader(config.mainnetRpcUrl), config.devSgtAllowlist)
  return {
    config,
    coingecko,
    priceHub: new PriceHub({ apiKey: config.coingeckoApiKey, rest: coingecko }),
    identity,
    auth: new SgtAuth({ domain: config.siwsDomain, uri: config.siwsUri, sessionSecret: config.sessionSecret, identity }),
  }
}
