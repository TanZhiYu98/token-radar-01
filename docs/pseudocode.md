# token-radar-01: pseudocode

Pseudocode only. The implementer writes every line fresh: no starter code is copied. Only `vendor/makefun-board.ts` is copied unchanged. Node 22 stdlib, TypeScript run directly.

## main.ts
```
OUT  = --output arg ?? env MAKEFUN_OUTPUT_DIR ?? "/output"
IN   = --input arg ?? "/input"  (if it ends with .json use it as is, else join(IN,"snapshot.json"))
snap = parseSnapshot(readFile(IN))                 // throws → stderr, exit 2
uni  = classify(snap)                              // {rank[], live[], aside[]}
cal  = calibrate(snap)
scored = uni.rank.map(p => ({p, f: score(p, snap, cal, K)}))
sort scored by f.implied desc, then p.slug asc
rows = scored.map((s,i) => boardRow(s, i+1, snap, cal))   // includes farm plan
err = gateCheck(rows, snap); if err → stderr, exit 1
mkdir OUT
write OUT/board.json  = JSON.stringify({model_version:"radar-2", as_of, rows: rows.map(publicRow)}) + "\n"
write OUT/data.js     = "window.RADAR=" + JSON.stringify(buildData(snap, uni, cal, rows)) + ";\n"
copyDir(here/dashboard → OUT/dashboard)            // recursive, sorted names, skip dot names, regular files only
shots = copyDir(here/screenshots → OUT/screenshots); require 3 ≤ count ≤ 4
write OUT/dossier.json = buildDossier(OUT, {text_max_bytes:65536, screenshots:{max:4,max_bytes:524288}, dashboard:{max_files:400,max_bytes:4194304}})
print one summary line: counts (198 ranked / 416 live / 144 aside) and paths
```

## lib/snapshot.ts: parseSnapshot(text)
```
JSON.parse; require as_of YYYY-MM-DD, floor_usd positive int, protocols array, watchlist string array
for each protocol: require string slug and name, and finite tvl_usd
  normalise: category string|null; chains string[] (non-strings dropped); change_7d finite|null;
             mcap_usd finite|null; listed_at YYYY-MM-DD|null; gecko_id/symbol string|null
ageDays(as_of, listed_at) = null if missing/unparseable else max(0, floor((as_of − listed)/86400000))
```

## lib/universe.ts
```
EXCL_CATS = {Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked BTC, CEX}
VERSION   = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/
WRAPWORD  = /\b(wrapped|staked|staking)\b/i
EXCHANGE  = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)/
recordsToken(p) = p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null
classify(snap):
  W = Set(watchlist)
  for p in protocols (already slug-sorted):
    if W.has(p.slug)              → rank           // the house list always wins
    elif recordsToken(p)          → live
    elif category ∈ EXCL_CATS     → aside, reason "category: <cat>"
    elif VERSION.test(name)       → aside, reason "versioned name"
    elif WRAPWORD.test(name)      → aside, reason "wrapped/staked product"
    elif EXCHANGE.test(name)      → aside, reason "exchange product"
    elif tvl_usd <= 0             → aside, reason "no TVL"
    else                          → rank
  expect rank=198, live=416, aside=144 on this snapshot (log the counts, do not assert them)
stem(slug) = slug.split("-")[0]
tokenStems = Set(stem(p.slug) for p in live)
```

