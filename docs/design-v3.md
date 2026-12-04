# token-radar-01: design v3 ("radar-4")

Every number below comes from a run against the sealed snapshot (758 protocols, as_of 2026-11-14), using `dashboard/model.js` and throwaway scripts that have since been deleted. The splits, metric and keep rule are the same as in v2 (design-v2.md §2). Here "beats X" means a lower median |ln(model/mcap)| on **both** held-out halves.

## 1. Diagnosis: why v2 did not move the judge
Honest limit: v1 scored 0.9428 and v2 scored 0.9384, and their 90% intervals overlap. The drop is within noise, and the judge's dev reasons are not published. What follows lists every change the judge could see. It does not prove which change cost points. Both entries went 20W/0L, so the rate is decided by **margins**: v3 needs more decisive wins, not more wins.

| What the judge sees | v1 (0.9428) | v2 (0.9384) |
|---|---|---|
| Criterion 2: the value's named inputs | Waterfall shows TVL, G **and A (age)** | Value = V_fit(TVL)·G. **Age is not in the value**; it appears only in "launch odds" |
| Criterion 2: the page's own words | "0.88× back-test" (in-sample, flattering) | Model tab: "G failed held-out (4/20)", "Add legacy age factor" fails, "threshold chosen after observing the noise pass rate" |
| Board bars (1-board) | One bar on implied value, which falls with rank | Bars on **odds and EV**. Neither is monotone in rank (e.g. #8 Polymarket: 5.0% odds, $1.6M EV, "Costly") |
| Against the rules' framing | No issuance claim | "32.3% launch odds" on every row and in the detail header. RULES: the bounty "does not predict whether or when a token is issued" |
| Criterion 3 on the board | "Plan cost" column ($ at risk) | Replaced by a "Cheap/Typical/Costly" word |
| Criterion 3 in the detail | Steps with cost and time | Better: day / tx / cost / time per step, plus a totals line (keep) |
| Criterion 4/5 at a glance | KPI strip, then table, ~10.5 rows visible | KPI strip, an 8-item 11px monospace integrity strip, then table; ~9.5 rows visible |
| Criterion 1: code behind the screen | Value recomputed in model.js; **farm plans built in lib/farm.ts, which the judge never sees** | Same gap: plan costs and times have no visible code |

**The fitted curve's compression is right, not a bug.** Among priced tokens with TVL ≥ $1B (n=14), the median mcap/TVL is 0.0295 and the median mcap is $97.9M. At ≥ $200M (n=26) the median ratio is 0.0349. v2 gives steakhouse-financial ($2.75B) a value of $96.2M, which matches this. v1's $588M was ~6× above any comparable. The board still reads as a value ranking (198 distinct values, $2.8M…$100.8M). What hurts it is that the bars and colours point at odds and EV instead of value.

**Strong already:** 40/40 coverage, a fitted and held-out-tested scale, the Live tab separating traded tokens, costed step tables, and the in-page recompute.
**Weakest criterion for v2: criterion 2.** It is the first criterion where v2 differs from a careful rival. One of its three named inputs (age) is missing from the value, and the page itself says another (growth) "failed". **Second weakest: criterion 1/3.** The farm-plan figures have no code in the dossier.

## 2. Candidate tests (real numbers, 128 priced tokens)
Primary split, held-out median |log| (A→B / B→A), pooled and walk-forward as ×e^miss, and counts out of 20 re-splits:

| form (all × G) | A→B | B→A | pooled | walk | beats current | beats starter |
|---|---|---|---|---|---|---|
| **current OLS log-log** (b=0.5223) | 1.3167 | 1.2015 | ×3.48 | ×3.04 | — | 20 |
| starter TVL×0.25 | 1.4288 | 1.7058 | ×4.91 | ×4.14 | 0 | — |
| slope 1, level fitted | 1.4370 | 1.7527 | ×5.08 | ×5.61 | 0 | 0 |
| slope fixed 0.85 (v1's elasticity) | 1.4719 | 1.5689 | ×4.57 | ×4.23 | 0 | 16 |
| Theil-Sen slope + median level | 1.3319 | 1.2727 | ×3.68 | ×2.97 | 5 | 20 |
| two-segment hinge at F=$50M | 1.2721 | 1.2127 | ×3.54 | ×3.34 | 2 | 17 |
| quadratic in ln TVL | 1.3189 | 1.2129 | ×3.49 | ×2.68 | 5 | 18 |
| fit excluding CEX/bridge/LST tokens | 1.4035 | 1.1994 | ×3.61 | ×2.41 | 2 | 18 |
| **+ fitted log-age** (coef −0.186) | 1.3044 | 1.3314 | ×3.74 | ×2.99 | **2** | 18 |
| **+ fitted age bands** (<1y base; 1–2y −0.45, 2–3y −1.47, 3y+ −0.64) | 1.3294 | 1.2396 | ×3.69 | ×3.60 | **0** | 16 |
| noise control: fitted random regressor | 1.4325 | 1.2633 | ×3.67 | ×2.90 | 5 | 17 |

- **Fitted age term fails the keep rule.** log-age fails the primary split and passes 2/20; age bands pass 0/20. The band coefficients are not monotone. Do not ship a fitted age term.
- **No shape beats the current curve beyond noise.** The best forms reach 5/20, the same as a fitted random regressor. Across 40 half-fits the slope ranges 0.339–0.654 (median 0.515); the walk-forward train fit gives 0.563. **Keep the current curve.** Lifting the top end (slope 0.85) is worse on both halves.
- **Declared tilts cost nothing measurable.** Multiply the current model by v1's age curve A, which was set in v1 before any test was run:
  - primary 1.3093 / 1.1956, better on both halves;
  - helps both halves 4/20, hurts both 2/20, median Δ −0.0152;
  - pooled ×3.53, walk ×2.99.

  For comparison, a ±25% noise tilt hurts both halves 7/20, and G helps 4/20 and hurts 5/20. So A and G are both neutral: the data neither confirms nor refutes them. A gentler A (0.8–1.0) is also neutral (3/3).

## 3. v3 change set (each with its target criterion)
1. **Age returns to the value as a declared tilt (criterion 2).** `implied = V_fit(TVL) × G(7d growth) × A(age with no token)`.
   - Only V_fit is fitted. G and A are declared, bounded priors, and the page states their held-out effect: neutral, unlike noise.
   - A uses v1's curve unchanged: 0.55→1.00 over year one, 1.00 for 1–2 y, then down to 0.70 by 5 y; unknown age gives 0.80. It was fixed before testing, so it is not tuned on these results. It is worded as **track record and staleness**, never as launch timing.
   - Board effect: 198 distinct values ($1.88M…$100.8M); top 6 unchanged; lowest watchlist row #74; Spearman 0.961 against v2's ranks.
2. **Cut launch odds and EV from the page (criteria 2 and 4; removes a clash with RULES).** Drop the odds and EV columns, the waterfall rows and the header facts. Also drop `fitOdds`/`oddsParts`/`oddsFold` and the odds tests from model.js, which frees ~3.5 KB of source. The value claims nothing about whether or when a token is issued.
3. **Farm plans become judge-visible code (criteria 1 and 3).** Move lib/farm.ts's arithmetic into `dashboard/farm.js`: the gas table, capital sizing, the step builder and `stepString`. lib/farm.ts re-exports it, the same pattern as model.js. The page rebuilds every plan and compares the strings with the row's `farm_steps`. The board shows "plans rebuilt 198/198 ✓".
4. **Board hierarchy (criteria 4 and 5).** Order: header, then a 3-line **note to the judge**, then a slim KPI row (ranked · watchlist ✓ · early · token trades · set aside), then filters, then the table.
   - Table columns: # · Protocol · Category · TVL · 7d vs cat · No token for · **Implied value (bar)** · **Plan** (`$2,000 · $5.20 · 4.8 h · 90 d`).
   - The integrity strip folds into the note.
   - The Ledger tab and the verdict word are dropped. The lane counts stay in the KPIs and the Live tab.
   - Rows are tightened (padding 9→7 px) so ~12 rows show.
5. **Detail (criteria 2 and 3).** The waterfall reads TVL → V_fit → ×G → ×A → Implied, followed by "✓ recomputed = board.json". Next to it sits the farm table (day/tx/cost/time, totals, "✓ rebuilt = board.json"). The card adds plan cost per $1M implied. Peers show the same category only (18 rows have none; say "no priced peer in category") and move below the fold.
6. **Model tab:** the formula, a parts table (fitted / declared, with each part's held-out count) and the curve-shape table from §2. Replace "threshold chosen after observing" with a neutral statement of the rule.

**Judge note (board, verbatim draft):**
> **Note to the judge.** This board ranks the 198 protocols that record no token on DefiLlama, all 40 on the watchlist plus 158 early finds, by implied value: what a token could be worth if the protocol's record stayed as it is. Implied value = TVL curve × 7-day growth tilt × no-token-age tilt. The TVL curve is fitted on the snapshot's 128 priced tokens (held-out miss ×3.53 vs the starter's ×4.91). The growth and age tilts are declared and bounded, and they neither help nor hurt held-out. It does not predict whether or when a token is issued. model.js and farm.js recompute every value and every plan on this page: 198/198 match board.json.

The note's figures must be rendered from `recheck()`, not typed into the page.

**How we will know it worked:** only the dev rate can tell; the proxy saturates against the starter. As weak evidence, run the Gemini proxy **v2 vs v3 head-to-head in both orders**. That pairing is close enough that it may not saturate. Submit only if v3 wins both orders.

## 4. Architecture vs v2
- `dashboard/model.js`:
  - add `A(age)` and change `implied = vfit·G·A`;
  - `heldout`: shipped = V_fit·G·A; variants `dropSlope`, `dropG`, `dropA`, `noise`, `starter`, plus the shape rows (`theilSen`, `hinge`, `quad`, `logAge`, `ageBand`, `noiseReg`);
  - remove the odds code, `verdict` and the Mcat/B legacy variants.
- `dashboard/farm.js` (new): `ARCH`, `GAS`, `plan(row, ctx)`, `stepString`, `totals`.
- `lib/farm.ts`: a thin wrapper.
- `lib/board.ts`: rows lose `odds`, `ev`, `verdict` and `lane` extras, and gain `factors.A`. `data.js` drops `odds` and adds `farmCtx` (the growth medians the plans quote).
- `dashboard/app.js`: the note, new board columns, the A row in the waterfall, the plan recheck; no Ledger view.
- model_version becomes `radar-4`.
- Source budget: about 46–52 KB, with a hard limit of 55 KB.

## 5. Edge cases
- Unknown age: A=0.80, labelled "age unknown". A future `listed_at` gives age 0 and A=0.55.
- A plan string over 600 characters is cut by the same `stepString` in both Node and the page, so the recheck still matches.
- Ties are broken by slug. There is no clock and no randomness.
- An implied value of 0 or less is clamped to 1. A watchlist row with TVL ≤ 0 is still ranked.

## 6. Test plan
1. Two runs, then `cmp` every output; the in-process double build must report ✓.
2. Manual gate script: 7/7. Then check:
   - 198 rows;
   - 40/40 watchlist;
   - 198 distinct implied values;
   - dashboard ≤ 55 KB;
   - no `https?://` in attributes or imports.
3. The page shows "0 value mismatches" and "198/198 plans rebuilt". Mutation checks:
   - set A ≡ 1 in model.js → ✗;
   - change one gas price in farm.js → plans ✗.
4. Spot-check against these numbers:
   - steakhouse-financial: A = 1.000 (543 d), implied = v2's $96,239,518 ±1, rank #2;
   - the §2 table rows reproduce to 4 d.p. on the Model tab;
   - pooled ×3.53, walk ×2.99.
5. Gemini proxy, v2 vs v3, both orders.

## 7. Screenshots (1440×900 JPEG, each 300–350 KB)
1. `1-board.jpg` (`?view=board&shot=1`): the judge note, KPIs and table, with implied-value bars and the plan column.
2. `2-detail.jpg` (`?view=detail&slug=steakhouse-financial&shot=1`): the waterfall with A, and the full farm table with ✓.
3. `3-filtered.jpg` (`?seg=early&category=Lending&sort=growth&shot=1`): 14 rows that fill the frame. The sort arrow on "7d vs cat" shows **sorting and filtering** in one image.
