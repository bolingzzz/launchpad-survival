# Launchpad Survival Study — notes

Methods, decisions, and limits. Read this before reusing a number.

## Question

For each Solana launchpad, how many launched tokens still have real liquidity
after 7 and 30 days? The listing's own idea #1, “Launchpad survival study”.

## What the API actually gives (probed 2026-12-05)

- `GET /onchain/networks/solana/dexes` returns 40 DEXes. The launchpads used:
  `pump-fun`, `pumpswap`, `raydium-launchlab`, `meteora-dbc`, `letsbonk-fun`,
  `bags-fm`, `moonshot`, `moonit`, `boop-fun`, `heaven`, `daos-fun`,
  `wavebreak`, `token-mill`.
- `GET /onchain/networks/solana/dexes/{dex}/pools?page=N` returns **20 pools per
  page**, ordered by recent activity (median h24 volume falls steeply with page
  number: Pump.fun p1 ~$134k, p50 ~$10.5k, p200 ~$863). It is **not** ordered by
  reserve or by creation date.
- Listing sizes (pages × 20 at fetch time): Pump.fun 15,033 (~300k pools),
  PumpSwap 2,207, Meteora DBC 720, Raydium LaunchLab 192, letsbonk.fun 83,
  Bags.fm 53, Moonshot 10, Moonit 6, Boop.fun 1, Heaven / Daos.fun / Wavebreak /
  Token Mill ~1 each. **Total fetched: 253,755 unique pools** (after dedupe by
  pool address — see below), **250,384 tokens**.
- `new_pools` only covers the last few minutes (~20 pools/minute across
  Solana). It is a launch-rate sampler, not a cohort source. The 5-minute
  sample on 2026-12-05 13:00 UTC found 164 new pools → **~46,498 new Solana
  pools/day** (pump-fun 84%, pumpswap 8%, meteora-damm-v2 5%, the rest ~3%).
- Every pool carries `pool_created_at`, `reserve_in_usd`, `fdv_usd`,
  `volume_usd.h24`, `transactions.h24` (buys/sells/buyers/sellers), and its
  base-token mint in `relationships`. That is everything the study needs — no
  OHLCV calls were required.
- **Rate limit is real.** The Analyst plan advertises 500 calls/minute, but
  the API returned HTTP 429 intermittently at ~200–250 calls/minute from this
  VM (possibly a shared-egress-IP limit). `fetch.mjs` retries 429s/5xx/network
  errors with capped exponential backoff (max 8 attempts, 32s cap); the main
  fetch took ~46 minutes (12 workers), plus a resume after one dropped
  connection. The launch-rate sampler died on a 429 mid-run and was re-run
  with retry logic — the completed run is the one quoted above.

## The listing moves while you fetch it (dedupe)

The listing is a live activity ranking, so a pool can move between pages while
a ~1-hour fetch runs. Pump.fun returned 301,238 pool rows for 205,527 unique
pool addresses — the same pool appearing on two different pages fetched
minutes apart. `analyze.mjs` dedupes by pool address, so re-fetched pages are
harmless. All counts in this study are unique pools / unique tokens, never raw
rows.

## The key finding about the listing: a ~7-day window

The per-day age distribution of listed Pump.fun tokens shows the listing keeps
nearly every pool for about a week, then evicts dead ones:

| Launched | Listed | Still trading |
| --- | --- | --- |
| Dec 4 (1 day) | 33,703 | 65.3% |
| Dec 3 (2 days) | 28,150 | 6.8% |
| Dec 2 (3 days) | 25,554 | 2.4% |
| Dec 1 (4 days) | 26,189 | 1.5% |
| Nov 30 (5 days) | 23,676 | 1.2% |
| Nov 29 (6 days) | 21,236 | 0.8% |
| Nov 28 (7 days) | 14,520 | 0.8% |
| Nov 27 (8 days) | 1,922 | 6.6% |
| Nov 26 | 1,272 | 15.3% |
| Nov 5 (30 days) | 136 | 23.5% |
| Sep 5 (90 days) | 18 | 16.7% |

