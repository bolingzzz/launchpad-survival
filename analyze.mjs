// Launchpad survival study — analysis.
// Reads data/pools-<dex>.jsonl (fetched by fetch.mjs), dedupes by pool address,
// aggregates to TOKENS (mint) per launchpad family, and computes survival by
// age cohort. Writes data/cohorts.json, data/cohort-tokens.jsonl.gz and
// docs/data.js. Run: node analyze.mjs
import { readFileSync, writeFileSync, existsSync, createReadStream } from "node:fs";
import { createGzip } from "node:zlib";
import { createInterface } from "node:readline";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)));
const DATA = join(ROOT, "data");
const FETCHED_AT = "2026-12-05"; // UTC date of the fetch

const COHORTS = [
  // The listing retains (nearly) all pools for ~7 days, then evicts most dead
  // ones (proven by the age distribution: listed tokens/day collapses at
  // Nov 27, 8 days before fetch). So:
  //  - d1/d2/d7 are (nearly) complete cohorts: rates are true survival rates.
  //    d1 includes launch-day trades (h24 window overlaps launch); d2 is the
  //    first clean post-launch read.
  //  - d30/d90 are RESIDUE ONLY: most tokens have vanished from the listing.
  //    Their alive% is survival among the residue, not survival of launches.
  //    The informative number there is N itself (how many are still listed).
  { id: "d1", label: "1 day", days: 1, from: "2026-12-04", to: "2026-12-04" },
  { id: "d2", label: "2 days", days: 2, from: "2026-12-03", to: "2026-12-03" },
  { id: "d7", label: "7 days", days: 7, from: "2026-11-28", to: "2026-11-30" },
  { id: "d30", label: "30 days", days: 30, from: "2026-11-04", to: "2026-11-06", residue: true },
  { id: "d90", label: "90 days", days: 90, from: "2026-09-04", to: "2026-09-06", residue: true },
];

// Launchpad families. kind decides the "real liquidity" test:
//  - amm: reserve_in_usd >= $1,000
//  - bonding-curve: reserve is unreliable in the API (0 for live pools, ~$1.4k
//    for dead ones), so size is tested on fdv_usd >= $10,000 instead.
const FAMILIES = [
  { id: "pumpfun", name: "Pump.fun", dexes: ["pump-fun", "pumpswap"], kind: "bonding-curve", gradDex: "pumpswap" },
  { id: "launchlab", name: "Raydium LaunchLab", dexes: ["raydium-launchlab"], kind: "amm" },
  { id: "meteora-dbc", name: "Meteora DBC", dexes: ["meteora-dbc"], kind: "bonding-curve" },
  { id: "letsbonk", name: "letsbonk.fun", dexes: ["letsbonk-fun"], kind: "amm" },
  { id: "bags", name: "Bags.fm", dexes: ["bags-fm"], kind: "amm" },
  { id: "moonshot", name: "Moonshot", dexes: ["moonshot"], kind: "amm" },
  { id: "moonit", name: "Moonit", dexes: ["moonit"], kind: "amm" },
  { id: "boop", name: "Boop.fun", dexes: ["boop-fun"], kind: "amm" },
  { id: "other", name: "Other small launchpads", dexes: ["heaven", "daos-fun", "wavebreak", "token-mill"], kind: "amm" },
];

const LIQ_RESERVE = 1000; // USD, AMM families
const LIQ_FDV = 10000; // USD, bonding-curve families

function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const usd = (n) => (n == null ? null : Math.round(n * 100) / 100);

async function loadDex(dexId) {
  const path = join(DATA, `pools-${dexId}.jsonl`);
  if (!existsSync(path)) return [];
  // Split on "\n" only. Node's readline also splits on U+2028/U+2029, which
  // can appear inside a token name (e.g. "$IBOOB\u2028 / SOL") and would
  // corrupt that record. readFileSync is fine: the largest file is ~64MB.
  const rows = [];
  const seen = new Set();
  let bad = 0;
  const text = readFileSync(path, "utf8");
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let r;
    try {
      r = JSON.parse(line);
    } catch {
      bad++; // truncated write from a killed/crashed fetch run; skip the line
      continue;
    }
    if (seen.has(r.p)) continue; // dedupe re-fetched pages
    seen.add(r.p);
    rows.push(r);
  }
  if (bad) console.log(`  ${dexId}: skipped ${bad} truncated line(s)`);
  return rows;
}

