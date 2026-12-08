import type { Config } from './config.js'
import { CoinGeckoRest } from './services/coingeckoRest.js'
import { PriceHub } from './services/coingeckoWs.js'

/** Everything routes depend on. Tests build this with fakes. */
export type Deps = {
  config: Config
  coingecko: CoinGeckoRest
  priceHub: PriceHub
}

export function createDeps(config: Config): Deps {
  const coingecko = new CoinGeckoRest({ apiKey: config.coingeckoApiKey })
  return {
    config,
    coingecko,
    priceHub: new PriceHub({ apiKey: config.coingeckoApiKey, rest: coingecko }),
  }
}
