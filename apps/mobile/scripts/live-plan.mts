// Dry run of the shortfall engine against mainnet: scan → CoinGecko burn verdicts (via apps/api)
// → plan → build → simulateTransaction (sigVerify off). Never signs or sends anything.
// Usage: API=http://localhost:8787 npx tsx scripts/live-plan.mts <wallet address>
import { createNoopSigner, createSolanaRpc, address, getBase64Decoder } from '@solana/kit'
import { scanTokenAccounts, fetchRentTable } from '../src/features/shortfall/scan'
import { buildOptions, planReclaim } from '../src/features/shortfall/plan'
import { batchReclaim } from '../src/features/shortfall/build'
import { compileToWire } from '../src/features/pay/tx'
import { createApi } from '../src/lib/api'

const owner = address(process.argv[2]!)
const rpc = createSolanaRpc('https://api.mainnet-beta.solana.com')
const api = createApi(process.env.API ?? 'http://localhost:8787')
const accounts = await scanTokenAccounts(rpc, owner)
const rent = await fetchRentTable(rpc, accounts)
const held = accounts.filter((a) => a.amount > 0n && !a.isNative)
const verdicts = new Map(
  (
    await api.burnVerdicts(held.map((a) => ({ mint: a.mint, uiAmount: Number(a.uiAmount), recoverableRentUsd: 0.1 })))
  ).map((v) => [v.mint, v]),
)
const scan = buildOptions({ owner, accounts, rent, verdicts })
console.log('accounts', accounts.length, 'rent', Object.fromEntries([...rent].map(([k, v]) => [String(k), String(v)])))
console.log(
  'options',
  scan.options.map(
    (o) => `${o.kind}:${o.symbol ?? o.account.mint.slice(0, 4)}:${o.gainLamports}${o.autoSelectable ? '' : '(opt-in)'}`,
  ),
)
console.log(
  'excluded',
  scan.excluded.map((e) => `${e.reason}:${e.symbol ?? e.account.mint.slice(0, 4)}`),
  'safe',
  scan.safeLamports,
)
const plan = planReclaim({ options: scan.options, needLamports: 10_000_000_000n })
console.log('plan(max)', {
  n: plan.selected.length,
  gross: plan.grossLamports,
  net: plan.netLamports,
  txs: plan.txCount,
  lostUsd: plan.valueLostUsd,
})
const { value: bh } = await rpc.getLatestBlockhash().send()
for (const ixs of batchReclaim(plan.selected, createNoopSigner(owner))) {
  const wire = compileToWire(ixs, owner, bh)
  const sim = await rpc
    .simulateTransaction(getBase64Decoder().decode(wire) as never, {
      encoding: 'base64',
      sigVerify: false,
      replaceRecentBlockhash: true,
    })
    .send()
  console.log(
    'simulate',
    ixs.length,
    'ix',
    wire.length,
    'bytes →',
    JSON.stringify(sim.value.err),
    'CU',
    sim.value.unitsConsumed,
  )
}
