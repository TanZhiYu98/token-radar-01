# token-radar-01: pseudocode v3 ("radar-4")

This document covers only what changes from v2 (docs/pseudocode-v2.md). Design and numbers are in docs/design-v3.md. Two rules hold throughout:
- No hard-coded numbers in the page. Every figure the page shows comes from `recheck()` or from the row.
- Node and the page share one source for each formula: `dashboard/model.js` and `dashboard/farm.js`.

## 1. dashboard/model.js

### Add
```
A(p):                                  // declared no-token-age tilt, v1's curve, unchanged
  if p.age === null: return 0.80
  if p.age < 365:    return 0.55 + 0.45 * p.age / 365
  if p.age <= 730:   return 1.00
  return max(0.70, 1 - 0.30 * (p.age - 730) / 1095)
```

### Change
```
implied(p, fit, floor, growth, amp, aOn = true) =
    max(1, round(vfit(p, fit, floor) * G(p, growth, amp) * (aOn ? A(p) : 1)))

score(p, fit, floor, growth, overrides = {}) ->
    { vfit, G, A, implied }      // odds, EV and the odds parts are gone
    // overrides: b, gAmp, aOn (used by the sandbox)
```

### Remove
- fitRates, comb, share, fitOdds, oddsParts, odds, ev
- loss, oddsFold, legacyAge (A replaces it), verdict
- the Mcat and B variants

### heldout(rows, floor, growth): value part only
`shipped(p) = vfit·G·A` is fitted on the train half and scored on the test half.

Variants per fold, all multiplied by G·A unless stated otherwise:

| variant | definition |
|---|---|
| dropSlope | `p.tvl * exp(median ln(mcap/tvl))` |
| dropG | vfit·A |
| dropA | vfit·G |
| noise | shipped · (0.75 + 0.5·u(slug, seed ? 300+seed : 0)) |
| starter | TVL × 0.25 |
| theilSen | slope = median of pairwise slopes; a = median(y − b·x) |
| hinge | OLS on [1, x, max(0, x)] |
| quad | OLS on [1, x, x²] |
| logAge | OLS on [1, x, ln(0.25 + years)]. Unknown age is filled with the train median years. |
| ageBand | OLS on [1, x, 1(1–2y), 1(2–3y), 1(3y+ or unknown)] |
| noiseReg | OLS on [1, x, u(slug, 700+seed)] |

`ols(X, y)` uses the normal equations with Gaussian elimination and partial pivoting, and adds a ridge of 1e-9 on the diagonal. It is about 15 lines.

Pass counts over 20 splits:
- `slope` uses `dropSlope` (kept when it is worse on both halves).
- `G` and `A` count splits where dropping the term is worse on both halves, and also where it is better on both halves. Report both counts. These are "declared" terms: no keep rule is applied to them, and only the counts are shown.
- Each shape row is counted as "beats shipped on both halves", out of 20.
- The noise row and the noiseReg row are the reference points.

Also report: pooled, starterPooled, walk, starterWalk, walkCut, train/test sizes, inSample, medianRatio and noiseSeedsImproving, as v2 did.

Expected values on this snapshot:
- dropA beats shipped in 2/20 splits; shipped beats dropA in 4/20.
- pooled ×3.53; walk ×2.99.
- Primary-split shape rows match design-v3 §2 within 1e-3, except that every row here is also multiplied by A. **The implementer must record the A-inclusive figures, which differ from §2 (§2 rows are ×G only), and use those in the page note.**

### recheck(D)
- Drop launch, lanes and peers-by-EV.
- Add `plans = rebuildPlans(D)` (see §2) and `planMismatches`.
- Keep `mismatches` for value: `|score.implied − row.implied| > 1`, or a peers difference.

### peers(p, pool, fit, floor)
- Same category only: filter `q.category === p.category`, then sort by |ln TVL ratio|, then slug. Take up to 3.
- It may return []. The page then prints "no priced peer in this category".

## 2. dashboard/farm.js (new; lib/farm.ts becomes a re-export plus TS types)
Port `farmPlan` from lib/farm.ts **verbatim in behaviour**. The output strings must stay byte-identical to v2's for the same inputs; check with `cmp` on board.json farm_steps before any other change.
```
export const GAS = {...}; GAS_DEFAULT; ARCH_BY_CATEGORY; CORE_ACTION; WEEKLY_ACT; SECOND_PRODUCT
export fmtUsd2, fmtBig, fmtTime, stepString           // as in lib/farm.ts
export farmPlan(p, asOf, gMed) -> { steps, farm_steps, totals, total }
   // p: { name, category, chains[], tvl_usd, change_7d, listed_at }
   // ageDays(asOf, listed_at) is a local helper with the same flooring as unpack()
export rebuildPlans(D):
   for each row r in D.rows:
     gMed = D.cal.gMeds[r.category ?? 'Other'] ?? D.cal.gAll
     plan = farmPlan({name: r.name, category: r.category, chains: r.chains, tvl_usd: r.tvl_usd,
                      change_7d: r.change_7d, listed_at: r.listed_at}, D.meta.as_of, gMed)
     ok = plan.farm_steps.join('\n') === r.farm_steps.join('\n')
          and sameNumbers(plan.totals, r.totals)
   return { checked: rows.length, mismatches: count(!ok) }
if window: window.RadarFarm = {...}
```
- `D.cal.gMeds` must be exactly the medians Node used. Serialize `growth.medians` and `growth.global` at full precision. Alternatively, recompute them from `D.pool` with `gMedians`, which is preferred because it involves no trust in data.js.
- Keep the file ≤ 7 KB: no comments beyond one header line, and no step text longer than v2's.
- Add the plan's cost per $1M implied: `costPerM = totals.spend / (implied / 1e6)`. Show it in the detail view only; it is not in board.json.

