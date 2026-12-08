import { describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import { SKR_MINT } from "../src/constants.js";
import { downsample } from "../src/services/coingeckoRest.js";
import {
  FAKE_SKR,
  JUP,
  UNKNOWN_MINT,
  coingeckoFixtureRoutes,
  json,
  testDeps,
  type Route,
} from "./helpers.js";

const spark = (base: number) =>
  Array.from({ length: 168 }, (_, i) => base * (1 + Math.sin(i / 10) / 50));

const marketRow = (
  id: string,
  symbol: string,
  name: string,
  price: number,
  change: number | null,
) => ({
  id,
  symbol,
  name,
  image: `https://coin-images.coingecko.com/${id}.png`,
  current_price: price,
  market_cap: price * 1e9,
  total_volume: price * 1e7,
  price_change_percentage_24h: change,
  sparkline_in_7d: { price: spark(price) },
});

function routes(skrId: string | null): Route[] {
  return [
    (u) =>
      u.pathname.endsWith(`/tokens/${SKR_MINT}`) &&
      u.searchParams.get("include") === "top_pools"
        ? json(200, {
            data: {
              attributes: {
                address: SKR_MINT,
                price_usd: "0.0088",
                total_reserve_in_usd: "2500000",
                coingecko_coin_id: skrId,
              },
            },
            included: [],
          })
        : undefined,
    (u) => {
      if (!u.pathname.endsWith("/coins/markets")) return undefined;
      const ids = (u.searchParams.get("ids") ?? "").split(",");
      const all = [
        marketRow("solana", "sol", "Solana", 60.1, 3.2),
        marketRow("usd-coin", "usdc", "USDC", 0.9998, 0.01),
        marketRow("seeker", "skr", "Seeker", 0.0089, -4.5),
      ];
      return json(
        200,
        all.filter((r) => ids.includes(r.id)),
      );
    },
    ...coingeckoFixtureRoutes,
  ];
}

describe("/api/markets", () => {
  it("returns SOL, USDC and SKR market rows with 7d sparklines and attribution", async () => {
    const { deps, calls } = testDeps({}, routes("seeker"));
    const res = await createApp(deps.config, deps).request("/api/markets");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.attribution).toBe("Market & safety data powered by CoinGecko");
    expect(body.assets.map((a: { key: string }) => a.key)).toEqual([
      "SOL",
      "USDC",
      "SKR",
    ]);
    const sol = body.assets[0];
    expect(sol).toMatchObject({
      priceUsd: 60.1,
      change24hPct: 3.2,
      coingeckoId: "solana",
    });
    expect(sol.sparkline7d).toHaveLength(56);
    expect(body.assets[2]).toMatchObject({
      coingeckoId: "seeker",
      change24hPct: -4.5,
    });
    const mk = calls.find((c) => c.url.pathname.endsWith("/coins/markets"))!;
    expect(mk.url.searchParams.get("sparkline")).toBe("true");
    expect(mk.url.searchParams.get("vs_currency")).toBe("usd");
    expect(mk.headers["x-cg-pro-api-key"]).toBe("CG-test-key");
  });

  it("falls back to the onchain SKR price when SKR has no CoinGecko coin id", async () => {
    const { deps } = testDeps({}, routes(null));
    const body = await (
      await createApp(deps.config, deps).request("/api/markets")
    ).json();
    const skr = body.assets[2];
    expect(skr.coingeckoId).toBeNull();
    expect(skr.priceUsd).toBeCloseTo(0.00878845);
    expect(skr.sparkline7d).toEqual([]);
  });

  it("caches market rows for 60s", async () => {
    const { deps, calls } = testDeps({}, routes("seeker"));
    const app = createApp(deps.config, deps);
    await app.request("/api/markets");
    await app.request("/api/markets");
    expect(
      calls.filter((c) => c.url.pathname.endsWith("/coins/markets")),
    ).toHaveLength(1);
  });
});

describe("/api/token/:mint/safety", () => {
  it("returns trust data for a verified token", async () => {
    const { deps } = testDeps();
    const body = await (
      await createApp(deps.config, deps).request(`/api/token/${JUP}/safety`)
    ).json();
    expect(body).toMatchObject({
      gtVerified: true,
      isHoneypot: false,
      hasFreezeAuthority: false,
    });
    expect(body.gtScore).toBeGreaterThan(80);
    expect(body.topPools.length).toBeGreaterThan(0);
    expect(body.attribution).toBe("Market & safety data powered by CoinGecko");
  });

  it("flags a low-trust impostor and 404s unknown mints", async () => {
    const { deps } = testDeps();
    const app = createApp(deps.config, deps);
    const fake = await (
      await app.request(`/api/token/${FAKE_SKR}/safety`)
    ).json();
    expect(fake.gtScore).toBeLessThan(50);
    expect(
      (await app.request(`/api/token/${UNKNOWN_MINT}/safety`)).status,
    ).toBe(404);
    expect((await app.request("/api/token/not-a-mint/safety")).status).toBe(
      400,
    );
  });
});

describe("downsample", () => {
  it("keeps first and last points and caps length", () => {
    const v = Array.from({ length: 168 }, (_, i) => i);
    const d = downsample(v, 56);
    expect(d).toHaveLength(56);
    expect(d[0]).toBe(0);
    expect(d[55]).toBe(167);
    expect(downsample([1, 2], 56)).toEqual([1, 2]);
  });
});
