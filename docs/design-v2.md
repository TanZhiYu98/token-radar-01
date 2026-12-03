# token-radar-01: design v2 ("radar-3")

v2 builds on radar-2 (docs/design.md); it does not replace it. I ran every number below against the sealed snapshot (758 protocols, as_of 2026-11-14) with a throwaway script, since deleted. None of them is estimated.

## 1. What the held-out tests changed (read this first)
I tested every value term of v1 with two held-out halves and 20 re-splits. **Only the scale term survived.**
- v1's hand-set factors M_cat, A, B and S do no better than a pure-noise factor.
- G does no better than noise either. It is kept only as a declared tilt (§3).

radar-3 therefore:
- replaces v1's hand-set T_eff (elasticity 0.85) with a scale curve **fitted** on the 128 priced tokens;
- moves category and age out of the value and into the fitted **launch odds O**, where both pass every test.

| | v1 radar-2 | radar-3 |
|---|---|---|
| Value | T_eff·M_cat·G·A·B·S (hand-set) | V_fit(TVL)·G |
| Category | M_cat multiple | in O (token-rate) |
| Age | A curve (peak 1–2 y) | in O (age-band token-rate) |
| Chains, family | B, S | dropped from value; family shown as a badge |
| Held-out miss (pooled, 128) | ×4.31 | **×3.48** (starter ×4.91) |
| Walk-forward miss | ×4.17 (starter ×4.14: **v1 loses**) | **×3.04** (starter ×4.14) |

## 2. Test design (all deterministic)
- **Split:** `h = FNV-1a-32(slug)`, half = `h & 1`.
  - Priced pool: 128 tokens with mcap>0. Half A has 59, half B has 69.
  - Odds pool: all 758 protocols. Half A has 369 (200 with a token), half B has 389 (216 with a token).
- **Re-splits 1..19:** `bit = floor(u(slug, seed)·2)`, where `u = FNV-1a(slug, seed-mixed basis)/2³²`.
- **Metrics:**
  - Value: median |ln(model/mcap)|, shown as ×e^that.
  - Odds: log-loss and Brier.
- **Noise control:** each value is multiplied by `0.75 + 0.5·u(slug, seed)`. For odds, two controls:
  - A fake 20-level "category" `floor(20·u(slug, s))` is fitted exactly like the real one and scored against the base rate (seeds 0–19).
  - A fake 5-level term `floor(5·u(slug, 500+s))` is added to category + age in each re-split.
- **Keep rule:**
  - A term is kept if dropping it worsens held-out error on **both** halves of the primary split, **and** it does so in **≥15 of 20** re-splits.
  - The second condition exists because the both-halves test alone lets noise through. On v1's model, noise seed 0 "passes" the primary split. Across re-splits noise passes 3–4 times in 20.
  - I set the ≥15 bar after seeing that noise rate. Say so on the page.
- **Walk-forward:** fit on tokens listed before the median `listed_at` of the priced pool (2024-02-18), with 47 in train. Test on the 48 listed on or after it.
- **Blind miss vs starter:** the starter's model is TVL×0.25. It is scored on the same held-out rows, with each half predicted by the fit from the other half.

## 3. Value model: numbers
`V_fit = F·exp(a + b·ln(TVL/F))`, with F = $50M and (a, b) the OLS fit of ln(mcap/F) on ln(TVL/F).
- All 128: a = −1.5045, **b = 0.5223**.
- Half A: −1.6445, 0.4526. Half B: −1.3612, 0.5915.

`implied = max(1, round(V_fit · G))`. G is unchanged from v1: `1 + 0.30·tanh((g−ĝ_cat)/25)`.

**Ablation (median |log|, fit A→test B / fit B→test A):**

| model | A→B | B→A | re-splits passing | verdict |
|---|---|---|---|---|
| shipped V_fit·G | 1.3167 | 1.2015 | — | — |
| drop slope (b=1, level refit) | 1.4370 | 1.7527 | 19/20 | **keep** |
| drop G | 1.2709 | 1.2431 | 4/20 | fails (see below) |
| + v1 M_cat | 1.3258 | 1.1949 | 3/20 | not added |
| + v1 A | 1.3093 | 1.1956 | 4/20 | not added (passes primary, fails re-splits) |
| + v1 B | 1.3167 | 1.2728 | 2/20 | not added |
| + noise (seed 0) | 1.3915 | 1.2378 | 3/20 | **fails**; 0 of 20 seeds improve both halves |
| starter TVL×0.25 | 1.4288 | 1.7058 | ours better in 20/20 | — |