## lib/model.ts
```
K = {elasticity:0.85, shrink:6, mMin:0.05, mMax:1.5, gAmp:0.30, gScale:25, gMinReports:5,
     aYoung:0.55, aRampDays:365, aPeakEnd:730, aDecayDays:1095, aFloor:0.70, aUnknown:0.80,
     bPerDoubling:0.05, bMax:1.25, sFamily:0.60}

median(xs): sort numeric ascending; odd → middle; even → mean of the two middle values

calibrate(snap):
  pool = protocols with mcap_usd > 0 and tvl_usd > 0            // 128
  lnAll = median(ln(mcap/tvl) over pool)                         // ln 0.2136
  gAll  = median(change_7d over all non-null)                    // −8.23335
  for each category c that appears (null → key "Other"):
    x = [ln(mcap/tvl) for pool with category c]; n = len(x)
    m = n>0 ? exp((n*median(x) + K.shrink*lnAll)/(n+K.shrink)) : exp(lnAll)
    cats[c] = {n, raw: n>0 ? exp(median(x)) : null, m: clamp(m, mMin, mMax),
               gN, gMed: (gN ≥ 5 ? median(change_7d in c) : gAll), count, ranked}
  return {lnAll, mAll: exp(lnAll), gAll, cats, tokenStems, floor: snap.floor_usd}

score(p, snap, cal, K):
  F = cal.floor
  tEff = F * (p.tvl_usd / F) ** K.elasticity
  cat  = cal.cats[p.category ?? "Other"] ?? {m: clamp(cal.mAll), gMed: cal.gAll}
  d = p.change_7d === null ? 0 : p.change_7d − cat.gMed
  G = 1 + K.gAmp * tanh(d / K.gScale)
  age = ageDays(as_of, p.listed_at)
  A = age===null ? aUnknown
      : age < 365  ? aYoung + (1−aYoung)*age/365
      : age <= 730 ? 1
      : max(aFloor, 1 − (1−aFloor)*(age−730)/aDecayDays)
  B = clamp(1 + bPerDoubling * log2(max(1, chains.length)), 1, bMax)
  S = cal.tokenStems.has(stem(p.slug)) ? sFamily : 1
  implied = max(1, round(tEff * cat.m * G * A * B * S))
  return {tEff, m:cat.m, d, G, age, A, B, S, implied}

backtest(live, cal): for each live p with mcap>0 and category ≠ CEX:
  ratio = score(p).implied / mcap; return {n, medianRatio: exp(median(ln ratio)), rows top 40 by mcap}
```
Check: steakhouse-financial → 588,373,614; re7-labs → 16,498,340; falcon-finance model → 337,442,311 (§4 of design.md).

## lib/farm.ts: farmPlan(p, f, cal) → Step[7]
```
GAS = {Ethereum:4.00, Bitcoin:2.00, Tron:1.00, Binance:0.10, Solana:0.01, Sui:0.01, Aptos:0.01, Algorand:0.01,
       Stellar:0.01, Base/Arbitrum/Optimism/Ink/Unichain/Linea/Scroll/Blast/Mode/Mantle/zkSync Era/Monad/Plasma/Sonic:0.05}
       default 0.25   // chain metadata, not protocol names
home  = chains with minimum GAS (ties: first in p.chains); none → "its main chain", gas 0.25
gas   = GAS[home]
hold  = age===null ? 90 : age<180 ? 120 : age<=730 ? 90 : 60          // days
weeks = ceil(hold/7); txs = 4 + weeks
tier  = tvl<25M ? 250 : tvl<100M ? 500 : tvl<1B ? 1000 : 2000
capital = max(tier, ceil50(gas*txs / 0.02))                              // gas ≤ 2% of capital
exitTvl = round to $0.1M of 0.80 * tvl
arch = archetype(category):
  vault    ← Risk Curators, Onchain Capital Allocator, Yield, Yield Aggregator, Liquidity Manager, Staking Pool, Restaking, Governance Incentives, Farm
  lending  ← Lending, Collateral Markets, CDP Manager, Uncollateralized Lending, Interest Rate Derivatives
  stable   ← CDP, Stablecoin Wrapper, Dual-Token Stablecoin
  dex      ← Dexs, OTC Marketplace
  perps    ← Derivatives, Options Vault ;  basis ← Basis Trading
  rwa      ← RWA, CeDeFi, Payments ;  chain ← Chain ;  predict ← Prediction Market ;  cover ← Insurance
  else generic
Steps (each {text, cost_usd, minutes|days}):
 1 Fund: "Fund a fresh wallet on {home} with ${capital} USDC plus ${gas*txs rounded} for gas." cost=gas*2 (+$5 bridge if home≠Ethereum and gas<1), 20 min
 2 Verify: "Open {name} from its DefiLlama page (listed {listed_at|unknown}); confirm TVL near ${tvl} and the 7-day move {g}% vs its {category} median {gMed}%." cost 0, 10 min
 3 Core action by arch, sized ${capital}:
      vault: deposit into its largest USDC vault; lending: supply, then borrow ≤30% LTV in a stable and re-supply;
      stable: mint/acquire, then stake in the savings module; dex: LP the deepest stable pair; perps: deposit margin, one 1x hedged position;
      basis: mint/deposit the yield token; rwa: complete KYC/whitelist, then mint the smallest tranche (+1–3 days);
      chain: bridge in and use 3 native apps; predict: 5 positions of ${capital/5}; cover: buy cover or underwrite ${capital}; generic: deposit
    cost = gas*2 (+ arch fee: dex/perps 0.1% of capital), 20–45 min
 4 Recur: "Once a week for {weeks} weeks: {arch weekly act}." cost=gas*weeks, minutes 10/week, days=hold
 5 Breadth: chains≥2 → "Repeat a ${round50(capital/2)} position on {second-cheapest chain}"; else "Use a second product of {name} (…by arch)". cost gas*2, 15 min
 6 Risk/exit: "Withdraw if TVL drops below ${exitTvl} or a 7-day move is worse than −25%; never sign approvals outside the official app." cost gas*1, 5 min/week
 7 Close: "Total: ${capital} at risk, ≈${sum gas} gas, ≈{sum minutes/60}h hands-on over {hold} days. Claim only from the protocol's own page and log every tx." cost 0, 15 min
stepString(s) = trim(`${s.text} Cost: ${fmtUsd(s.cost_usd)}. Time: ${fmtTime(s)}.`); cut to 600 at a word boundary; must be ≥20 chars
```

