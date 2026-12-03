# token-radar-01: pseudocode v2 ("radar-3")

This is pseudocode for the delta on top of docs/pseudocode.md; it is not final code. Anything not listed here is unchanged from v1: parseSnapshot, classify, GAS, the archetypes, stepString, copyDir and the dossier. `dashboard/model.js` must implement **every** function marked [M] with the same constants and in the same order of operations, because the page recomputes them and shows ✓ or ✗.

## lib/hash.ts [M]
```
BASIS = 0x811c9dc5; PRIME = 0x01000193
fnv(s, basis=BASIS): h = basis>>>0; for each UTF-16 unit c of s: h ^= c; h = imul(h, PRIME)>>>0; return h
u(slug, seed) = fnv(slug, (BASIS ^ imul(seed+1, 0x9e3779b1))>>>0) / 2**32          // in [0,1)
half0(slug)        = fnv(slug) & 1                                                  // primary split, both pools
valueSplit(slug,s) = s==0 ? half0(slug) : floor(2*u(slug, 100+s))                   // s = 0..19
oddsSplit(slug,s)  = s==0 ? half0(slug) : floor(2*u(slug, 900+s))
```

## lib/model.ts [M]: value
```
K3 = {shrink:6, gAmp:0.30, gScale:25, gMinReports:5, oMin:0.05, pLo:0.02, pHi:0.98, starter:0.25,
      keepSplits:15, nSplits:20, bands:[180,365,730,1095,1460,1825]}
median(xs)        // unchanged: even length → mean of the two middle values
gMedians(snap)    // unchanged from v1: per category, the median change_7d if ≥5 reports, else the global median.
                  // It uses every protocol's change_7d, so it is not fitted on mcap and does not leak the target.
G(p) = p.change_7d==null ? 1 : 1 + gAmp*tanh((p.change_7d − gMed[cat(p)]) / gScale)

priced(snap) = protocols with mcap>0 and tvl>0, slug order                    // 128
fitScale(pool, F):                                                              // OLS
  if len(pool) < 3 or var(x)==0: return {a: ln(median(mcap/tvl)), b: 1, fallback:true}
  x_i = ln(tvl/F); y_i = ln(mcap/F); b = Σ(x−x̄)(y−ȳ)/Σ(x−x̄)²; a = ȳ − b·x̄
  return {a, b}                                                                  // all 128 → a −1.5045, b 0.5223
vfit(p, fit, F) = F*exp(fit.a + fit.b*ln(p.tvl/F))
implied(p, fit) = max(1, round(vfit(p,fit,F) * G(p)))
```

## lib/model.ts [M]: odds
```
band(age) = age==null ? -1 : index of the first bound in K3.bands that age < bound, else 6   // future date → age 0 → band 0
tok(p)    = recordsToken(p)                                                       // v1 definition
fitRates(train, keyFn):  g = mean(tok); for each key k: r[k] = (t_k + 6g)/(n_k + 6); return {g, r}
cp(x) = clamp(x, pLo, pHi); lg(x) = ln(x/(1−x)); sg(z) = 1/(1+e^−z)
comb(rc, rb, g) = sg(lg(cp(rc)) + lg(cp(rb)) − lg(g))
share(p, C, B)  = cp(comb(C.r[cat(p)] ?? C.g, B.r[band(p)] ?? B.g, C.g))         // tested predictor, current token status
fitOdds(all):   C = fitRates(all, cat); B = fitRates(all, band)
                iso[k] = max(B.r[0..k]) for k = 0..6; plateau = iso[6]
odds(p, O):     // eventual launch odds for a protocol with no token (stationarity assumption)
  rb  = band(p)==-1 ? B.r[-1] : iso[band(p)]
  now = comb(rc, rb, g); end = comb(rc, plateau, g)
  return clamp((end − now)/(1 − now), oMin, pHi)
  // check: steakhouse-financial rc .1843, rb .4088 → now .1138, end .3996, O .3225
ev(p) = max(1, round(implied(p) * odds(p)))                                        // displayed EV. Live tokens: O ≡ 1
```