function cohortOf(created) {
  const d = (created || "").slice(0, 10);
  for (const c of COHORTS) if (d >= c.from && d <= c.to) return c.id;
  return null;
}

async function main() {
  const byDex = {};
  let totalPools = 0;
  for (const f of FAMILIES) {
    for (const dex of f.dexes) {
      const rows = await loadDex(dex);
      byDex[dex] = rows;
      totalPools += rows.length;
      console.log(`${dex}: ${rows.length} pools`);
    }
  }

  // Aggregate to tokens per family: mint -> { pools, created, vol, tx, reserve, fdv, name }
  const families = {};
  for (const f of FAMILIES) {
    const tokens = new Map();
    for (const dex of f.dexes) {
      for (const r of byDex[dex] || []) {
        if (!r.m) continue;
        let t = tokens.get(r.m);
        if (!t) {
          t = { mint: r.m, name: r.n, created: r.c, vol: 0, tx: 0, reserve: 0, fdv: 0, dexes: new Set(), graduated: false };
          tokens.set(r.m, t);
        }
        t.vol += r.v || 0;
        t.tx += r.tx || 0;
        t.reserve = Math.max(t.reserve, r.r || 0);
        t.fdv = Math.max(t.fdv, r.f || 0);
        t.dexes.add(dex);
        if (r.c && (!t.created || r.c < t.created)) {
          t.created = r.c;
          t.name = r.n;
        }
        if (f.gradDex && dex === f.gradDex) t.graduated = true;
      }
    }
    families[f.id] = { ...f, tokens: [...tokens.values()] };
    console.log(`${f.id}: ${tokens.size} tokens`);
  }

  // Per-family, per-cohort metrics
  const result = { fetchedAt: FETCHED_AT, totalPools, families: {}, launchRate: null, context: null };
  const cohortPoolRows = [];
  for (const f of FAMILIES) {
    const fam = families[f.id];
    const famOut = { name: f.name, kind: f.kind, totalTokens: fam.tokens.length, cohorts: {} };
    for (const c of COHORTS) {
      const rows = fam.tokens.filter((t) => cohortOf(t.created) === c.id);
      const n = rows.length;
      const alive = rows.filter((t) => t.vol > 0);
      const liquid = rows.filter((t) =>
        f.kind === "amm" ? t.reserve >= LIQ_RESERVE : t.fdv >= LIQ_FDV
      );
      const flat = rows.filter((t) => t.vol === 0);
      const grad = f.gradDex ? rows.filter((t) => t.graduated) : null;
      const gradAlive = grad ? grad.filter((t) => t.vol > 0) : null;
      const top = [...rows]
        .sort((a, b) => b.vol - a.vol)
        .slice(0, 5)
        .map((t) => ({
          name: t.name,
          mint: t.mint,
          created: t.created.slice(0, 10),
          vol24: usd(t.vol),
          reserve: usd(t.reserve),
          fdv: usd(t.fdv),
          graduated: !!t.graduated,
        }));
      famOut.cohorts[c.id] = {
        n,
        residue: !!c.residue,
        alive: alive.length,
        alivePct: pct(alive.length, n),
        liquid: liquid.length,
        liquidPct: pct(liquid.length, n),
        flatlinedPct: pct(flat.length, n),
        medianVol24: usd(median(rows.map((t) => t.vol))),
        medianReserve: usd(median(rows.map((t) => t.reserve))),
        medianFdv: usd(median(rows.map((t) => t.fdv))),
        graduated: grad ? grad.length : null,
        graduatedPct: grad ? pct(grad.length, n) : null,
        graduatedAlivePct: grad && grad.length ? pct(gradAlive.length, grad.length) : null,
        top,
      };
      for (const t of rows) {
        cohortPoolRows.push({ family: f.id, cohort: c.id, ...t, dexes: [...t.dexes] });
      }
    }
    result.families[f.id] = famOut;
  }

  // Graduation overlap check: what share of PumpSwap pools match a Pump.fun mint?
  const pumpfunMints = new Set((byDex["pump-fun"] || []).map((r) => r.m).filter(Boolean));
  const pumpswapRows = byDex["pumpswap"] || [];
  const overlap = pumpswapRows.filter((r) => r.m && pumpfunMints.has(r.m)).length;
  result.gradOverlap = {
    pumpswapPools: pumpswapRows.length,
    matchingPumpfunMint: overlap,
    pct: pumpswapRows.length ? Math.round((overlap / pumpswapRows.length) * 1000) / 10 : null,
  };
  console.log("grad overlap:", JSON.stringify(result.gradOverlap));
  result.pooled = {};
  for (const c of COHORTS) {
    const all = Object.values(families).flatMap((fam) => fam.tokens.filter((t) => cohortOf(t.created) === c.id));
    const alive = all.filter((t) => t.vol > 0);
    result.pooled[c.id] = { n: all.length, alive: alive.length, alivePct: pct(alive.length, all.length) };
  }

  // Launch-rate context
  try {
    const lr = JSON.parse(readFileSync(join(DATA, "launch-rate.json"), "utf8"));
    result.launchRate = lr.window;
    const mix = {};
    for (const s of lr.samples) for (const [k, v] of Object.entries(s.dexMix)) mix[k] = (mix[k] || 0) + v;
    result.launchRate.dexMix = mix;
  } catch {
    result.launchRate = null;
  }
  try {
    result.context = JSON.parse(readFileSync(join(DATA, "context.json"), "utf8"));
  } catch {}

  // Daily series (pooled, all families): listed tokens and still-trading tokens
  // by launch day, Nov 22 – Dec 5. Shows the ~7-day listing window directly.
  const daily = [];
  {
    const allTokens = Object.values(families).flatMap((fam) => fam.tokens);
    for (let day = 22; day <= 30; day++) {
      const date = `2026-11-${String(day).padStart(2, "0")}`;
      const rows = allTokens.filter((t) => (t.created || "").slice(0, 10) === date);
      daily.push({ date, n: rows.length, alive: rows.filter((t) => t.vol > 0).length });
    }
    for (let day = 1; day <= 5; day++) {
      const date = `2026-12-0${day}`;
      const rows = allTokens.filter((t) => (t.created || "").slice(0, 10) === date);
      daily.push({ date, n: rows.length, alive: rows.filter((t) => t.vol > 0).length });
    }
  }
  result.daily = daily;

  // Headlines
  const d2 = Object.entries(result.families)
    .filter(([, v]) => v.cohorts.d2.n >= 30)
    .map(([id, v]) => ({ id, name: v.name, n: v.cohorts.d2.n, alivePct: v.cohorts.d2.alivePct }));
  d2.sort((a, b) => b.alivePct - a.alivePct);
  // Day-1 launch estimate: the d1 cohort is (nearly) all of yesterday's launches
  // (inside the 7-day window, before eviction). Used as the denominator for
  // "still listed" / "still trading" vs launched at older ages.
  const launchedPerDay = result.pooled.d1.n;
  result.headlines = {
    best2d: d2[0] || null,
    worst2d: d2[d2.length - 1] || null,
    pooled2d: result.pooled.d2,
    pooled7d: result.pooled.d7,
    pooled1d: result.pooled.d1,
    launchedPerDay,
    // Still-listed share at 30d: residue N vs estimated launches in the window.
    listed30dPct: launchedPerDay ? Math.round((result.pooled.d30.n / (launchedPerDay * 3)) * 1000) / 10 : null,
    listed90dPct: launchedPerDay ? Math.round((result.pooled.d90.n / (launchedPerDay * 3)) * 1000) / 10 : null,
    pumpfunGrad7d: result.families.pumpfun?.cohorts.d7.graduatedPct ?? null,
    pumpfunGrad30d: result.families.pumpfun?.cohorts.d30.graduatedPct ?? null,
  };

  writeFileSync(join(DATA, "cohorts.json"), JSON.stringify(result, null, 2));

  // Token-level cohort dataset (gzipped) for the repo
  const gz = createGzip();
  const { createWriteStream } = await import("node:fs");
  await new Promise((resolve, reject) => {
    const out = createWriteStream(join(DATA, "cohort-tokens.jsonl.gz"));
    gz.pipe(out);
    for (const r of cohortPoolRows) gz.write(JSON.stringify(r) + "\n");
    gz.end();
    out.on("finish", resolve);
    out.on("error", reject);
  });

  // Dashboard data
  writeFileSync(join(ROOT, "docs", "data.js"), `window.LAUNCHPAD_DATA = ${JSON.stringify(result)};\n`);
  console.log("WROTE cohorts.json, cohort-tokens.jsonl.gz, docs/data.js");
  console.log("headlines:", JSON.stringify(result.headlines));
  console.log("pooled:", JSON.stringify(result.pooled));
}
main().catch((e) => {
  console.error("FATAL", e);
  process.exit(1);
});