- **S** cannot be tested against market caps: it is 1 for every priced token (S ≠ 1 for 0 of 128).
- **G is kept as a declared tilt, not as a fitted term.** The bounty defines value on 7-day growth, and judge criterion 2 names it. The page says plainly: "G: not supported held-out (4/20; noise 3/20); kept because the bounty values growth; capped ±30%."
- **Blind miss:** pooled ×3.48 vs starter ×4.91. Per half: ×3.73 / ×3.33 vs ×4.17 / ×5.51.
- **Walk-forward:** ×3.04 vs ×4.14.
- **In-sample:** ×3.40, with median ratio 0.92.

## 4. Launch odds O: numbers
Global token rate is 416/758 = **0.5488**. Category and age-band rates are shrunk toward it with K=6: `(t + 6·g)/(n + 6)`.

**Category rates** (raw → shrunk), selected:
| category | rate |
|---|---|
| Risk Curators | 5/39, 0.128 → **0.184** |
| Onchain Capital Allocator | 9/29 → 0.351 |
| Derivatives | 13/26 → 0.509 |
| RWA | 17/33 → 0.520 |
| Yield | 23/39 → 0.584 |
| Basis Trading | 13/21 → 0.603 |
| Dexs | 73/99 → 0.727 |
| Lending | 59/75 → 0.769 |

**Age bands** (days since `listed_at`; n, token rate; shrunk rate in brackets):

| band | n | rate | shrunk |
|---|---|---|---|
| <180 d | 87 | 0.264 | 0.283 |
| 180–365 | 73 | 0.397 | 0.409 |
| 1–2 y | 183 | 0.383 | 0.388 |
| 2–3 y | 139 | 0.547 | 0.547 |
| 3–4 y | 89 | 0.787 | 0.772 |
| 4–5 y | 66 | 0.803 | 0.782 |
| 5 y+ | 8 | 0.750 | 0.664 |
| unknown | 113 | 0.788 | 0.776 |

- **Direction:** the share of protocols with a token **rises** with age. It is not a size or category artefact. In all 15 categories that have at least 3 protocols under 2 y old and at least 3 over 2 y old, the older group's rate is higher.
- **What that means for a protocol with no token yet:** its eventual launch odds **fall** with age. The share is a cumulative curve. Assume cohorts are stationary (the 2024 protocols will behave as the 2022 ones did). Then a protocol still tokenless at age band k launches eventually with probability:

  `O = (r_end − r_k) / (1 − r_k)`

  - `r_k` is the running-max (isotonic) band rate: 0.283, 0.409, 0.409, 0.547, 0.772, 0.782, 0.782.
  - `r_end` is the plateau, 0.782.
  - Category enters on the logit scale: `r(c,k) = σ(logit r_c + logit r_k − logit g)`.
  - Floor `O_min = 0.05`. Unknown age uses its own rate, 0.776, which is close to the plateau: those protocols behave as old ones.
  - Without category, O by band is 0.70, 0.63, 0.63, 0.52, 0.05, 0, 0.

  I recommend this conditional form over the raw share. The raw share would give the *stalest* tokenless protocols the *highest* odds, which is backwards for a protocol that has so far chosen not to launch.

**Held-out test** of the fitted rates r(c,k) (log-loss / Brier, both directions):
| predictor | fit A→B | fit B→A |
|---|---|---|
| base rate | 0.6874 / 0.2471 | 0.6900 / 0.2484 |
| category only | 0.6400 / 0.2248 | 0.6563 / 0.2321 |
| age only | 0.6368 / 0.2224 | 0.5940 / 0.2027 |
| **category + age** | **0.5971 / 0.2062** | **0.5682 / 0.1931** |
| noise "category" | 0.7126 / 0.2594 (worse than base) | 0.7097 / 0.2579 |

- **Re-splits:** category is kept 19/20, age 20/20. Adding a noise term helps 2/20. A fake category beats the base rate in 0 of 20 seeds.
- **Other candidate terms:**
  - Growth band: fails on the primary split (0.6019 > 0.5971).
  - Chains band: 11/20 re-splits.
  - TVL band: 6/20.
  - None of them is added.