The count collapses 86% across one day (Nov 28 → Nov 27) while launch volume
was similar — that is eviction, not a launch drought. The same cliff appears
for LaunchLab, Meteora DBC, and the small launchpads. The residue that remains
past the window is selected: its still-trading rate (15–30%) is far above the
~1% of a complete 7-day cohort, because the dead ones are the ones evicted.

**Consequences, built into the dashboard:**

- Day 1, 2 and 7 cohorts are (nearly) complete, so their rates are close to
  true survival rates for listed tokens. Day 1 includes launch-day trades
  (the 24h volume window overlaps the launch for tokens created late on
  Dec 4), so **day 2 is the first clean read**.
- Day 30 and 90 are the still-listed residue. Only 0.6% of the tokens launched
  in the 30-day window are still listed at all (696 of ~113,502), and 0.1% at
  90 days (159). A “survival rate” on that residue (30% at 30 days) is survivor
  bias. The honest 30-day number is the disappearance itself.

## Population and the denominator problem

The study population is **every pool GeckoTerminal lists for each launchpad DEX
at fetch time** — a well-defined, reproducible population, not a sample. The
catch, stated in the dashboard and README:

- The listing is activity-ranked and bounded. Pump.fun has launched millions of
  tokens; ~300,000 pools are listed. A token that never attracted a single
  trade may never appear, so it is missing from both numerator and denominator.
- **Therefore every survival rate here is an upper bound on true survival.**
  The cross-launchpad ranking uses the same listing rule for all launchpads,
  so the ranking is the informative part; absolute percentages overstate how
  often a random launch survives.
- Launch volume varies day to day, so cohorts differ in size before survival
  is counted. Each cohort shows its own N; the chart compares rates, not counts.
- The 30-day “still listed” denominator (~113,502 = 3 × 37,834) assumes launch
  volume was similar 30 days ago to Dec 4. If launches were fewer then, the
  0.6% is understated; if more, overstated. It is an order-of-magnitude
  statement (under 1%), not a precise rate.

## Unit of analysis: the token, not the pool

Pools are aggregated to tokens by mint address. A token can have several pools
(one per DEX, or SOL + USDC pairs on one DEX); its h24 volume is summed, its
reserve is the largest pool's, its creation date is the earliest pool's. For
Pump.fun, a token's bonding-curve pool and its PumpSwap pool are combined the
same way, and the token counts as **graduated** if it has any PumpSwap pool.

## Definitions

- **Still trading**: h24 volume > $0 (at least one trade in the last 24h).
- **Real liquidity**: reserve_in_usd ≥ $1,000 for AMM launchpads. For
  bonding-curve launchpads (Pump.fun, Meteora DBC) the API reserve figure is
  unreliable — a live pool with $57k h24 volume reported reserve $0.00, while
  dead pools on deep pages reported ~$1,400 — so the test is fdv_usd ≥ $10,000
  instead. This is a size test, not a liquidity test, and the dashboard says
  so. The two tests are **not comparable across launchpad kinds**: AMM pools
  are seeded with reserves at creation and keep them after trading stops
  (LaunchLab: 68–90% “liquid” at every age; letsbonk: ~100%), while only
  ~6% of Pump.fun tokens ever reach $10k fdv.
- **Flatlined**: h24 volume = $0.
- **Cohorts**: 2026-12-04 (1 day), 2026-12-03 (2 days), 2026-11-28–30
  (7 days), 2026-11-04–06 (30 days, residue), 2026-09-04–06 (90 days,
  residue). The 1- and 2-day cohorts are single days because the listing is
  complete there and the launch-spike vs post-launch distinction matters; the
  7-day cohort is a 3-day window so small launchpads have readable Ns.

## Results (from data/cohorts.json)

- **Pooled**: 1 day 65.4% (n=37,834, includes launch-day trades); **2 days
  7.5% (n=31,808)**; **7 days 1.3% (n=69,190)**; 30-day residue 29.9%
  (n=696); 90-day residue 25.8% (n=159).
- **Best / worst at 2 days** (n≥30): Pump.fun 7.8% (n=29,914); Meteora DBC
  1.7% (n=1,271). LaunchLab 4.8%, letsbonk 6.7%, Bags 2.0%.
