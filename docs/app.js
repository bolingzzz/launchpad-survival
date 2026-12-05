// Launchpad Survival Study — dashboard renderer. Static page, no network.
// Reads window.LAUNCHPAD_DATA (written by ../analyze.mjs).
(function () {
  const D = window.LAUNCHPAD_DATA;
  if (!D) {
    document.body.innerHTML = "<p style='padding:40px'>Data not loaded (data.js missing).</p>";
    return;
  }
  const $ = (id) => document.getElementById(id);
  const COHORTS = [
    { id: "d1", label: "1 day", days: 1 },
    { id: "d2", label: "2 days", days: 2 },
    { id: "d7", label: "7 days", days: 7 },
  ];
  const TABLE_COHORTS = [
    ...COHORTS,
    { id: "d30", label: "30 days *", days: 30, residue: true },
    { id: "d90", label: "90 days *", days: 90, residue: true },
  ];
  const COLORS = {
    pumpfun: "#7c3aed",
    launchlab: "#059669",
    "meteora-dbc": "#dc2626",
    letsbonk: "#ea580c",
    bags: "#ca8a04",
    moonshot: "#2563eb",
    moonit: "#db2777",
    boop: "#0891b2",
    other: "#6b7280",
  };
  const fmt = (n) => (n == null ? "—" : n.toLocaleString("en-US"));
  const fmtUsd = (n) =>
    n == null ? "—" : n >= 1e6 ? "$" + (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? "$" + (n / 1e3).toFixed(1) + "k" : "$" + Math.round(n);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // Families worth charting: enough 7-day tokens to read a rate.
  const chartFams = Object.entries(D.families)
    .filter(([, v]) => v.cohorts.d7.n >= 30)
    .map(([id, v]) => ({ id, ...v }));

  // ---- hero stats ----
  const h = D.headlines;
  const stats = [
    { b: fmt(D.totalPools), s: "pools listed, all launchpads" },
    { b: fmt(h.launchedPerDay), s: "tokens launched on Dec 4 (launchpads studied)" },
    { b: (D.pooled.d2.alivePct ?? "—") + "%", s: `still trading 2 days after launch (n=${fmt(D.pooled.d2.n)})` },
    { b: (h.listed30dPct ?? "—") + "%", s: `still listed after 30 days (n=${fmt(D.pooled.d30.n)} of ~${fmt(h.launchedPerDay * 3)})` },
  ];
  $("stats").innerHTML = stats.map((x) => `<div class="stat"><b>${x.b}</b><span>${x.s}</span></div>`).join("");
  $("asof").textContent = `Data fetched ${D.fetchedAt} (UTC) from the CoinGecko onchain API. Day 1 = launched Dec 4; day 2 = Dec 3; day 7 = Nov 28–30; day 30 = Nov 4–6; day 90 = Sep 4–6.`;
  $("foot-asof").textContent = D.fetchedAt;
  $("listed30").textContent = `${fmt(D.pooled.d30.n)} (${h.listed30dPct}%)`;
  $("listed90").textContent = `${fmt(D.pooled.d90.n)} (${h.listed90dPct}%)`;

  // ---- survival curve (SVG): d1, d2, d7 only — the comparable cohorts ----
  let metric = "alivePct"; // or "liquidPct"
  function chartSeries() {
    return chartFams.map((f) => ({
      id: f.id,
      name: f.name,
      color: COLORS[f.id] || "#666",
      pts: COHORTS.map((c) => ({ x: c.days, y: f.cohorts[c.id][metric], n: f.cohorts[c.id].n })),
    }));
  }
  function renderChart() {
    const W = 920, H = 380, PL = 52, PR = 150, PT = 18, PB = 42;
    const xFor = (days) => PL + ((Math.log10(days) - 0) / (Math.log10(7) - 0)) * (W - PL - PR);
    const yFor = (pct) => PT + (1 - pct / 100) * (H - PT - PB);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Survival curve chart">`;
    [0, 25, 50, 75, 100].forEach((g) => {
      s += `<line x1="${PL}" y1="${yFor(g)}" x2="${W - PR}" y2="${yFor(g)}" stroke="#eeeaf3" stroke-width="1"/>`;
      s += `<text x="${PL - 8}" y="${yFor(g) + 4}" text-anchor="end" font-size="12" fill="#5b5566">${g}%</text>`;
    });
    COHORTS.forEach((c) => {
      s += `<text x="${xFor(c.days)}" y="${H - 12}" text-anchor="middle" font-size="12" fill="#5b5566">${c.label}</text>`;
    });
    for (const line of chartSeries()) {
      const pts = line.pts.filter((p) => p.y != null);
      if (pts.length < 2) continue;
      const d = pts.map((p, i) => `${i ? "L" : "M"}${xFor(p.x).toFixed(1)},${yFor(p.y).toFixed(1)}`).join(" ");
      s += `<path d="${d}" fill="none" stroke="${line.color}" stroke-width="2.5" stroke-linejoin="round"/>`;
      for (const p of pts) {
        s += `<circle cx="${xFor(p.x)}" cy="${yFor(p.y)}" r="4" fill="${line.color}"><title>${esc(line.name)} — ${p.y}% (n=${fmt(p.n)})</title></circle>`;
      }
    }
    s += "</svg>";
    s += `<div class="legend">${chartSeries().map((l) => `<span><i style="background:${l.color}"></i>${esc(l.name)}</span>`).join("")}</div>`;
    $("chart").innerHTML = s;
    $("chart-note").textContent =
      metric === "alivePct"
        ? "Metric: still trading — at least one trade in the last 24h. Day 1 includes launch-day trades, so day 2 is the first clean read: 7.5% pooled. By day 7 it is 1.3%."
        : "Metric: real liquidity — $1,000+ pooled reserve for AMM launchpads; $10,000+ fully-diluted value for bonding-curve launchpads (Pump.fun, Meteora DBC), where the API reserve figure is unreliable. Not comparable across launchpad kinds: AMM pools are seeded with reserves at creation and keep them after trading stops. See Methodology.";
  }
  renderChart();
  $("m-trading").addEventListener("click", () => {
    metric = "alivePct";
    $("m-trading").classList.add("on");
    $("m-liquid").classList.remove("on");
    renderChart();
  });
  $("m-liquid").addEventListener("click", () => {
    metric = "liquidPct";
    $("m-liquid").classList.add("on");
    $("m-trading").classList.remove("on");
    renderChart();
  });

  // ---- daily chart: tokens still listed by launch day (log scale) ----
  (function renderDaily() {
    const rows = (D.daily || []).filter((r) => r.date < "2026-12-05"); // Dec 5 is a partial day
    if (!rows.length) { $("daily-chart").innerHTML = "<p>No daily data.</p>"; return; }
    const W = 920, H = 340, PL = 60, PR = 20, PT = 20, PB = 40;
    const maxV = Math.max(...rows.map((r) => r.n));
    const logMin = 2, logMax = Math.ceil(Math.log10(maxV)); // 100 .. max
    const xFor = (i) => PL + (i / (rows.length - 1)) * (W - PL - PR);
    const yFor = (v) => PT + (1 - (Math.log10(Math.max(v, 100)) - logMin) / (logMax - logMin)) * (H - PT - PB);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Tokens still listed by launch day">`;
    for (let e = logMin; e <= logMax; e++) {
      const y = yFor(Math.pow(10, e));
      s += `<line x1="${PL}" y1="${y}" x2="${W - PR}" y2="${y}" stroke="#eeeaf3" stroke-width="1"/>`;
      s += `<text x="${PL - 8}" y="${y + 4}" text-anchor="end" font-size="12" fill="#5b5566">${(Math.pow(10, e)).toLocaleString("en-US")}</text>`;
    }
    // Area + line for listed
    const pts = rows.map((r, i) => `${xFor(i).toFixed(1)},${yFor(r.n).toFixed(1)}`);
    s += `<polygon points="${PL},${yFor(100)} ${pts.join(" ")} ${xFor(rows.length - 1).toFixed(1)},${yFor(100)}" fill="#7c3aed" opacity="0.08"/>`;
    s += `<polyline points="${pts.join(" ")}" fill="none" stroke="#7c3aed" stroke-width="2.5" stroke-linejoin="round"/>`;
    // Alive line (thin)
    const aPts = rows.map((r, i) => `${xFor(i).toFixed(1)},${yFor(Math.max(r.alive, 100)).toFixed(1)}`);
    s += `<polyline points="${aPts.join(" ")}" fill="none" stroke="#059669" stroke-width="2" stroke-linejoin="round"/>`;
    // Cliff annotation: Nov 27 -> Nov 28
    const i27 = rows.findIndex((r) => r.date === "2026-11-27");
    const i28 = rows.findIndex((r) => r.date === "2026-11-28");
    if (i27 >= 0 && i28 >= 0) {
      s += `<line x1="${xFor(i28)}" y1="${PT}" x2="${xFor(i28)}" y2="${H - PB}" stroke="#dc2626" stroke-width="1" stroke-dasharray="4 3"/>`;
      s += `<text x="${xFor(i28) + 6}" y="${PT + 16}" font-size="12" fill="#dc2626">Nov 28: ${fmt(rows[i28].n)} listed (was ${fmt(rows[i27].n)} on Nov 27)</text>`;
    }
    // X labels: every other day
    rows.forEach((r, i) => {
      if (i % 2 === 0) s += `<text x="${xFor(i)}" y="${H - 12}" text-anchor="middle" font-size="11" fill="#5b5566">${r.date.slice(5)}</text>`;
    });
    // End label: Dec 4 value
    const last = rows[rows.length - 1];
    s += `<text x="${xFor(rows.length - 1)}" y="${yFor(last.n) - 8}" text-anchor="end" font-size="12" fill="#7c3aed">Dec 4: ${fmt(last.n)}</text>`;
    s += "</svg>";
    s += `<div class="legend"><span><i style="background:#7c3aed"></i>Tokens still listed</span><span><i style="background:#059669"></i>Of those, still trading</span></div>`;
    $("daily-chart").innerHTML = s;
  })();

  // ---- table ----
  function pill(p) {
    if (p == null) return `<span class="pill na">—</span>`;
    const cls = p >= 10 ? "good" : p >= 2 ? "mid" : "bad";
    return `<span class="pill ${cls}">${p}%</span>`;
  }
  $("board").querySelector("tbody").innerHTML = Object.entries(D.families)
    .map(([id, f]) => {
      const cells = TABLE_COHORTS.map((c) => {
        const co = f.cohorts[c.id];
        const star = c.residue ? " *" : "";
        return `<td class="num"><span class="big">${co.alivePct == null ? "—" : co.alivePct + "%"}</span><br><span class="small">n=${fmt(co.n)}${star}</span></td>`;
      }).join("");
      const liq = f.cohorts.d30.liquidPct;
      return `<tr><td><b>${esc(f.name)}</b><br><span class="small">${f.kind === "amm" ? "AMM" : "Bonding curve"} &middot; ${fmt(f.totalTokens)} tokens listed</span></td>${cells}<td class="num">${pill(liq)}</td></tr>`;
    })
    .join("");

  // ---- graduation ----
  const g = D.families.pumpfun;
  if (g) {
    const gradCohorts = [
      { id: "d2", label: "2 days" },
      { id: "d7", label: "7 days" },
      { id: "d30", label: "30 days *", residue: true },
    ];
    const boxes = gradCohorts.map((c) => {
      const co = g.cohorts[c.id];
      return `<div class="grad-box"><h3>Launched ${c.label} ago${c.residue ? " (residue)" : ""}</h3>
        <div class="pct">${co.graduatedPct ?? "—"}%</div>
        <div class="bar"><i style="width:${co.graduatedPct || 0}%"></i></div>
        <p>${fmt(co.graduated)} of ${fmt(co.n)} tokens graduated to PumpSwap. Of the graduates,
        ${co.graduatedAlivePct ?? "—"}% still traded in the last 24h — graduation helps, but it is not survival.</p></div>`;
    }).join("");
    $("grad-body").innerHTML = `<div class="grad-grid">${boxes}</div>
      <p class="note">Graduation is matched by token mint address between the Pump.fun bonding-curve
      pools and the PumpSwap pools. A token counts as graduated if it has any PumpSwap pool.
      Only 8.1% of PumpSwap pools still have a matching Pump.fun pool in the listing — most
      graduates' bonding-curve pools are gone from the listing once the curve closes, so the
      30-day box is measured on the still-listed residue, not on all launches.</p>`;
  } else {
    $("grad").style.display = "none";
  }

  // ---- top survivors (30d cohort, all families pooled, by 24h volume) ----
  const tops = [];
  for (const [id, f] of Object.entries(D.families)) {
    for (const t of f.cohorts.d30.top || []) tops.push({ ...t, fam: f.name });
  }
  tops.sort((a, b) => b.vol24 - a.vol24);
  const top10 = tops.slice(0, 10);
  $("tops").innerHTML = top10.length
    ? `<div class="top-list">${top10.map((t) => `<div class="top-row">
        <span><a href="https://solscan.io/token/${esc(t.mint)}" target="_blank" rel="noopener">${esc(t.name || t.mint.slice(0, 8))}</a>
        <small style="color:var(--muted)"> · ${esc(t.fam)}${t.graduated ? " · graduated" : ""}</small></span>
        <span class="v">${fmtUsd(t.vol24)} <small>24h vol</small></span></div>`).join("")}</div>`
    : "<p>No 30-day survivors with volume.</p>";

  // ---- launch rate ----
  if (D.launchRate) {
    const lr = D.launchRate;
    const mix = Object.entries(lr.dexMix || {}).sort((a, b) => b[1] - a[1]);
    const total = mix.reduce((a, [, v]) => a + v, 0) || 1;
    $("rate").innerHTML = `<p style="font-size:17px;margin:0 0 8px">Roughly <b>${fmt(lr.estLaunchesPerDay)}</b> new Solana pools per day
      (measured ${lr.spanMin.toFixed(0)}-minute window, ${lr.from.slice(0, 16).replace("T", " ")} UTC, all Solana DEXes).</p>
      <p class="lede">Share of new pools in the sample: ${mix.map(([k, v]) => `${k} ${Math.round((v / total) * 100)}%`).join(" · ")}.
      Cross-check: the launchpads studied listed ${fmt(h.launchedPerDay)} tokens launched on Dec 4 alone.
      Most launches never reach any listing — the survival rates above are measured on the pools that did.</p>`;
  } else {
    $("rate").innerHTML = "<p>Launch-rate sampling did not complete (API rate limit); see Methodology.</p>";
  }

  // ---- methodology ----
  const totalTokens = Object.values(D.families).reduce((a, f) => a + f.totalTokens, 0);
  $("how").innerHTML = `
    <h3>What was counted</h3>
    <p>Every pool the CoinGecko onchain API lists for 13 Solana launchpad DEXes, fetched ${D.fetchedAt}:
    ${fmt(D.totalPools)} pools in total, aggregated to ${fmt(totalTokens)} tokens by mint address
    (a token can have several pools; its volume is summed, its reserve is the largest pool's).
    Cohorts: launched 2026-12-04 (1 day), 2026-12-03 (2 days), 2026-11-28–30 (7 days),
    2026-11-04–06 (30 days, residue), 2026-09-04–06 (90 days, residue).</p>
    <h3>Definitions</h3>
    <ul>
      <li><b>Still trading</b> — at least one trade (buy or sell) in the last 24 hours, from the pool's
      <code>transactions.h24</code>.</li>
      <li><b>Real liquidity</b> — pooled reserve of $1,000+ (<code>reserve_in_usd</code>) for AMM launchpads.
      For bonding-curve launchpads (Pump.fun, Meteora DBC) the API's reserve figure is unreliable
      (live pools report 0, dead pools report ~$1,400), so the test is fully-diluted value of $10,000+
      instead. The two tests are not comparable across launchpad kinds.</li>
      <li><b>Graduated</b> — a Pump.fun token with a PumpSwap pool, matched by mint address.</li>
    </ul>
    <h3>The listing is a ~7-day window — this is the key limit</h3>
    <p>GeckoTerminal's per-DEX listing is activity-ranked and bounded (Pump.fun lists ~300,000 pools;
    after dedupe, 205,527 unique pools). It keeps nearly every pool for about a week, then evicts
    dead ones to make room for new launches. You can see it in “The listing forgets”: listed tokens
    per launch day collapse from 17,035 (Nov 28) to 2,423 (Nov 27) — an 86% drop across one day —
    even though launch volume was similar. Two consequences:</p>
    <ul>
      <li><b>Day 1, 2 and 7 are (nearly) complete cohorts.</b> Their rates are close to true survival
      rates for listed tokens. Day 1 includes launch-day trades (the 24h volume window overlaps the
      launch), so day 2 is the first clean read.</li>
      <li><b>Day 30 and 90 are the still-listed residue, not cohorts.</b> Only 0.6% of the tokens
      launched in the 30-day window are still listed at all, and 0.1% at 90 days. A “survival rate”
      computed on that residue (30% at 30 days, 26% at 90 days) would be survivor bias — it describes
      the residue, not the launches. The honest 30-day number is the disappearance itself: 99.4% gone
      from the listing.</li>
    </ul>
    <p><b>The rates are upper bounds on true survival.</b> A token that never attracted a single trade
    may never appear in the listing at all, so it is missing from both the numerator and the
    denominator. The comparison <i>between</i> launchpads uses the same listing rule for all of them,
    so the ranking is the informative part; the absolute percentages overstate how often a random
    launch survives. Launch volume also varies day to day — the table shows each cohort's own N.</p>
    <p><b>Graduation overlap.</b> Only 8.1% of PumpSwap pools still have a matching Pump.fun pool in
    the listing (2,565 of 31,839). That is not evidence PumpSwap is mostly non-graduates — a
    graduated token's bonding-curve pool leaves the listing once the curve closes. The per-cohort
    graduation rate is computed within each cohort and stands; the 30-day figure is on the residue.</p>
    <h3>Endpoints used (CoinGecko Pro API, Analyst plan)</h3>
    <ul>
      <li><code>GET /onchain/networks/solana/dexes</code> — the launchpad list.</li>
      <li><code>GET /onchain/networks/solana/dexes/{dex}/pools?page=N</code> — every listed pool per launchpad (paginated to the end).</li>
      <li><code>GET /onchain/networks/solana/new_pools</code> — the launch-rate sample.</li>
      <li><code>GET /simple/price?ids=solana</code> — SOL price context.</li>
    </ul>
    <p>All calls happen at build time in <code>fetch.mjs</code>; the dashboard ships static data and
    makes no network calls. The API key lives in <code>.env</code> (never committed) and is never in
    the page. Reproduce it with <code>node fetch.mjs &amp;&amp; node analyze.mjs</code> and your own key.</p>`;

  // ---- copy JSON / download CSV ----
  const exportObj = { fetchedAt: D.fetchedAt, totalPools: D.totalPools, pooled: D.pooled, headlines: D.headlines,
    families: Object.fromEntries(Object.entries(D.families).map(([id, f]) => [id, { name: f.name, kind: f.kind, totalTokens: f.totalTokens, cohorts: f.cohorts }])) };
  $("copyJson").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(JSON.stringify(exportObj, null, 2)); $("copyJson").textContent = "Copied"; setTimeout(() => { $("copyJson").textContent = "Copy JSON"; }, 1500); }
    catch { $("copyJson").textContent = "Copy failed"; }
  });
  $("dlCsv").addEventListener("click", () => {
    const rows = [["launchpad", "cohort", "n", "alive", "alive_pct", "liquid_pct"]];
    for (const [id, f] of Object.entries(D.families)) {
      for (const c of TABLE_COHORTS) {
        const co = f.cohorts[c.id];
        rows.push([f.name, c.label, co.n, co.alive, co.alivePct ?? "", co.liquidPct ?? ""]);
      }
    }
    const csv = rows.map((r) => r.join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "launchpad-survival.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  });
})();
