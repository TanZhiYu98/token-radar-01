# token-radar-01: design

## 1. The problem
The input is a fixed DefiLlama snapshot: 758 protocols at or above $5M TVL, as of 2026-11-14, with a watchlist of 40 slugs (floor $50M). The program has to rank protocols that **record no token** by an *implied value*: what a token could be worth if the protocol's record stayed as it is. Every row needs a concrete farm plan. Live-token protocols are shown separately and never ranked. The output is a static offline dashboard plus 3 screenshots, which an AI judge compares pairwise against house dashboards. The judge sees **only** the screenshots and the `dashboard/` source (≤64 KB). It never sees `main.ts`, `lib/` or `data.js`.

## 2. Scoring, and how to maximise it
- **Gate (all 7 must pass):** dashboard files, board shape, sorted by value, watchlist coverage, farm steps, screenshots, dossier bytes. `main.ts` checks itself before writing anything (§7).
- **Judge criteria, in order:**
  1. **Working radar.** Cover the watchlist, rank by a stated value, and make screenshots and code agree. The page recomputes every row's value in `dashboard/model.js` and shows "✓ recomputed = board" in the detail view, so the judge can see the agreement in the source.
  2. **Value model from snapshot figures.** It uses TVL, 7-day growth and time with no token, with no names hard-coded. Category multiples come from the snapshot's own live tokens. Live tokens sit on their own tab.
  3. **Concrete farm plans.** Every step carries a dollar cost and a time. Capital, gas, chain and hold length are all computed from the row.
  4. **Page.** Sort, search, category/chain/segment filters, a detail view, a model page and a sandbox.
  5. **Craft.** Hand-written CSS in a dark radar-console look, distinct from the starter's plain light page.
