import { rebuildPlans } from './farm.js';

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

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const mean = (xs) => sum(xs) / xs.length;
export function median(xs) {
  const sorted = [...xs].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
export const slugOrder = (a, b) => Number(a.slug > b.slug) - Number(a.slug < b.slug);
const cat = (p) => p.category ?? 'Other';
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
export function A(p) {
  if (p.age === null) return 0.8;
  if (p.age < 365) return 0.55 + 0.45 * p.age / 365;
  return Math.max(0.7, 1 - 0.3 * Math.max(0, p.age - 730) / 1095);
}
export const implied = (p, fit, floor, growth, amp, aOn = true) =>
  Math.max(1, Math.round(vfit(p, fit, floor) * G(p, growth, amp) * (aOn ? A(p) : 1)));

export function unpack(pool, categories, asOf) {
  const date = Date.parse(asOf);
  return pool.map(([slug, category, tvl, mcap, growth, listed, chains, token]) => ({
    slug, category: categories[category].name, tvl, mcap, growth, listed, chains, token,
    age: listed && Number.isFinite(Date.parse(listed)) ? Math.max(0, Math.floor((date - Date.parse(listed)) / 86400000)) : null,
  }));
}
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
function ols(matrix, y) {
  const columns = matrix[0].length;
  const system = Array.from({ length: columns }, (_, i) =>
    Array.from({ length: columns + 1 }, (_, j) =>
      matrix.reduce((total, row, k) => total + row[i] * (j === columns ? y[k] : row[j]), i === j ? 1e-9 : 0)));
  for (let i = 0; i < columns; i++) {
    let pivot = i;
    for (let j = i + 1; j < columns; j++) {
      if (Math.abs(system[j][i]) > Math.abs(system[pivot][i])) pivot = j;
    }
    [system[i], system[pivot]] = [system[pivot], system[i]];
    const row = system[i].map((v) => v / system[i][i]);
    system[i] = row;
    for (let j = 0; j < columns; j++) {
      if (j !== i) system[j] = system[j].map((v, k) => v - system[j][i] * row[k]);
    }
  }
  return system.map((row) => row[columns]);
}

function valueFold(train, test, floor, growth, seed) {
  const fit = fitScale(train, floor);
  const level = Math.exp(median(train.map(logRatio)));
  const x = (p) => Math.log(p.tvl / floor);
  const target = train.map((p) => Math.log(p.mcap / floor));
  const years = median(train.flatMap((p) => p.age === null ? [] : [p.age / 365])) || 0;
  const straight = (p) => vfit(p, fit, floor);
  const tilt = (p) => G(p, growth) * A(p);
  const predict = (p) => straight(p) * tilt(p);
  const slopes = [];
  train.forEach((p, i) => {
    for (let j = 0; j < i; j++) {
      const dx = x(p) - x(train[j]);
      if (dx !== 0) slopes.push((target[i] - target[j]) / dx);
    }
  });
  const b = median(slopes) || fit.b;
  const robust = { b, a: median(train.map((p, i) => target[i] - b * x(p))) || fit.a };
  const shapes = {
    hinge: (p) => [1, x(p), Math.max(0, x(p))],
    quad: (p) => [1, x(p), x(p) ** 2],
    logAge: (p) => [1, x(p), Math.log(0.25 + (p.age === null ? years : p.age / 365))],
    ageBand: (p) => [1, x(p), Number(p.age >= 365 && p.age < 730),
      Number(p.age >= 730 && p.age < 1095), Number(p.age === null || p.age >= 1095)],
    noiseReg: (p) => [1, x(p), u(p.slug, 700 + seed)],
  };
  const variants = {
    shipped: predict,
    dropSlope: (p) => p.tvl * level * tilt(p),
    dropG: (p) => straight(p) * A(p),
    dropA: (p) => straight(p) * G(p, growth),
    noise: (p) => predict(p) * (0.75 + 0.5 * u(p.slug, seed ? 300 + seed : 0)),
    starter,
    theilSen: (p) => vfit(p, robust, floor) * tilt(p),
  };
  for (const [key, features] of Object.entries(shapes)) {
    const weights = train.length ? ols(train.map(features), target) : [];
    variants[key] = (p) => floor * Math.exp(sum(weights.map((w, i) => w * features(p)[i]))) * tilt(p);
  }
  return {
    table: Object.fromEntries(Object.entries(variants).map(([k, f]) => [k, median(errors(test, f))])),
    noise: seed ? [] : splits.map((s) => median(errors(test, (p) => predict(p) * (0.75 + 0.5 * u(p.slug, s))))),
    blind: errors(test, predict),
    baseline: errors(test, starter),
  };
}

export function heldout(rows, floor, growth = gMedians(rows)) {
  const pool = priced(rows);
  const results = splits.map((s) => folds(pool, valueSplit, s)
    .map(([train, test]) => valueFold(train, test, floor, growth, s)));
  const [primary] = results;
  const contrast = (key, sign) => (pair) =>
    both(pair, ({ table }) => sign * (table[key] - table.shipped) > 0);
  const count = (key, sign) => results.filter(contrast(key, sign)).length;
  const slope = count('dropSlope', 1);
  const tiltEffect = (key) => ({ helps: count(key, 1), hurts: count(key, -1) });
  const walk = chronological(pool);
  const predictor = (fit) => (p) => vfit(p, fit, floor) * G(p, growth) * A(p);
  const full = predictor(fitScale(pool, floor));
  return {
    table: primary.map((f) => f.table),
    splitCount: splits.length,
    primarySizes: primary.map((f) => f.blind.length),
    passes: {
      slope, keepSlope: contrast('dropSlope', 1)(primary) && slope >= 15,
      G: tiltEffect('dropG'), A: tiltEffect('dropA'), noise: tiltEffect('noise'),
    },
    shapes: Object.fromEntries(['dropSlope', 'theilSen', 'hinge', 'quad', 'logAge', 'ageBand', 'noiseReg', 'starter']
      .map((key) => [key, count(key, -1)])),
    pooled: Math.exp(median(primary.flatMap((f) => f.blind))),
    starterPooled: Math.exp(median(primary.flatMap((f) => f.baseline))),
    walk: Math.exp(median(errors(walk.test, predictor(fitScale(walk.train, floor))))),
    starterWalk: Math.exp(median(errors(walk.test, starter))),
    walkCut: walk.cut, train: walk.train.length, test: walk.test.length,
    noiseSeedsImproving: splits.filter((s) => both(primary, (f) => f.noise[s] < f.table.shipped)).length,
    inSample: Math.exp(median(errors(pool, full))),
    medianRatio: Math.exp(median(pool.map((p) => Math.log(full(p) / p.mcap)))),
  };
}

export function peers(p, pool, fit, floor) {
  const distance = (q) => p.tvl > 0 ? Math.abs(Math.log(q.tvl / p.tvl)) : Infinity;
  return pool.filter((q) => q.category === p.category && q.slug !== p.slug)
    .sort((a, b) => distance(a) - distance(b) || slugOrder(a, b))
    .slice(0, 3)
    .map((q) => ({
      slug: q.slug, name: q.name, category: q.category, tvl: q.tvl, mcap: q.mcap,
      ratio: q.mcap / q.tvl, vfit: vfit(q, fit, floor),
    }));
}
export function score(p, fit, floor, growth, { b = fit.b, gAmp, aOn = true } = {}) {
  const curve = { ...fit, b };
  return {
    vfit: vfit(p, curve, floor), G: G(p, growth, gAmp), A: aOn ? A(p) : 1,
    implied: implied(p, curve, floor, growth, gAmp, aOn),
  };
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
  const checks = heldout(pool, floor, growth);
  const peerNames = new Map([...D.rows, ...D.live, ...D.aside].map((r) => [r.slug, r.name]));
  const points = priced(pool).map((p) => ({ ...p, name: peerNames.get(p.slug) }));
  const scores = new Map(D.rows.map((r) => [r.slug, score(bySlug.get(r.slug), fit, floor, growth)]));
  const badValues = new Set(D.rows.filter((r) => Math.abs(scores.get(r.slug).implied - r.implied) > 1 ||
    !sameNumbers(peers(bySlug.get(r.slug), points, fit, floor), r.peers)).map((r) => r.slug));
  const watch = new Set(D.watchlist);
  const covered = new Set(D.rows.filter((r) => watch.has(r.slug)).map((r) => r.slug)).size;
  const plans = rebuildPlans(D, growth);
  return {
    fit, checks, bySlug, growth, scores, covered, watchlist: watch.size, priced: points.length,
    early: D.rows.length - covered, plans, planMismatches: plans.mismatches,
    badValues, mismatches: badValues.size,
    valueSame: sameNumbers(checks, D.checks) && sameNumbers(fit, D.fit),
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
