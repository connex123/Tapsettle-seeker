import { Hono } from "hono";

import { ATTRIBUTION, SKR_MINT, USDC_MINT, WSOL_MINT } from "../constants.js";
import type { Deps } from "../deps.js";
import type { CoinMarket } from "../services/coingeckoRest.js";
import { SolanaAddress, parseOr400 } from "../util/validate.js";

export type MarketAsset = {
  key: "SOL" | "USDC" | "SKR";
  mint: string;
  coingeckoId: string | null;
  name: string;
  symbol: string;
  imageUrl: string | null;
  priceUsd: number | null;
  change24hPct: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  sparkline7d: number[];
};

const CORE: {
  key: MarketAsset["key"];
  mint: string;
  id: string | null;
  name: string;
}[] = [
  { key: "SOL", mint: WSOL_MINT, id: "solana", name: "Solana" },
  { key: "USDC", mint: USDC_MINT, id: "usd-coin", name: "USDC" },
  { key: "SKR", mint: SKR_MINT, id: null, name: "Seeker" },
];

/**
 * GET /api/markets — the assets TapSettle settles in, from CoinGecko /coins/markets
 * (price, 24h change, market cap, volume, 7-day sparkline). SKR's coin id is read from
 * its GeckoTerminal token record; if it has none, SKR falls back to the onchain price.
 *
 * GET /api/token/:mint/safety — GeckoTerminal trust data for one token.
 */
export function marketRoutes(deps: Deps) {
  const cg = deps.coingecko;
  return new Hono()
    .get("/api/markets", async (c) => {
      const skrPools = await cg.tokenTopPools(SKR_MINT).catch(() => null);
      const skrId = skrPools?.coingeckoId ?? null;
      const ids = CORE.map((a) => (a.key === "SKR" ? skrId : a.id)).filter(
        (x): x is string => !!x,
      );
      const rows = await cg.coinMarkets(ids);
      const byId = new Map<string, CoinMarket>(rows.map((r) => [r.id, r]));

      const assets: MarketAsset[] = CORE.map((a) => {
        const id = a.key === "SKR" ? skrId : a.id;
        const m = id ? byId.get(id) : undefined;
        return {
          key: a.key,
          mint: a.mint,
          coingeckoId: id,
          name: m?.name ?? a.name,
          symbol: a.key,
          imageUrl: m?.imageUrl ?? null,
          priceUsd: m?.priceUsd ?? null,
          change24hPct: m?.change24hPct ?? null,
          marketCapUsd: m?.marketCapUsd ?? null,
          volume24hUsd: m?.volume24hUsd ?? null,
          sparkline7d: m?.sparkline7d ?? [],
        };
      });
      const skr = assets.find((a) => a.key === "SKR")!;
      if (skr.priceUsd === null) {
        const px = await cg
          .tokenPrices([SKR_MINT])
          .catch(() => new Map<string, number | null>());
        skr.priceUsd = px.get(SKR_MINT) ?? skrPools?.priceUsd ?? null;
      }
      return c.json({ assets, asOf: Date.now(), attribution: ATTRIBUTION });
    })
    .get("/api/token/:mint/safety", async (c) => {
      const mint = parseOr400(SolanaAddress, c.req.param("mint"), "mint");
      const [info, pools] = await Promise.all([
        cg.tokenInfo(mint),
        cg.tokenTopPools(mint),
      ]);
      if (!info && !pools) {
        return c.json(
          {
            error: {
              code: "not_found",
              message: "CoinGecko does not index this token",
            },
          },
          404,
        );
      }
      return c.json({
        mint,
        name: info?.name ?? null,
        symbol: info?.symbol ?? null,
        imageUrl: info?.imageUrl ?? null,
        gtScore: info?.gtScore ?? null,
        gtVerified: info?.gtVerified ?? false,
        isHoneypot: info?.isHoneypot ?? false,
        hasMintAuthority: info?.hasMintAuthority ?? null,
        hasFreezeAuthority: info?.hasFreezeAuthority ?? null,
        holdersCount: info?.holdersCount ?? null,
        priceUsd: pools?.priceUsd ?? null,
        totalReserveUsd: pools?.totalReserveUsd ?? null,
        topPools: (pools?.topPools ?? []).slice(0, 3),
        attribution: ATTRIBUTION,
      });
    });
}