- **Beating the starter (house dashboard #2):** it ranks 200 rows by linear TVL × 0.25, with generic 6-step plans regenerated in the page. We differ on four points:
  - a calibrated, log-dampened, category-relative model;
  - all 198 rankable rows;
  - computed costs in every plan;
  - a factor waterfall plus a market back-test.

## 3. Snapshot facts the design rests on
| Fact | Value |
|---|---|
| Records no token (`mcap`, `gecko_id`, `symbol` all null) | 342 |
| Records a token | 416 (144 with mcap; 128 with mcap > 0) |
| Pre-token excluded by the house's category rule (Bridge, Canonical Bridge, Liquid Staking/Restaking, Restaked BTC, CEX) | 128 |
| Pre-token excluded by the name rule (version marker, wrapped/staked/staking, exchange prefix) | 16 |
| **Rankable pre-token** (house rule minus parentProtocol) | **198** = 40 watchlist + 20 ≥ floor but off-list + 138 below floor |
| TVL of rankable rows | $5M … $2.76B (median ≈ $28M) |
| `change_7d`, all protocols | median −8.2%, p5 −17%, p95 +26.7%, max +4448% (a down week, so growth must be **relative**) |
| Age from `listed_at` (pre-token rows) | median 510 d, p90 1150 d; 7 rankable rows have it null |
| Live mcap/TVL | median 0.214; categories range 0.006 (Onchain Capital Allocator, n=2) … 2.97 (Risk Curators, n=1). Small samples, so shrink toward the global median |
| Chains per pre-token protocol | median 1, p90 10, max 85 |

**Board = all 198 rankable pre-token protocols.** We carry every one of them rather than a top-N cut. The reason: the 20 off-list ones at or above the floor include Sentora ($2.76B) and Polymarket International ($320M), and a radar that drops them misses the biggest early finds. The 144 excluded pre-token products are listed on the Live tab under "set aside (wrapped/staked/bridge/CEX)" with the rule that excluded each one. They are never ranked.

## 4. Value model ("radar-2")
One formula, every factor a snapshot figure, and the same function in `lib/model.ts` and `dashboard/model.js`:

```
implied = T_eff × M_cat × G × A × B × S          (round to whole $, min 1)
T_eff = F × (TVL / F)^0.85                        F = floor_usd = $50M; elasticity 0.85 dampens mega-TVL
M_cat = clamp(exp((n·medln_cat + 6·medln_all)/(n+6)), 0.05, 1.5)
        medln = median ln(mcap/TVL) over protocols with mcap>0 (n of them in the category; 128 in all, global = 0.2136)
G     = 1 + 0.30 · tanh((g − ĝ_cat)/25)           g = change_7d; ĝ_cat = category median if ≥5 reports else global (−8.23); g null → G=1
A     = age<365: 0.55 + 0.45·age/365 ; 365–730: 1.00 ; >730: max(0.70, 1 − 0.30·(age−730)/1095) ; unknown: 0.80
B     = clamp(1 + 0.05·log2(chains), 1, 1.25)
S     = 0.60 if another snapshot protocol with the same slug stem (text before the first "-") records a token, else 1   (7 rows)
```
How to read each factor:
- **T_eff:** scale, with diminishing returns.
- **M_cat:** what the market pays per $ of TVL in this category, shrunk with K=6 so that one-sample categories cannot explode.
- **G:** momentum relative to the category in a falling week, bounded to ±30%.
- **A:** time with no token. Under a year is unproven. 1–2 years is the launch window. Beyond 2 years the launch pressure fades.
- **B:** reach across chains.
- **S:** a family token already trades, so a new token is less likely to add value.

Ranking: sort by `implied` descending, ties broken by slug ascending. Under this model all 198 values are distinct, so ranks are 1..198. The watchlist ranks 1…126.

**Worked numbers (from the real snapshot):**
| | steakhouse-financial (watchlist, #1) | re7-labs (top early, < floor) | falcon-finance (live, set aside) |
|---|---|---|---|
| TVL → T_eff | $2,753,981,495 → $1,509,427,874 | $46,889,655 → $47,343,568 | $1,557,707,205 → $929,947,551 |
| M_cat | Risk Curators n=1, raw 2.975 → **0.3112** | 0.3112 | Basis Trading n=7, raw 0.654 → **0.3903** |
| G | g −2.19 vs ĝ −7.95 → d +5.75 → 1.0679 | −13.91 vs −7.95 → 0.9298 | −6.10 vs −0.12 → 0.9296 |
| A | 543 d → 1.000 | 543 d → 1.000 | 410 d → 1.000 |
| B | 11 chains → 1.1730 | 17 → 1.2044 | 1 → 1.000 |
| S | 1 | 1 | — |
| **implied** | **$588,373,614** | **$16,498,340** | model $337,442,311 vs **market cap $318,146,200** (shown, not ranked) |

**Back-test shown on the Model tab:** we apply the same formula to the 119 non-CEX live tokens. The median of model ÷ market cap is **0.88×**. This is in-sample, because the multiples come from the same pool, and the page says so.

## 5. Board and data shape
- `board.json`: `{model_version, as_of, rows:[…198]}`. Each row has `rank, slug, name, implied_value_usd, farm_steps[7]`, plus `segment ('watchlist'|'early'), category, chains, tvl_usd, change_7d, listed_at, age_days, factors{t_eff,m_cat,g,a,b,s}`.
- `data.js`: `window.RADAR = {meta, constants, categories, rows, live, aside, backtest}`. Rows carry structured steps `{text,cost_usd,minutes,days}` and totals. Sizes are about 400 KB, outside the dossier.

## 6. Architecture
```
main.ts            CLI/IO: read → classify → calibrate → score → plan → check → write → copy → dossier
lib/snapshot.ts    parseSnapshot (strict 10-field shape, errors → exit 2)
lib/universe.ts    classify(p): 'rank' | 'live' | 'aside(reason)'; familyStems
lib/model.ts       calibrate(snapshot) → Calib; score(p, calib, K) → factors+implied; backtest
lib/farm.ts        farmPlan(row, calib) → Step[7]; stepString
lib/board.ts       buildBoard, gateCheck, buildData
vendor/makefun-board.ts  copied unchanged from the kit
dashboard/index.html, app.css, model.js (formula + format), app.js (views/router)
```
Data flow: snapshot → universe split (198 rank / 416 live / 144 aside) → calib (category multiples, growth medians) → score rows → sort/rank → farm plans → gateCheck → `board.json` + `data.js` → copy `dashboard/` + `screenshots/` (sorted names) → `dossier.json`.

## 7. Edge cases
- `change_7d` null: G=1, labelled "no 7d report". Outliers such as +4448% saturate through tanh.
- `listed_at` null: A=0.80, labelled "age unknown". A future date gives age 0.
- `category` null or not in the pool: global multiple and global growth median.
- `chains` empty: B=1.
- mcap 0 is excluded from calibration.
- TVL is ≥ $5M by construction, but any TVL ≤ 0 is skipped from the board unless the row is on the watchlist (then implied = 1).
- If any watchlist slug would be excluded by our classifier, it is forced into `rank` (the house list wins).
- Determinism: no clock and no randomness; fixed sort tiebreaks; fixed key order; numbers in `data.js` rounded to 6 significant digits; directory copies in sorted name order.
- `gateCheck` before writing: 100 ≤ N ≤ 4000, ranks 1..N, non-increasing values, not all equal, watchlist covered, 3–12 steps of 20–600 chars (trimmed), positive safe integers ≤ 1e14. On failure: stderr + exit 1.
- Dashboard: no `http(s)://` in attributes, CSS or imports (`grep` check). File names are plain.

## 8. Test plan
1. `MAKEFUN_OUTPUT_DIR=out1 node main.ts --input <kit>/input/snapshot.json`, run twice (`out1`, `out2`), then `cmp` every file → identical.
2. A small `scripts/check.mjs` (dev only, not shipped) re-validates the 7 gate rows from `out/`. Also run `node cli/makefun.mjs grade-local --driver process` if the kit accepts it.
3. Spot-check the three worked numbers above against `board.json`. Open the page and confirm the detail view shows ✓ for every row (the page logs a mismatch count to the console; it must be 0).
4. `du -b dashboard/*` ≤ 55 KB total; `grep -rE 'https?://' dashboard/` returns only visible text or comments, or nothing.
5. Time one run (expect < 1 s) and check memory is trivial.

## 9. Screenshot plan
- Browser: headless Chromium or Firefox at **1440×900**, from `out/dashboard/index.html` (`data.js` resolves as `../data.js`).
  1. `1-board.png`: `?view=board`. KPI strip, full ranked table, implied-value bars.
  2. `2-detail.png`: `?view=detail&slug=steakhouse-financial`. Factor waterfall, ✓ recompute, farm plan with costs, sandbox.
  3. `3-filtered.png`: `?view=board&seg=early&category=Basis%20Trading`. The filter chips are visible.
- **Size budget:** the dossier must stay ≤ 1.5 MiB. Images are base64, so 3 × 330 KB × 4/3 ≈ 1.32 MB, plus 64 KB of text. **Ship exactly 3, each 250–330 KB.** If a PNG is over that, re-encode it as JPEG (q 80–90). Do not add a 4th image.
- `?shot=1` disables animations and the caret for deterministic captures.