## lib/board.ts
```
boardRow(s, rank, snap, cal) = {rank, slug, name, implied_value_usd: f.implied, segment: W.has ? "watchlist":"early",
   category, chains, tvl_usd, change_7d, listed_at, age_days, factors{t_eff,m_cat,g_rel,G,A,B,S} (6 sig figs),
   steps (structured), farm_steps: steps.map(stepString), plan_total{cost_usd, minutes, days}}
publicRow = row without structured steps
gateCheck(rows, snap):
  100 ≤ N ≤ 4000; slugs unique and in protocols; name non-empty
  sorted ranks == 1..N; for i>0: rows[i].implied ≤ rows[i−1].implied; not all implied equal
  every implied a safe integer, 1 ≤ v ≤ 1e14; watchlist ⊆ slugs
  each farm_steps length 3..12, each trimmed length 20..600
buildData = {meta{as_of, source, floor, counts, model_version}, K, cal{mAll,gAll,lnAll},
   categories (sorted by name), rows, live (all 416: slug,name,category,chains,tvl,mcap,symbol,change_7d, model implied),
   aside (144: slug,name,category,tvl,reason), backtest}
```

## dashboard/model.js (shown to the judge; mirrors lib/model.ts)
```
window.RadarModel = { score(row, cats, cal, K) → same factors as lib/model.ts, using row fields;
  fmtUsd(n) → $1.23B / $45.6M / $789K ; fmtPct ; fmtAge }
```

## dashboard/app.js
```
D = window.RADAR; if missing, render "data.js not found" and stop
state from URL: view(board|detail|live|model), slug, q, category, chain, seg(all|watchlist|early), sort, dir, shot
router: on change, history.replaceState(?params); render()
header: radar SVG mark, title, as_of, KPI strip (ranked 198 · watchlist 40/40 ✓ · early 158 · live 416 · aside 144 · back-test 0.88×), tabs
board: search, category <select>, chain <select> (chains by frequency), segment pills, result count, clear button
  table columns: # · Protocol (+W/E/family badges) · Category · Chains · TVL · 7d vs cat · Age · Implied (bar, log width) · Plan cost
  header click toggles sort; row click → detail
detail(slug): title, badges, facts grid; waterfall T_eff → ×M → ×G → ×A → ×B → ×S, each line with its input and a one-line reason;
  "recomputed in page $X ✓ equals board.json" (|diff| ≤ 1, else ✗); rank within category;
  farm plan table (step · cost · time) + totals; sandbox: sliders elasticity 0.6–1.0, gAmp 0–0.5, aFloor 0.4–1, bPerDoubling 0–0.1, M override
  → live recompute of implied + the rank it would hold among the board's values; reset button
live: two sub-tables: Token trades (mcap, mcap/TVL, model at these figures, model÷market) and Set aside (reason); never ranked
model: formula block, constants, category table (n, raw, shrunk M, ĝ), worked example of row #1, back-test note (in-sample)
on load: count rows whose recompute ≠ implied; console.info the count (expect 0)
```

## dashboard/index.html and app.css
```
index.html: <link app.css>, <main id=app>, <script ../data.js>, <script model.js>, <script app.js>. No external URLs.
app.css palette: bg #0a1110, panel #101b18, line #1d2d29, text #d6e3de, dim #7f948d,
  signal #3ef0a1 (pre-token), amber #ffb547 (live/market), red #ff6b6b (negative), blue #6cb8ff (links)
  numbers in ui-monospace; body text in system-ui; 8px spacing scale; sticky table header; bars as gradient divs
  [data-shot] disables transitions and animation
```
