# Demo video — script & storyboard (≤3 min, target ~2:30)

**Do not record yet.** Numbers are filled from `data/cohorts.json` (final run
2026-12-05). Record a screen capture of the live dashboard with this
voiceover. No face cam needed; the dashboard is the visual throughout.

## 0:00–0:15 — Hook (dashboard hero, full screen)

**On screen:** dashboard hero, stats strip visible.
**Voiceover:**
> Every day, roughly 46,000 new tokens launch on Solana. Two days later, only
> 7.5% are still trading. A month later, 99.4% have vanished from the listing
> entirely. We counted every pool CoinGecko lists — not a sample.

## 0:15–0:50 — The survival curve (chart section)

**On screen:** scroll to the survival curve; hover the 2-day and 7-day points.
**Voiceover:**
> This is the survival curve: the share of tokens with at least one trade in
> the last 24 hours, by age. Day one looks healthy — 65% — but that includes
> launch-day trades. Day two is the first clean read, and it is already 7.5%.
> By day seven it is 1.3%. Pump.fun holds up best at two days, 7.8%; Meteora
> DBC is the worst, 1.7%.

## 0:50–1:20 — The listing forgets (daily chart + table)

**On screen:** "The listing forgets" chart; then the survival table.
**Voiceover:**
> Here is why day 30 is not on that curve. The listing keeps nearly every
> pool for about a week, then evicts the dead ones — the count collapses from
> 17,000 a day to 2,400 across a single day. After a month, only 696 of the
> 113,000 tokens launched are still listed at all. So the 30-day number is not
> a survival rate — it is a disappearance. The table shows the residue's own
> numbers, marked with an asterisk, so nobody mistakes them for a cohort.

## 1:20–1:50 — Graduation (Pump.fun → PumpSwap)

**On screen:** graduation panel; toggle “Real liquidity” on, then back.
**Voiceover:**
> Pump.fun has one filter before any of this: graduation. Only 8.7% of
> tokens launched seven days ago ever graduated to PumpSwap. Of the graduates,
> 5.2% still trade. Graduation helps — but it is not survival. And one
> warning on the liquidity toggle: it is not comparable across launchpads.
> AMM pools are seeded with reserves at creation and keep them after trading
> stops, so they look liquid when they are dead. The method is on the page.

## 1:50–2:20 — How it was built (methodology section)

**On screen:** methodology section; cut to a terminal showing `node fetch.mjs`
for 2 seconds (optional B-roll, no key visible).
**Voiceover:**
> Everything comes from the CoinGecko onchain API: every listed pool for 13
> Solana launchpads — 253,755 pools, 250,384 tokens — fetched at build time,
> so the page itself makes no network calls. And one honest caveat: these
> rates are upper bounds. A token that never attracted a single trade may never
> appear in the listing, so the ranking between launchpads is the finding —
> not the absolute percentages.

## 2:20–2:30 — Close (hero)

**On screen:** back to hero; overlay demo + repo links.
**Voiceover:**
> Launchpad Survival Study — live demo and source in the description. Data by
> CoinGecko API.

## Production notes

- Record at 1440×900, dashboard at 100% zoom, dark hero visible in the open.
- Keep the cursor still except for the hover moments (chart 2-day / 7-day
  points, liquidity toggle).
- No background music needed; if added, keep it low and instrumental.
- Captions: burn in the four headline numbers as text overlays at their
  moments (0:12, 0:40, 1:10, 2:10).
- Export ≤3 min, 1080p, upload unlisted to YouTube (or Loom) for the
  submission; the link goes in the Superteam Earn submission form.