## lib/model.ts [M]: heldout(snap) → checks
```
miss(rows, f) = median(|ln(f(p)/p.mcap)|); show as ×exp(.)
VALUE (pool = priced, s = 0..19; halves H0, H1 by valueSplit):
  for (tr,te) in [(H0,H1),(H1,H0)]:
    fit = fitScale(tr); lvl = median(ln(mcap/tvl) over tr)
    variants on te:
      shipped   vfit·G
      dropSlope tvl·exp(lvl)·G
      dropG     vfit
      +Mcat     shipped · m_cat/m_all        // v1 shrunk multiple, fitted on tr
      +A        shipped · A_v1(age)
      +B        shipped · B_v1(chains)
      +noise    shipped · (0.75 + 0.5·u(slug, s==0 ? seed : 300+s))   // primary: seeds 0..19
      starter   tvl·0.25
  keepTerm(drop variant) = on BOTH halves miss(drop) > miss(shipped)
  addTerm(variant)       = on BOTH halves miss(variant) < miss(shipped)
  count passes over the 20 splits; KEPT iff it passes at s=0 AND count ≥ 15
  pooled blind: each row predicted by the fit from its other half (s=0); miss(ours) vs miss(starter)
  walk-forward: dates = sorted listed_at of pool rows that have one; cut = dates[floor(n/2)]
                train = listed < cut, test = listed ≥ cut; fit on train; miss on test, ours vs starter
ODDS (pool = all 758, halves by oddsSplit):
  logloss(te, q) = mean(−y ln q − (1−y) ln(1−q)); brier = mean((q−y)²)
  predictors fitted on tr: base cp(g); cat cp(C.r); age cp(B.r); both share(); noiseCat: fitRates by floor(20·u(slug,s)), s = 0..19
  keep: cat iff loss(age-only) > loss(both) on both halves; age iff loss(cat-only) > loss(both)
  noise-add: both + fitRates(floor(5·u(slug,500+s))) helps on both halves?   (expect 2/20)
  walk-forward: cut = median listed_at of all 758 (2025-01-06); report base vs cat only, and print
                "age term not testable walk-forward: test ages lie outside train"
return checks = {value:{table, passes, pooled, starterPooled, walk, starterWalk, noiseSeedsImproving},
                 odds:{table, passes, noiseSeedsBeatingBase, walk}}
expected on this snapshot (assert in the dev test, not in main):
  pooled ×3.4838 vs ×4.9105; walk ×3.0437 vs ×4.1403; passes slope 19, G 4, Mcat 3, A 4, B 2, noise 3;
  odds cat 19, age 20, noise-add 2; 0/20 noise seeds improve both value halves
```

## lib/farm.ts (changes only)
```
each step gains {day, tx}; tx = the step's gas multiple:
  1 fund      day 0          tx 2
  2 verify    day 0          tx 0
  3 core      day 1 (rwa: day 1, plus "+1–3 days KYC")   tx 2
  4 weekly    day 7..hold    tx weeks
  5 breadth   day 2          tx 2
  6 exit      day 0..hold    tx 1
  7 close     day hold       tx 0
txs = Σ tx (= 7 + weeks; v1 used 4 + weeks)
capital = max(tier, ceil50(gas*txs/0.02))
cost_usd = gas*tx (+ v1 fees and bridge)
stepString appends " Day {day}. {tx} tx." before Cost. Must stay ≤600 chars; the gate requires 20..600.
totals  = {spend: Σcost_usd, capital, tx: txs, hours: Σminutes/60, hold}       // spend excludes capital
verdict(row, allRows):                          // computed after ranking, from the plan and EV only
  spendPerM = spend / (ev/1e6); hoursPerM = hours / (ev/1e6)
  cheaperThan = count(other rows with larger spendPerM)   // "cheaper than N of 197"
  band = cheaperThan ≥ 0.75·197 ? "cheap" : ≥ 0.25·197 ? "typical" : "costly"
  text "Spend $X per $1M EV · H h per $1M EV · cheaper than N of 197 plans"
```