- **Odds walk-forward is honest but weak.**
  - Train is listed before 2025-01-06 (322 protocols, rate 0.658); test is listed after (323, rate 0.356).
  - Category alone scores 0.879, worse than the base rate's 0.8405.
  - The age term cannot be walk-forward tested: every test protocol is younger than any train protocol.
  - Report this on the page; do not hide it.
- **What the tests cannot check:** the conversion from share to eventual odds depends on the stationarity assumption, and a single snapshot cannot test it. Survivorship (the ≥$5M TVL filter) also inflates old-band rates. Both go on the page as assumptions.

## 5. Board under radar-3
- **Ranking:** board.json carries `implied_value_usd = implied`, sorted by implied value descending, with ties broken by slug ascending. The bounty defines implied value conditional on issuance, independent of whether or when issuance occurs. The board displays launch odds and `EV = max(1, round(implied × O))` separately.
- **Distinct values:** all 198 EVs are distinct, and so are all 198 implied values.
- **Ranges:** implied $2.77M … $100.8M. EV $194,084 … $36,224,610.
- **Odds:** median 0.595. 14 rows sit at the 0.05 floor, including watchlist rows `lightning-network` and `noble` (unknown age) and `polymarket-international` (old).
- **Watchlist:** the lowest-ranked watchlist row is #66. All 40 are covered.
- **Top 5 by implied value:** sentora-curator, steakhouse-financial, gauntlet, veda, usdd.

**Worked rows:**
| | steakhouse-financial | re7-labs |
|---|---|---|
| TVL → V_fit | $2,753,981,495 → $90,123,744 | $46,889,655 → $10,740,192 |
| G (d vs ĝ) | 1.0679 (+5.75) | 0.9298 (−5.96) |
| implied | $96,239,518 | $9,985,990 |
| r_c (Risk Curators) / r_k (543 d) | 0.1843 / 0.4088 | same |
| share now → plateau → **O** | 0.1138 → 0.3996 → **0.3225** | 0.3225 |
| **EV** | **$31,040,860** | $3,220,857 |
| **Rank by implied value** | **#2** | #71 |

v1 put steakhouse-financial at $588M. The fitted slope of 0.52 says big TVL earns far less market cap per dollar than v1's 0.85 assumed.

## 6. Farm verdicts
- **Each step gains `day` and `tx`.**
  - The tx count is the step's gas multiple: fund 2, verify 0, core 2, weekly = weeks, breadth 2, exit 1, close 0.
  - v1 sized capital with `txs = 4 + weeks`. The steps actually sum to `7 + weeks`, so v2 sizes capital from the summed tx.
  - This changes capital only on high-gas home chains.
- **Totals line:** spend (gas + fees, not capital), capital at risk, total tx, hands-on hours, hold days.
  - Medians on v1 plans: spend $6.25 (range $5.16–$104.40), capital $500, 4.75 h.
- **Verdict:** spend per $1M EV and hands-on hours per $1M EV, each with its percentile among the 198 plans ("cheaper than N of 197").
  - Spend per $1M EV: median $1.98, p25 $1.11, p75 $4.56.
  - steakhouse-financial: $0.17, cheaper than 196 of 197.
  - Spend barely varies between plans, so the verdict mostly tracks EV. Hours per $1M EV adds the labour side. No farmer share is invented.

## 7. Lanes, peers, integrity strip
- **Lanes (Ledger view):** Watchlist 40 · Early 158 · Token trades 416 · Set aside 144 = **758**. Each protocol is in exactly one lane, with its lane reason. The page sums the lanes and shows ✓.
- **Peers (detail view):** the 3 priced tokens nearest in |ln TVL|. Same category first; the rest are filled from all non-CEX priced tokens and labelled "other category".
  - Coverage: 18 rows have 0 same-category priced peers, 84 have 1–2, and 96 have ≥3.
  - Each peer shows TVL, mcap, mcap/TVL, and the curve's V_fit at its TVL. The reader sees the ×3 scatter the miss figure describes.
  - steakhouse-financial: api3 (Risk Curators, $11.8M TVL, 2.97×), then babylon-protocol (0.0175×) and polygon-bridge (0.352×).
  - The caption is "points on the fitted curve near this TVL", not "the source of the multiple", because M_cat is gone.