## 3. lib/*
- `lib/farm.ts`: `export { farmPlan, stepString, ... } from '../dashboard/farm.js'`, plus a `Plan` type.
- `lib/model.ts calibrate`:
  - drop `odds`;
  - `checks = heldout(...)` (the value part only);
  - keep `pool`, `points`, `growth`, `fit`.
- `lib/board.ts boardRow`:
  - remove odds, launch_odds, ev, share_now, rc/rb/end and verdict;
  - set `factors = { vfit, G, A }`;
  - keep `lane`/`segment` and steps/farm_steps/totals.
- `gateCheck`: delete the odds/EV line. Everything else stays.
- `buildData`:
  - drop `odds` and `lanes`, but keep the `counts` for the KPIs;
  - add `cal.gMeds` only if the page cannot recompute it (see §2);
  - `meta.model_version = 'radar-4'`.
- `main.ts`:
  - drop the `verdict` mapping;
  - sort by implied descending, then by slug;
  - the double build and gate stay unchanged.

## 4. dashboard/app.js

### Header
Title and subtitle as before. Then:
```
note():  <section class="note" aria-label="Note to the judge">
  <b>Note to the judge.</b> This board ranks the {rows.length} protocols that record no token on DefiLlama,
  all {covered}/{watchlist} on the watchlist plus {early} early finds, by implied value: what a token could be
  worth if the protocol's record stayed as it is. Implied value = TVL curve × 7-day growth tilt × no-token-age tilt.
  The TVL curve is fitted on the snapshot's {priced} priced tokens (held-out miss ×{pooled} vs the starter's ×{starter}).
  The growth and age tilts are declared and bounded, and neither helps nor hurts held-out. It does not predict whether
  or when a token is issued. model.js and farm.js recompute every value and plan on this page:
  {198−mismatches}/198 values {✓}, {198−planMismatches}/198 plans {✓}.
</section>
```
- The note's fields come from R (recheck); none is a literal.
- KPIs: ranked · watchlist covered ✓ · early finds · token trades · set aside. Drop the held-out KPI, which now lives in the note.
- Tabs: Board · Live tokens · Model. Ledger is removed.

### boardView
- Columns: `# | Protocol | Category | TVL | 7d vs cat | No token for | Implied value | Plan`.
  - Implied value: bar width = implied / maxImplied(list), with the value text.
  - Plan: `$capital · $spend · {hours}h · {hold}d`, with the tooltip "capital at risk · gas+fees · hands-on · hold".
- SORTS: drop odds, ev and verdict; add `plan: spend`.
- Remove the Ledger-only state (`lane`).

### detailView
- Header facts: implied · #rank of N · TVL · 7d · no token for {age}.
- Waterfall rows:
  1. TVL;
  2. V_fit (a, b; fitted);
  3. × G (7d vs category; declared ±30%);
  4. × A (age {fmtAge}; declared 0.55–1.00);
  5. **Implied**, with the ✓ recompute mark.
- Farm panel:
  - the step table with day/tx/cost/time, as in v2;
  - totals;
  - `$X per $1M implied`;
  - "✓ rebuilt by farm.js = board.json", or ✗.
- Below them: the peers card (same category) and the sandbox.
  - Sandbox sliders: fitted slope; momentum weight; an age tilt on/off toggle.
  - Output: implied and the would-be rank.

### modelView
- Formula block: `Implied = round(V_fit × G × A)`, with the a, b and n of the fit.
- Parts table: `part | kind (fitted/declared) | held-out effect`.
  - slope: kept {n}/20;
  - G: helps {x}/20 · hurts {y}/20;
  - A: helps {x}/20 · hurts {y}/20;
  - noise tilt: hurts {z}/20.
- Shape table: A→B, B→A and "beats shipped /20" for each shape row plus starter.
- Text: "Rule: a fitted term is kept when dropping it worsens both held-out halves and ≥15 of 20 re-splits; a fitted noise regressor reaches {noiseReg}/20, so nothing at or below that level is kept."
- Delete every odds paragraph.

### Size
Remove ledgerView, the odds strings and the integrity strip. Target `du -b dashboard/*` ≤ 55,000.

## 5. dashboard/app.css
- `.note`:
  - panel background with a 3px `--sig` left border;
  - 13.5px/1.55 type, max 3 lines at 1440;
  - margin 10px 0.
- Table: `tbody td{padding:7px 12px}`. Implied column bar width 120px. Plan column in mono, dim.
- Remove `.integrity`, `.lane*` and `.verdict*`.

## 6. Screenshots and checks
- URLs as in design-v3 §7, at 1440×900. Encode JPEG with quality tuned so each file is 300–350 KB.
- Before capture, the console must log 0 value mismatches and 0 plan mismatches.
- Mutation checks:
  - `A ≡ 1` → the note shows ✗;
  - one GAS price changed in farm.js → plans ✗;
  - revert both afterwards.
- Then run the double build (`cmp`), the manual 7-row gate, `node scratch/check-gate.cjs`, and the proxy v2-vs-v3 in both orders.