## lib/board.ts (changes only)
```
row += {implied, odds (4 d.p.), ev, share_now, lane:"watchlist"|"early", peers, totals, verdict}
board.json: model_version "radar-3"; implied_value_usd = implied; extra keys implied_usd, launch_odds and ev
sort rows by implied desc, then slug asc
// The bounty defines implied value conditional on issuance. EV is displayed separately.
peers(p): cand = priced, minus CEX, minus p
  same = cand with same category, sorted by |ln(tvl/p.tvl)| then slug
  rest = the other categories, same order
  take 3 from same+rest; each peer {slug, name, category, tvl, mcap, ratio, vfit, sameCat}
lanes = {watchlist: 40, early: rank−watchlist (158), trades: live (416), aside: aside (144)}
  assert sum == protocols.length, and every slug appears in exactly one lane
data.js += {fit:{a,b}, odds:{g, cats, bands, iso, plateau, unknownRate},
            pool: all 758 as [slug, catIdx, tvl, mcap|0, change_7d|null, listed_at|null, nChains, tok 0/1],
            checks (from heldout), selfcheck:{identical}, lanes}
gateCheck: unchanged. Also check 0 < odds ≤ 1, and ev ≤ implied.
```

## main.ts (changes only)
```
build(snap) → {boardText, dataText}          // pure; the whole v1 pipeline plus heldout, odds and peers
A = build(snap); B = build(snap); identical = A.boardText===B.boardText && A.dataText===B.dataText
if !identical: stderr, exit 1
write data.js with selfcheck.identical = true. The check runs before writing, so the second build
  embeds the flag: compare first, then set the flag, then serialise once more.
gateCheck → write → copy → dossier (unchanged)
```

## dashboard/model.js [M]
```
window.RadarModel = { fnv, u, half0, valueSplit, oddsSplit, median, G, fitScale, vfit, implied,
  fitRates, comb, share, fitOdds, odds, ev, heldout, peers, verdict, fmt* }
All of these are rebuilt from D.pool, never copied from D.checks.
recheck(D):
  fit2 = fitScale(priced(D.pool)); odds2 = fitOdds(D.pool); chk2 = heldout(D.pool)
  mismatches = rows where |ev(row) − row.ev| > 1 or |implied(row) − row.implied| > 1
  same = every chk2 number equals D.checks to 4 d.p.
  laneSum = Σ D.lanes == D.pool.length
  return {mismatches, same, laneSum, fit2, chk2}
Cache the result. heldout costs about 20 splits × 8 variants × 128 rows plus 20 × 758 rows: under 50 ms.
```

## dashboard/app.js (changes only)
```
integrityStrip(R) (under the KPI strip, every view):
  "{N} rows · watchlist {covered}/40 · 758 = 40+158+416+144 {✓} · recompute {mismatches}/198 {✓} ·
   held-out ×{pooled} vs starter ×{starter} · walk-forward ×{walk} vs ×{sw} ·
   noise control fails {✓} · build ran twice, identical {✓}"
  ✓ only if the page's own number agrees with data.js; otherwise ✗ in red
board table:
  columns # · Protocol · Category · TVL · 7d vs cat · Age · Implied · Odds (% bar) · EV (bar) · Verdict band
  sort by any column; default sort implied value descending, as on board.json
detail:
  waterfall TVL → V_fit (a, b) → ×G → implied → ×O (r_c, r_k, now→end) → EV ✓
  peers card: 3 rows; "other category" tag when sameCat is false
  farm table: step · day · tx · cost · time; totals line; verdict line
ledger tab: four lane cards (count, TVL sum, reason legend); a table of all 758 with a lane filter;
  the footer sums the lanes
model tab: formula; the value ablation table with passes/20; the odds table; walk-forward; assumptions
  (stationarity, survivorship, G declared not fitted, the ≥15/20 bar chosen after seeing the noise rate)
sandbox: sliders for b (0.3–1.0), gAmp, oMin; recompute implied/EV and the rank it would hold
```

## Dev-only test (scripts/check-v2.mjs, not shipped)
```
run main twice → cmp; gate rows; assert the expected numbers in heldout (above), steakhouse-financial implied 96,239,518 and EV 31,040,860,
re7-labs implied 9,985,990 and EV 3,220,857, 198 distinct implied values, watchlist covered, dashboard ≤ 55 KB, all 3 screenshots 300–330 KB
mutation: replace b in model.js with 1 → in headless page, the strip shows ✗
```