- **Integrity strip** (one line, under the KPI strip, in the first screenshot):
  `198 rows · watchlist 40/40 ✓ · 758 = 40+158+416+144 ✓ · page recompute 0/198 mismatches ✓ · held-out miss ×3.48 vs starter ×4.91 · walk-forward ×3.04 vs ×4.14 · noise control fails ✓ · build ran twice, identical ✓`
  - Every figure on it is **recomputed in the page** from data.js by `dashboard/model.js` and compared with the value main.ts wrote. A disagreement shows ✗.
  - "Ran twice" is real: main.ts builds board + data twice in one process and compares the bytes.

## 8. Architecture changes vs v1
- `lib/model.ts`: replace calibrate/score.
  - `fitScale(pool)` returns {a, b}.
  - `score` now gives V_fit, G and implied.
  - `fitOdds(all)` gives rates; `odds(p)` gives O.
  - New `heldout(snap)` runs the value table, odds table, re-splits, walk-forward and starter comparison.
  - New `hash.ts` holds fnv and u.
- `lib/farm.ts`: day and tx per step, summed-tx capital, totals and verdict inputs.
- `lib/board.ts`:
  - Rows gain `implied`, `odds`, `ev`, `peers[3]`, `verdict`, `lane`.
  - New `lanes` and `checks` in data.js. A compact `pool` (758 × [cat#, band, tok, tvl, mcap, g, listed]) lets the page refit everything.
  - model_version becomes "radar-3".
- `main.ts`: build twice, compare bytes, record the selfcheck, then gate.
- `dashboard/model.js` mirrors: fnv/u, median, OLS, G, rates, conditional O, the held-out routine and the starter comparison. Expected ~6 KB.
- The implementation shares the numerical routines in `dashboard/model.js` between Node and the browser. `lib/model.ts` adapts the sealed snapshot for the shared model. The browser refits independently from the serialized pool.
- `dashboard/app.js`: integrity strip, Ledger tab, odds and EV columns, odds step in the waterfall, peers card, verdict line, tests panel on the Model tab. Total source target is ≤ 45 KB (v1: 28,369).

## 9. Edge cases
- **Unknown age:** uses its own band rate (0.776), which gives O at the floor. Labelled "age unknown, behaves as old".
- **Odds edge values:** future `listed_at` falls into band 0. A category absent from the pool uses the global rate. O is clamped to [0.05, 0.98], and rates to [0.02, 0.98] before logit.
- **TVL ≤ 0 or mcap 0:** excluded from the fit. A watchlist row with TVL ≤ 0 gets implied 1.
- **Degenerate fit:** a pool with fewer than 3 points or zero ln-TVL variance falls back to b = 1, a = ln(median ratio). Unreachable on this snapshot; guarded anyway.
- **Ties:** implied value ties are broken by slug. The re-split seeds are fixed constants. No clock, no randomness.
- **Rounding:** the page recompute compares integers. The tolerance is |Δ| ≤ 1 for EV, because implied is rounded before O.

## 10. Test plan
1. Run twice, then `cmp` all outputs. The in-process selfcheck must equal ✓.
2. Gate re-check (7 rows) plus `grade-local`.
3. The page reproduces every number in §3–§5 to 4 d.p.
   - board.json: steakhouse-financial implied 96,239,518 at #2 and EV 31,040,860; re7-labs implied 9,985,990 at #71 and EV 3,220,857.
   - The noise control fails, and the page shows 0 mismatches.
4. `du -b dashboard/*` ≤ 55 KB. No http(s) addresses in attributes or imports.
5. Mutation check: set b = 1 in model.js. The strip must turn ✗ (recompute ≠ board).

## 11. Screenshots (1440×900, 3 files)
1. `1-board.jpg` (`?view=board`): KPI strip and **integrity strip**, the table with implied · odds · EV columns, and the lane counts.
2. `2-detail.jpg` (`?view=detail&slug=steakhouse-financial`): waterfall V_fit → ×G → implied → ×O → EV with ✓, the peers card, the farm table with day/tx/cost/time, and the verdict.
3. `3-filtered.jpg` (`?view=board&seg=early&category=Basis%20Trading`, as in v1): filter chips and the result count.

Each file must be **300–330 KB**. RULES.txt says 300–350; the brief says 250–330; this range satisfies both. Three at 330 KB base64-encode to ≈1.32 MB, plus ≤64 KB of text, under the 1.5 MiB cap. v1's shots are 167–211 KB, so increase JPEG quality.
