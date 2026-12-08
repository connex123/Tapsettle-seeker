import type { Config } from './config.js'
import { CoinGeckoRest } from './services/coingeckoRest.js'

/** Everything routes depend on. Tests build this with fakes. */
export type Deps = {
  config: Config
  coingecko: CoinGeckoRest
}

export function createDeps(config: Config): Deps {
  return {
    config,
    coingecko: new CoinGeckoRest({ apiKey: config.coingeckoApiKey }),
  }
}
