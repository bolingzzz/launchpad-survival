# Launchpad Survival Study

For every token launched on a Solana launchpad, how many are still trading
after 2 days, 7 days — and how many are even still listed after 30 days? This
dashboard counts every pool GeckoTerminal lists for each launchpad, buckets the
tokens by launch date, and reports survival — no samples in the headline
numbers.

Built for the **Superteam Long Tail** hackathon (CoinGecko), track
**Analytics, Data & Media**. Submitted by
[@bbbboling](https://superteam.fun/earn/t/bbbboling).

## The answer in one line

> Most Solana tokens die in 48 hours. **7.5%** still trade 2 days after launch
> (n=31,808); **1.3%** after 7 days (n=69,190). A month later only **0.6%**
> are still listed at all (n=696 of ~113,502 launched).

- **Best launchpad at 2 days: Pump.fun** (7.8%, n=29,914);
  **worst: Meteora DBC** (1.7%, n=1,271).
- **Pump.fun graduation:** 8.7% of Pump.fun tokens launched 7 days ago
  graduated to PumpSwap (n=64,309); of the graduates, 5.2% still traded.
  At 30 days the still-listed residue is 38.8% graduated — but that is the
  residue, not all launches (see the caveat).
- **Scale:** roughly 46,498 new Solana pools appear every day (5-minute
  sample, Dec 5); the launchpads studied listed 37,834 tokens launched on
  Dec 4 alone.

![Survival curve](screenshots/1-curve.png)
![Survival table](screenshots/2-table.png)
![Graduation](screenshots/3-graduation.png)

## What it is

A static dashboard (`docs/`, no network calls) built from a full fetch of
the CoinGecko onchain API:

- **253,755 pools** listed across 13 Solana launchpad DEXes, aggregated
  to **250,384 tokens** by mint address.
- **Cohorts**: launched 2026-12-04 (1 day), 2026-12-03 (2 days),
  2026-11-28–30 (7 days), 2026-11-04–06 (30 days, residue only),
  2026-09-04–06 (90 days, residue only). Data fetched 2026-12-05 (UTC).
- **Still trading** = at least one trade in the last 24 hours.
- **Real liquidity** = $1,000+ pooled reserve for AMM launchpads; for
  bonding-curve launchpads (Pump.fun, Meteora DBC) the API's reserve figure is
  unreliable, so the test is fully-diluted value of $10,000+ instead. The two
  tests are not comparable across launchpad kinds — see the caveat.
- **Graduated** = a Pump.fun token with a PumpSwap pool, matched by mint address.

### The honest caveat (read this before quoting a number)

**The listing is a ~7-day window.** GeckoTerminal's per-DEX listing is
activity-ranked and bounded (Pump.fun lists ~300,000 of the millions of pools
ever created). It keeps nearly every pool for about a week, then evicts dead
ones to make room for new launches — listed tokens per launch day collapse
from 17,035 (Nov 28) to 2,423 (Nov 27). Two consequences:

1. **Day 1, 2 and 7 are (nearly) complete cohorts**, so their rates are close
   to true survival rates for listed tokens. Day 1 includes launch-day trades,
   so day 2 is the first clean read.
2. **Day 30 and 90 are the still-listed residue, not cohorts.** Only 0.6% of
   the tokens launched in the 30-day window are still listed at all. A
   “survival rate” computed on that residue (30% at 30 days) would be survivor
   bias — it describes the residue, not the launches. The honest 30-day number
   is the disappearance itself: 99.4% gone from the listing.

**The rates are also upper bounds on true survival.** A token that never
attracted a single trade may never appear in the listing at all, so it is
missing from both the numerator and the denominator. The comparison *between*
launchpads uses the same listing rule for all of them, so the ranking is the
informative part; the absolute percentages overstate how often a random launch
survives. Full discussion in `NOTES.md` and in the dashboard's Methodology
section.

## Run it

```bash
cp .env.example .env   # put your CoinGecko Pro API key in COINGECKO_API_KEY
node fetch.mjs         # fetch every listed pool per launchpad (~18k calls, ~1h)
node sample-rate.mjs   # 5-minute new_pools sample -> data/launch-rate.json
node analyze.mjs       # cohorts, survival, graduation -> docs/data.js
```

Then open `docs/index.html` in a browser (or serve `docs/` statically).
The dashboard makes no network calls; all data is baked into `docs/data.js`.

`data/cohort-tokens.jsonl.gz` is the token-level dataset behind the cohorts
(all tokens launched inside the cohort windows). `data/cohorts.json` is the
aggregated result. The full raw fetch (~76MB) is not in the repo;
`fetch.mjs` reproduces it with your own key.

## How CoinGecko API is used

All data comes from the CoinGecko Pro API (Analyst plan), onchain endpoints,
called at build time only — never from the browser, never with the key in the
page:

| Endpoint | What it powers |
| --- | --- |
| `GET /onchain/networks/solana/dexes` | The launchpad list (13 DEXes). |
| `GET /onchain/networks/solana/dexes/{dex}/pools?page=N` | Every listed pool per launchpad, paginated to the end. Each pool contributes `pool_created_at`, `reserve_in_usd`, `fdv_usd`, `volume_usd.h24`, `transactions.h24`, and its base-token mint. |
| `GET /onchain/networks/solana/new_pools` | The launch-rate sample (how many new Solana pools appear per day, and which launchpad they come from). |
| `GET /simple/price?ids=solana` | SOL price context. |

Attribution: “Data by CoinGecko API” appears in the dashboard header, footer,
and methodology section. The API key lives in `.env` (git-ignored) and is never
committed, never rendered, never sent to the browser.

## How Solana is used

Solana is not a label on this project — it is the entire subject:

- **The network**: every pool, token, and trade counted is on Solana
  (`networks/solana` in every call).
- **The launchpads are Solana programs**: Pump.fun's bonding curve, Raydium
  LaunchLab, Meteora's Dynamic Bonding Curve, letsbonk.fun, Bags.fm, Moonshot,
  Moonit, Boop.fun and the smaller launchpads are all Solana DEX programs; the
  study compares them head to head.
- **Tokens are identified by mint address** (`solana_<mint>`), and graduation
  (Pump.fun → PumpSwap) is matched by mint — the same token moving between two
  Solana programs.
- **Verification links**: every top-survivor token links to its Solscan page
  (`solscan.io/token/<mint>`), so any number in the table can be checked
  against the chain.
- **Payouts**: prizes are paid in USDC on Solana via Superteam Earn to the
  builder's Solana wallet.

## Files

```
fetch.mjs            # CoinGecko fetch (build time only)
analyze.mjs          # cohorts + survival + graduation -> docs/data.js
sample-rate.mjs      # launch-rate sampling (new_pools stream)
docs/                # the static site (GitHub Pages serves this folder) (index.html, app.css, app.js, data.js)
data/
  cohorts.json       # aggregated results
  cohort-tokens.jsonl.gz  # token-level cohort dataset
screenshots/         # dashboard screenshots
NOTES.md             # methods, decisions, limits, validation
```

## License

MIT — see `LICENSE`.
