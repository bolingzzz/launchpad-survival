// Launchpad survival study — data fetcher.
// Fetches every listed pool for each Solana launchpad DEX from the CoinGecko
// onchain API (Pro / Analyst plan) and writes compact JSONL per DEX.
// Key: COINGECKO_API_KEY env, or ~/.coingecko/credentials (COINGECKO_API_KEY=...).
// Never print the key. Never commit .env. Run: node fetch.mjs
import { createWriteStream, existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)));
const DATA = join(ROOT, "data");
mkdirSync(DATA, { recursive: true });

const KEY =
  process.env.COINGECKO_API_KEY ||
  readFileSync(join(homedir(), ".coingecko", "credentials"), "utf8")
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.startsWith("COINGECKO_API_KEY="))
    ?.split("=", 2)[1];
if (!KEY) {
  console.error("No CoinGecko API key: set COINGECKO_API_KEY or ~/.coingecko/credentials");
  process.exit(1);
}

const BASE = "https://pro-api.coingecko.com/api/v3";

// Solana launchpad DEX ids (from /onchain/networks/solana/dexes), with family grouping.
export const DEXES = [
  { id: "pump-fun", family: "pumpfun", kind: "bonding-curve" },
  { id: "pumpswap", family: "pumpfun", kind: "amm" },
  { id: "raydium-launchlab", family: "launchlab", kind: "amm" },
  { id: "meteora-dbc", family: "meteora-dbc", kind: "bonding-curve" },
  { id: "letsbonk-fun", family: "letsbonk", kind: "amm" },
  { id: "bags-fm", family: "bags", kind: "amm" },
  { id: "moonshot", family: "moonshot", kind: "amm" },
  { id: "moonit", family: "moonit", kind: "amm" },
  { id: "boop-fun", family: "boop", kind: "amm" },
  { id: "heaven", family: "heaven", kind: "amm" },
  { id: "daos-fun", family: "daos", kind: "amm" },
  { id: "wavebreak", family: "wavebreak", kind: "amm" },
  { id: "token-mill", family: "token-mill", kind: "amm" },
];

// ---- rate-limited fetch (Analyst plan: 500 req/min) ----
const MIN_INTERVAL_MS = 170; // ~5.9 req/s sustained
let lastStart = 0;
async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
async function cg(path) {
  // Single retry loop: 429 / 5xx / network errors / truncated bodies retry
  // with capped exponential backoff; other HTTP errors fail immediately.
  let delay = 2000;
  for (let attempt = 0; ; attempt++) {
    const now = Date.now();
    const wait = MIN_INTERVAL_MS - (now - lastStart);
    if (wait > 0) await sleep(wait);
    lastStart = Date.now();
    try {
      const res = await fetch(BASE + path, { headers: { "x-cg-pro-api-key": KEY } });
      if (res.ok) return await res.json();
      if (res.status === 429 || res.status >= 500)
        throw Object.assign(new Error(`HTTP ${res.status} on ${path}`), { retryable: true });
      throw Object.assign(new Error(`HTTP ${res.status} on ${path}`), { retryable: false });
    } catch (e) {
      const retryable = e.retryable !== false; // network/parse errors have no flag -> retryable
      if (!retryable || attempt >= 8) throw e;
      await sleep(delay + Math.random() * 500);
      delay = Math.min(delay * 2, 32000);
    }
  }
}

// Compact pool record — only the fields the analysis needs.
function compact(pool) {
  const a = pool.attributes;
  const t = a.transactions?.h24 || {};
  return {
    p: pool.id.replace("solana_", ""), // pool address
    m: pool.relationships?.base_token?.data?.id?.replace("solana_", "") || "", // base mint
    n: a.name || "",
    c: a.pool_created_at || "",
    r: a.reserve_in_usd == null ? null : +a.reserve_in_usd, // reserve USD
    f: a.fdv_usd == null ? null : +a.fdv_usd,
    mc: a.market_cap_usd == null ? null : +a.market_cap_usd,
    v: +(a.volume_usd?.h24 || 0), // h24 volume USD
    tx: (t.buys || 0) + (t.sells || 0), // h24 trades
    pc: a.price_change_percentage?.h24 == null ? null : +a.price_change_percentage.h24,
  };
}

async function fetchDex(dex) {
  const outPath = join(DATA, `pools-${dex.id}.jsonl`);
  const progPath = join(DATA, `progress-${dex.id}.json`);
  let done = new Set();
  if (existsSync(progPath)) {
    try {
      done = new Set(JSON.parse(readFileSync(progPath, "utf8")));
    } catch {}
  }
  // Discover the last page by probing upward from the largest known page.
  // Pages are 20 pools; an empty page means past the end.
  async function pageCount(page) {
    const d = await cg(`/onchain/networks/solana/dexes/${dex.id}/pools?page=${page}`);
    return (d.data || []).length;
  }
  let hi = 1;
  // exponential search for an empty page
  while ((await pageCount(hi)) > 0) {
    hi *= 2;
    if (hi > 20000) break;
  }
  let lo = Math.floor(hi / 2);
  while (lo < hi) {
    const mid = Math.floor((lo + hi + 1) / 2);
    if ((await pageCount(mid)) > 0) lo = mid;
    else hi = mid - 1;
  }
  const lastPage = lo;
  console.log(`[${dex.id}] last page ${lastPage} (~${lastPage * 20} pools), ${done.size} pages already saved`);
  const out = createWriteStream(outPath, { flags: "a" });
  let fetched = 0;
  const queue = [];
  for (let p = 1; p <= lastPage; p++) if (!done.has(p)) queue.push(p);
  // 6 concurrent workers over the page queue
  let idx = 0;
  async function worker() {
    while (idx < queue.length) {
      const p = queue[idx++];
      const d = await cg(`/onchain/networks/solana/dexes/${dex.id}/pools?page=${p}`);
      for (const pool of d.data || []) out.write(JSON.stringify(compact(pool)) + "\n");
      done.add(p);
      fetched++;
      if (fetched % 50 === 0) {
        writeFileSync(progPath, JSON.stringify([...done]));
        console.log(`[${dex.id}] ${fetched}/${queue.length} new pages, last saved p${p}`);
      }
    }
  }
  await Promise.all(Array.from({ length: 12 }, worker));
  out.end();
  writeFileSync(progPath, JSON.stringify([...done]));
  console.log(`[${dex.id}] DONE: ${lastPage} pages, ${done.size} saved`);
}

async function main() {
  const only = process.argv[2]; // optional single dex id
  for (const dex of DEXES) {
    if (only && dex.id !== only) continue;
    await fetchDex(dex);
  }
  // Context: SOL price + a new_pools snapshot for the launch-rate estimate.
  const sol = await cg("/simple/price?ids=solana&vs_currencies=usd&include_24hr_change=true");
  writeFileSync(join(DATA, "context.json"), JSON.stringify({ fetched_at: new Date().toISOString(), sol }, null, 2));
  console.log("SOL context:", JSON.stringify(sol));
  console.log("ALL DONE");
}
main().catch((e) => {
  console.error("FATAL", e);
  process.exit(1);
});
