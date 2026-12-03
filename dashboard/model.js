// Shared numerical model. The browser runs this from the compact snapshot,
// and the builder runs it from the same inputs before serializing the board.
const basis = 2166136261;
export function fnv(slug, initial = basis) {
  let hash = initial >>> 0;
  for (let i = 0; i < slug.length; i++) {
    hash = Math.imul(hash ^ slug.charCodeAt(i), 16777619) >>> 0;
  }
  return hash;
}
export const u = (slug, seed) => fnv(slug, basis ^ Math.imul(seed + 1, 2654435761)) / 4294967296;
export const half0 = (slug) => fnv(slug) & 1;
export const valueSplit = (slug, seed) => seed ? Math.trunc(2 * u(slug, seed + 100)) : half0(slug);
export const oddsSplit = (slug, seed) => seed ? Math.trunc(2 * u(slug, seed + 900)) : half0(slug);

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const mean = (xs) => sum(xs) / xs.length;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export function median(xs) {
  const sorted = [...xs].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
export const slugOrder = (a, b) => Number(a.slug > b.slug) - Number(a.slug < b.slug);
const cat = (p) => p.category ?? 'Other';
const tok = (p) => p.token;
const logRatio = (p) => Math.log(p.mcap / p.tvl);
const groups = (rows, key) => {
  const result = new Map();
  for (const row of rows) {
    const k = key(row);
    if (!result.has(k)) result.set(k, []);
    result.get(k).push(row);
  }
  return result;
};
export function gMedians(rows) {
  const reports = rows.filter((p) => p.growth !== null);
  const global = median(reports.map((p) => p.growth));
  const medians = Object.fromEntries([...groups(reports, cat)].map(([key, ps]) =>
    [key, ps.length >= 5 ? median(ps.map((p) => p.growth)) : global]));
  return { global, medians };
}
export const G = (p, growth, amp = 0.30) => p.growth === null ? 1 :
  1 + amp * Math.tanh((p.growth - (growth.medians[cat(p)] ?? growth.global)) / 25);
export const priced = (rows) => rows.filter((p) => p.tvl > 0 && p.mcap > 0).sort(slugOrder);
export function fitScale(rows, floor) {
  const x = rows.map((p) => Math.log(p.tvl / floor));
  const y = rows.map((p) => Math.log(p.mcap / floor));
  const xBar = mean(x);
  const yBar = mean(y);
  const variance = sum(x.map((v) => (v - xBar) ** 2));
  if (rows.length < 3 || variance === 0) {
    return { a: median(rows.map(logRatio)) || 0, b: 1, fallback: true };
  }
  const b = sum(x.map((v, i) => (v - xBar) * (y[i] - yBar))) / variance;
  return { a: yBar - b * xBar, b };
}
export const vfit = (p, fit, floor) => p.tvl > 0 ? floor * Math.exp(fit.a + fit.b * Math.log(p.tvl / floor)) : 0;
export const implied = (p, fit, floor, growth, amp) => Math.max(1, Math.round(vfit(p, fit, floor) * G(p, growth, amp)));

export function unpack(pool, categories, asOf) {
  const date = Date.parse(asOf);
  return pool.map(([slug, category, tvl, mcap, growth, listed, chains, token]) => ({
    slug, category: categories[category].name, tvl, mcap, growth, listed, chains, token,
    age: listed && Number.isFinite(Date.parse(listed)) ? Math.max(0, Math.floor((date - Date.parse(listed)) / 86400000)) : null,
  }));
}
export function band(p) {
  if (p.age === null) return -1;
  const i = [180, 365, 730, 1095, 1460, 1825].findIndex((limit) => p.age < limit);
  return i === -1 ? 6 : i;
}
export function fitRates(rows, key) {
  const g = mean(rows.map(tok));
  const r = Object.fromEntries([...groups(rows, key)].map(([k, ps]) =>
    [k, (sum(ps.map(tok)) + 6 * g) / (ps.length + 6)]));
  return { g, r };
}
const cp = (x) => clamp(x, 0.02, 0.98);
const logit = (x) => Math.log(x / (1 - x));
export const comb = (rc, rb, g) => 1 / (1 + Math.exp(-(logit(cp(rc)) + logit(cp(rb)) - logit(g > 0 && g < 1 ? g : cp(g)))));
const rate = (fit, key) => Object.hasOwn(fit.r, key) ? fit.r[key] : fit.g;
export const share = (p, C, B) => cp(comb(rate(C, cat(p)), rate(B, band(p)), C.g));
export function fitOdds(rows) {
  const C = fitRates(rows, cat);
  const B = fitRates(rows, band);
  const iso = [];
  for (let i = 0; i < 7; i++) iso.push(Math.max(iso[i - 1] ?? 0, rate(B, i)));
  return { g: C.g, cats: C.r, bands: B.r, iso, plateau: iso[6], unknownRate: rate(B, -1) };
}
export function oddsParts(p, fit, floor = 0.05) {
  const rc = Object.hasOwn(fit.cats, cat(p)) ? fit.cats[cat(p)] : fit.g;
  const rb = p.age === null ? fit.unknownRate : fit.iso[band(p)];
  const now = comb(rc, rb, fit.g);
  const end = comb(rc, fit.plateau, fit.g);
  return { rc, rb, now, end, odds: p.token ? 1 : clamp((end - now) / (1 - now), floor, 0.98) };
}
export const odds = (p, fit, floor) => oddsParts(p, fit, floor).odds;
export const ev = (value, probability) => Math.max(1, Math.round(value * probability));

const errors = (rows, predict) => rows.map((p) => Math.abs(Math.log(predict(p) / p.mcap)));
const starter = (p) => p.tvl * 0.25;
const both = (pairs, test) => pairs.every(test);
const splits = Array.from({ length: 20 }, (_, i) => i);
function folds(rows, split, seed) {
  const halves = [[], []];
  for (const p of rows) halves[split(p.slug, seed)].push(p);
  return [halves, [halves[1], halves[0]]];
}
function chronological(rows) {
  const known = rows.filter((p) => p.listed);
  const cut = known.map((p) => p.listed).sort()[Math.floor(known.length / 2)];
  return { cut, train: known.filter((p) => p.listed < cut), test: known.filter((p) => p.listed >= cut) };
}
function legacyAge(age) {
  if (age === null) return 0.8;
  if (age < 365) return 0.55 + (1 - 0.55) * (age / 365);
  return age <= 730 ? 1 : Math.max(0.7, 1 - (1 - 0.7) * ((age - 730) / 1095));
}
function valueFold(train, test, floor, growth, seed) {
  const fit = fitScale(train, floor);
  const level = median(train.map(logRatio));
  const global = Math.exp(level);
  const multiples = new Map([...groups(train, cat)].map(([k, ps]) => [
    k, clamp(Math.exp((ps.length * median(ps.map(logRatio)) + 6 * level) / (ps.length + 6)), 0.05, 1.5),
  ]));
  const straight = (p) => vfit(p, fit, floor);
  const predict = (p) => straight(p) * G(p, growth);
  const variants = {
    shipped: predict,
    dropSlope: (p) => p.tvl * global * G(p, growth),
    dropG: straight,
    Mcat: (p) => predict(p) * ((multiples.get(cat(p)) ?? clamp(global, 0.05, 1.5)) / global),
    A: (p) => predict(p) * legacyAge(p.age),
    B: (p) => predict(p) * clamp(1 + 0.05 * Math.log2(Math.max(1, p.chains)), 1, 1.25),
    noise: (p) => predict(p) * (0.75 + 0.5 * u(p.slug, seed ? 300 + seed : 0)),
    starter,
  };
  return {
    table: Object.fromEntries(Object.entries(variants).map(([k, f]) => [k, median(errors(test, f))])),
    noise: seed ? [] : splits.map((s) => median(errors(test, (p) => predict(p) * (0.75 + 0.5 * u(p.slug, s))))),
    blind: errors(test, predict), baseline: errors(test, starter),
  };
}
function loss(rows, predict) {
  const estimates = rows.map((p) => [tok(p), predict(p)]);
  return {
    log: mean(estimates.map(([y, q]) => -y * Math.log(q) - (1 - y) * Math.log(1 - q))),
    brier: mean(estimates.map(([y, q]) => (q - y) ** 2)),
  };
}
function oddsFold(train, test, seed) {
  const C = fitRates(train, cat);
  const B = fitRates(train, band);
  const fake = (s) => (p) => Math.floor(20 * u(p.slug, s));
  const extra = (p) => Math.floor(5 * u(p.slug, 500 + seed));
  const E = fitRates(train, extra);
  const noise = (seed ? [] : splits).map((s) => {
    const key = fake(s);
    const fit = fitRates(train, key);
    return loss(test, (p) => cp(rate(fit, key(p))));
  });
  return {
    base: loss(test, () => cp(C.g)),
    cat: loss(test, (p) => cp(rate(C, cat(p)))),
    age: loss(test, (p) => cp(rate(B, band(p)))),
    both: loss(test, (p) => share(p, C, B)),
    ...(seed ? {} : { noiseCat: noise[0] }),
    noiseAdd: loss(test, (p) => cp(comb(share(p, C, B), rate(E, extra(p)), C.g))),
    noise,
  };
}
export function heldout(rows, floor, growth = gMedians(rows)) {
  const pool = priced(rows);
  const vf = splits.map((s) => folds(pool, valueSplit, s).map(([tr, te]) => valueFold(tr, te, floor, growth, s)));
  const of = splits.map((s) => folds(rows, oddsSplit, s).map(([tr, te]) => oddsFold(tr, te, s)));
  const passValue = (k, direction) => vf.map((pair) => both(pair, ({ table }) => direction * (table[k] - table.shipped) > 0));
  const passOdds = (k, direction) => of.map((pair) => both(pair, (t) => direction * (t[k].log - t.both.log) > 0));
  const summarize = (tests) => Object.fromEntries(Object.entries(tests).map(([k, passes]) =>
    [k, { count: passes.filter(Boolean).length, primary: passes[0], kept: passes[0] && passes.filter(Boolean).length >= 15 }]));
  const valueWalk = chronological(pool);
  const fit = fitScale(valueWalk.train, floor);
  const fitted = (p) => vfit(p, fit, floor) * G(p, growth);
  const oddsWalk = chronological(rows);
  const C = fitRates(oddsWalk.train, cat);
  const full = fitScale(pool, floor);
  return {
    value: {
      table: vf[0].map((f) => f.table),
      passes: summarize({
        slope: passValue('dropSlope', 1), G: passValue('dropG', 1), Mcat: passValue('Mcat', -1),
        A: passValue('A', -1), B: passValue('B', -1), noise: passValue('noise', -1), starter: passValue('starter', 1),
      }),
      pooled: Math.exp(median(vf[0].flatMap((f) => f.blind))),
      starterPooled: Math.exp(median(vf[0].flatMap((f) => f.baseline))),
      walk: Math.exp(median(errors(valueWalk.test, fitted))),
      starterWalk: Math.exp(median(errors(valueWalk.test, starter))),
      walkCut: valueWalk.cut, train: valueWalk.train.length, test: valueWalk.test.length,
      noiseSeedsImproving: splits.filter((s) => both(vf[0], (f) => f.noise[s] < f.table.shipped)).length,
      inSample: Math.exp(median(errors(pool, (p) => vfit(p, full, floor) * G(p, growth)))),
      medianRatio: Math.exp(median(pool.map((p) => Math.log(vfit(p, full, floor) * G(p, growth) / p.mcap)))),
    },
    odds: {
      table: of[0].map(({ noise, ...table }) => table),
      passes: summarize({ cat: passOdds('age', 1), age: passOdds('cat', 1), noise: passOdds('noiseAdd', -1) }),
      noiseSeedsBeatingBase: splits.filter((s) => both(of[0], (f) => f.noise[s].log < f.base.log)).length,
      walk: {
        cut: oddsWalk.cut, train: oddsWalk.train.length, test: oddsWalk.test.length,
        trainRate: C.g, testRate: mean(oddsWalk.test.map(tok)),
        base: loss(oddsWalk.test, () => cp(C.g)),
        cat: loss(oddsWalk.test, (p) => cp(rate(C, cat(p)))),
      },
    },
  };
}

export function peers(p, pool, fit, floor) {
  const distance = (q) => p.tvl > 0 ? Math.abs(Math.log(q.tvl / p.tvl)) : Infinity;
  return pool.filter((q) => q.category !== 'CEX' && q.slug !== p.slug)
    .map((q) => ({ ...q, sameCat: cat(p) === cat(q) }))
    .sort((a, b) => Number(b.sameCat) - Number(a.sameCat) || distance(a) - distance(b) || slugOrder(a, b))
    .slice(0, 3)
    .map((q) => ({
      slug: q.slug, name: q.name, category: q.category, tvl: q.tvl, mcap: q.mcap,
      ratio: q.mcap / q.tvl, vfit: vfit(q, fit, floor), sameCat: q.sameCat,
    }));
}
export function verdict(row, rows) {
  const spendPerM = row.totals.spend / (row.ev / 1e6);
  const hoursPerM = row.totals.hours / (row.ev / 1e6);
  const cheaperThan = rows.filter((r) => r.slug !== row.slug && r.totals.spend / (r.ev / 1e6) > spendPerM).length;
  const fasterThan = rows.filter((r) => r.slug !== row.slug && r.totals.hours / (r.ev / 1e6) > hoursPerM).length;
  const others = rows.length - 1;
  const band = cheaperThan >= 0.75 * others ? 'cheap' : cheaperThan >= 0.25 * others ? 'typical' : 'costly';
  return { spendPerM, hoursPerM, cheaperThan, fasterThan, others, band };
}
export function score(p, fit, launch, floor, growth, overrides = {}) {
  const curve = { ...fit, b: overrides.b ?? fit.b };
  const value = implied(p, curve, floor, growth, overrides.gAmp);
  const parts = oddsParts(p, launch, overrides.oMin);
  return { ...parts, vfit: vfit(p, curve, floor), G: G(p, growth, overrides.gAmp), implied: value, ev: ev(value, parts.odds) };
}

function sameNumbers(a, b) {
  if (typeof a === 'number') return typeof b === 'number' && a.toFixed(4) === b.toFixed(4);
  if (a && typeof a === 'object') return b && Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every((k) => sameNumbers(a[k], b[k]));
  return a === b;
}
export function recheck(D) {
  const floor = D.meta.floor;
  const pool = unpack(D.pool, D.categories, D.meta.as_of);
  const bySlug = new Map(pool.map((p) => [p.slug, p]));
  const growth = gMedians(pool);
  const fit = fitScale(priced(pool), floor);
  const launch = fitOdds(pool);
  const checks = heldout(pool, floor, growth);
  const peerNames = new Map([...D.rows, ...D.live, ...D.aside].map((r) => [r.slug, r.name]));
  const points = priced(pool).map((p) => ({ ...p, name: peerNames.get(p.slug) }));
  const scores = new Map(D.rows.map((r) => [r.slug, score(bySlug.get(r.slug), fit, launch, floor, growth)]));
  const mismatches = D.rows.filter((r) => {
    const s = scores.get(r.slug);
    return Math.abs(s.implied - r.implied) > 1 || Math.abs(s.ev - r.ev) > 1 ||
      s.odds.toFixed(4) !== r.odds.toFixed(4) || !sameNumbers(verdict(r, D.rows), r.verdict) ||
      !sameNumbers(peers(bySlug.get(r.slug), points, fit, floor), r.peers);
  }).length;
  const watch = new Set(D.watchlist);
  const covered = new Set(D.rows.filter((r) => watch.has(r.slug)).map((r) => r.slug)).size;
  const lanes = { watchlist: covered, early: D.rows.length - covered, trades: pool.filter(tok).length, aside: D.aside.length };
  const laneSlugs = [...D.rows, ...D.live, ...D.aside].map((r) => r.slug);
  const laneSum = sum(Object.values(lanes)) === pool.length && sameNumbers(lanes, D.lanes) &&
    new Set(laneSlugs).size === pool.length && laneSlugs.every((slug) => bySlug.has(slug));
  return {
    fit, launch, checks, bySlug, growth, scores, mismatches, covered, lanes, laneSum,
    valueSame: sameNumbers(checks.value, D.checks.value),
    oddsSame: sameNumbers(checks.odds, D.checks.odds),
    same: sameNumbers(fit, D.fit) && sameNumbers(launch, D.odds),
  };
}

export function fmtUsd(n) {
  if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
  if (n >= 1) return '$' + Math.round(n).toLocaleString('en-US');
  return '$' + n.toFixed(2);
}
export const fmtPct = (x) => (x >= 0 ? '+' : '') + x.toFixed(1) + '%';
export function fmtAge(days) {
  if (days === null) return 'unknown';
  if (days < 30) return days + 'd';
  if (days < 365) return (days / 30).toFixed(0) + 'mo';
  return (days / 365).toFixed(1) + 'y';
}
export const fmtNum = (x, digits = 4) => Number(x.toPrecision(digits)).toString();
if (typeof window !== 'undefined') window.RadarModel = {
  fnv, u, half0, valueSplit, oddsSplit, median, G, gMedians, priced, fitScale, vfit, implied, band,
  fitRates, comb, share, fitOdds, odds, oddsParts, ev, heldout, peers, verdict, score, recheck, fmtUsd, fmtPct, fmtAge, fmtNum,
};