- **Moonshot is tentatively different**: 20% still trading at 2 days (n=10)
  and 6.1% at 7 days (n=33) — consistently above the big launchpads, but the
  Ns are small; treat as a lead, not a finding.
- **Pump.fun graduation**: 7.1% at 2 days, **8.7% at 7 days** (n=64,309; of
  graduates 5.2% still trade), 38.8% at 30 days on the residue (n=645; of
  graduates 39.2% still trade).
- **letsbonk Dec 2 spike (unexplained)**: 808 letsbonk tokens were created on
  Dec 2, vs ~45/day on neighbouring days. It affects no cohort (no cohort
  window includes Dec 2) and is flagged here rather than explained.

## What was checked

- **Determinism**: re-running `analyze.mjs` on the same `data/` reproduces
  `cohorts.json` byte-for-byte (verified by diff).
- **Graduation matching — corrected**: only **8.1%** of PumpSwap pools
  (2,565 of 31,839) still have a matching Pump.fun pool in the listing. An
  earlier draft read this as “PumpSwap is almost entirely graduates” — that
  was wrong. The correct reading is the opposite direction: a graduated
  token's bonding-curve pool leaves the Pump.fun listing once the curve
  closes, so most graduates are invisible to the overlap check. The
  per-cohort graduation rate (matched within the cohort, 8.7% at 7 days) is
  computed differently and stands; the 8.1% overlap is a listing artefact,
  not a claim about PumpSwap's composition.
- **Reserve sanity**: per-DEX reserve distributions were inspected before
  choosing the liquidity test (see Definitions). The bonding-curve reserve
  anomaly is the reason for the fdv test.
- **Ordering**: median h24 volume by page confirmed the listing is
  activity-ranked (p1 $134k → p200 $863 for Pump.fun), which is the basis for
  the upper-bound caveat.
- **Age distribution**: the daily listed/alive counts (table above) are what
  proved the ~7-day window and forced the cohort redesign — the original
  1/7/30/90-day curve was non-monotonic (1.6% at 7 days, 30% at 30 days)
  because the 30-day cohort was residue. The redesign is the honest version.
- **Dashboard**: rendered headless in Chromium and screenshotted; the chart,
  daily chart, table, graduation panel, and top-survivor links were inspected
  visually, including the “Real liquidity” toggle state. The page makes no
  network calls (verified: no fetch/XHR in app.js; data is baked into
  data.js).

## Decisions and their reasons

- **Full listing, not a sample.** ~18k calls is within the Analyst quota and
  the fetch runs unattended; exact counts beat sampled ones for a study whose
  point is counting.
- **Cohorts redesigned around the listing window** (1 / 2 / 7 days as the
  comparable curve; 30 / 90 days as residue counts) instead of publishing the
  non-monotonic 1/7/30/90 curve, which would have misled readers.
- **Upper-bound framing instead of a modelled “true” rate.** A launch-rate
  estimate (from `new_pools`) could scale the denominators, but the launch rate
  30 days ago is unknown and the estimate would rest on an unverifiable
  stability assumption. The launch rate is shown as context, not used to adjust
  the rates — except for the order-of-magnitude “still listed” share, which is
  labelled as such.
- **Small launchpads kept, flagged.** Heaven, Daos.fun, Wavebreak, Token Mill
  have ~20 listed pools each; they appear in the “Other small launchpads” row
  rather than as separate lines, so a 1-token difference does not look like a
  finding.
- **No price prediction, no token recommendations.** The top-survivor list is
  volume-ranked and labelled “volume is not quality”.

## Reproduce

```bash
cp .env.example .env   # COINGECKO_API_KEY=...
node fetch.mjs         # ~18k calls; resumes from data/progress-*.json
node sample-rate.mjs   # 5-minute new_pools sample -> data/launch-rate.json
node analyze.mjs       # -> data/cohorts.json, docs/data.js
```

Key: CoinGecko Pro API, Analyst plan, header `x-cg-pro-api-key`. Never commit
`.env`. Never put the key in the dashboard.
