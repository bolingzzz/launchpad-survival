// Sample the Solana new-pools stream to estimate the current launch rate
// and per-launchpad mix. Samples new_pools page 1 every 60s, 6 times.
// Output: data/launch-rate.json
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)));
const KEY =
  process.env.COINGECKO_API_KEY ||
  readFileSync(join(homedir(), ".coingecko", "credentials"), "utf8")
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.startsWith("COINGECKO_API_KEY="))
    ?.split("=", 2)[1];

const BASE = "https://pro-api.coingecko.com/api/v3";
async function cg(path, tries = 0) {
  const res = await fetch(BASE + path, { headers: { "x-cg-pro-api-key": KEY } });
  if ((res.status === 429 || res.status >= 500) && tries < 8) {
    await sleep(3000 * 2 ** tries + Math.random() * 1000);
    return cg(path, tries + 1);
  }
  if (!res.ok) throw new Error(`HTTP ${res.status} on ${path}`);
  return res.json();
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const samples = [];
for (let i = 0; i < 6; i++) {
  const at = new Date().toISOString();
  const d = await cg("/onchain/networks/solana/new_pools?page=1");
  const rows = d.data || [];
  const dexMix = {};
  let newest = null;
  for (const r of rows) {
    const dex = r.relationships?.dex?.data?.id || "?";
    dexMix[dex] = (dexMix[dex] || 0) + 1;
    const c = r.attributes.pool_created_at;
    if (!newest || c > newest) newest = c;
  }
  samples.push({ at, n: rows.length, newest, dexMix });
  console.log(i, at, "n=" + rows.length, "newest=" + newest, JSON.stringify(dexMix));
  if (i < 5) await sleep(60000);
}
// Launches between first and last sample: count pools in the last sample newer than first sample's newest.
const firstNewest = samples[0].newest;
const last = await cg("/onchain/networks/solana/new_pools?page=1");
let extra = 0;
let page = 1;
const seen = new Set();
while (page <= 10) {
  const d = page === 1 ? last : await cg(`/onchain/networks/solana/new_pools?page=${page}`);
  let stop = false;
  for (const r of d.data || []) {
    if (r.attributes.pool_created_at <= firstNewest) {
      stop = true;
      break;
    }
    if (!seen.has(r.id)) {
      seen.add(r.id);
      extra++;
    }
  }
  if (stop) break;
  page++;
}
const spanMin = (new Date(samples[5].at) - new Date(samples[0].at)) / 60000;
const perDay = Math.round((extra / spanMin) * 1440);
const out = { samples, window: { from: samples[0].at, to: samples[5].at, spanMin, newPoolsInWindow: extra, estLaunchesPerDay: perDay } };
writeFileSync(join(ROOT, "data", "launch-rate.json"), JSON.stringify(out, null, 2));
console.log("est launches/day:", perDay, "in", spanMin.toFixed(1), "min window,", extra, "new pools");
