// Value model "radar-2": implied = T_eff x M_cat x G x A x B x S.
// Every factor is a snapshot figure; no protocol name is hard-coded.
// Written fresh from docs/pseudocode.md. dashboard/model.js mirrors score().

import { ageDays, type Protocol, type Snapshot } from './snapshot.ts';
import { recordsToken, stem, tokenStems } from './universe.ts';

export const K = {
  elasticity: 0.85,
  shrink: 6,
  mMin: 0.05,
  mMax: 1.5,
  gAmp: 0.3,
  gScale: 25,
  gMinReports: 5,
  aYoung: 0.55,
  aRampDays: 365,
  aPeakEnd: 730,
  aDecayDays: 1095,
  aFloor: 0.7,
  aUnknown: 0.8,
  bPerDoubling: 0.05,
  bMax: 1.25,
  sFamily: 0.6,
} as const;

export interface CategoryCalib {
  n: number;
  raw: number | null;
  m: number;
  gN: number;
  gMed: number;
}

export interface Calib {
  lnAll: number;
  mAll: number;
  gAll: number;
  cats: Record<string, CategoryCalib>;
  tokenStems: Set<string>;
  floor: number;
}

export interface Factors {
  tEff: number;
  m: number;
  d: number;
  G: number;
  age: number | null;
  A: number;
  B: number;
  S: number;
  implied: number;
}

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  if (s.length === 0) return NaN;
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/** Category multiples from the snapshot's own live tokens, shrunk toward the global median. */
export function calibrate(snap: Snapshot): Calib {
  const pool = snap.protocols.filter((p) => (p.mcap_usd ?? 0) > 0 && p.tvl_usd > 0);
  const lnAll = median(pool.map((p) => Math.log(p.mcap_usd! / p.tvl_usd)));
  const gAll = median(
    snap.protocols.map((p) => p.change_7d).filter((g): g is number => g !== null),
  );
  const cats: Record<string, CategoryCalib> = {};
  const byCat = new Map<string, Protocol[]>();
  for (const p of snap.protocols) {
    const key = p.category ?? 'Other';
    const arr = byCat.get(key) ?? [];
    arr.push(p);
    byCat.set(key, arr);
  }
  for (const [key, members] of [...byCat.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const x = members
      .filter((p) => (p.mcap_usd ?? 0) > 0 && p.tvl_usd > 0)
      .map((p) => Math.log(p.mcap_usd! / p.tvl_usd));
    const n = x.length;
    const med = n > 0 ? median(x) : lnAll;
    const m = clamp(Math.exp((n * med + K.shrink * lnAll) / (n + K.shrink)), K.mMin, K.mMax);
    const gVals = members.map((p) => p.change_7d).filter((g): g is number => g !== null);
    cats[key] = {
      n,
      raw: n > 0 ? Math.exp(med) : null,
      m,
      gN: gVals.length,
      gMed: gVals.length >= K.gMinReports ? median(gVals) : gAll,
    };
  }
  return {
    lnAll,
    mAll: Math.exp(lnAll),
    gAll,
    cats,
    tokenStems: tokenStems(snap.protocols.filter((p) => p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null)),
    floor: snap.floor_usd,
  };
}

/** Score one protocol. `asOf` is the snapshot's date, for the age factor. */
export function score(p: Protocol, asOf: string, cal: Calib): Factors {
  const F = cal.floor;
  const tEff = F * Math.pow(p.tvl_usd / F, K.elasticity);
  const cat = cal.cats[p.category ?? 'Other'] ?? { m: clamp(cal.mAll, K.mMin, K.mMax), gMed: cal.gAll };
  const d = p.change_7d === null ? 0 : p.change_7d - cat.gMed;
  const G = 1 + K.gAmp * Math.tanh(d / K.gScale);
  const age = ageDays(asOf, p.listed_at);
  const A =
    age === null
      ? K.aUnknown
      : age < K.aRampDays
        ? K.aYoung + (1 - K.aYoung) * (age / K.aRampDays)
        : age <= K.aPeakEnd
          ? 1
          : Math.max(K.aFloor, 1 - (1 - K.aFloor) * ((age - K.aPeakEnd) / K.aDecayDays));
  const B = clamp(1 + K.bPerDoubling * Math.log2(Math.max(1, p.chains.length)), 1, K.bMax);
  // A family token already trades only when *another* protocol with the same stem
  // records a token; a live protocol's own stem never triggers it (its S is 1).
  const S = !recordsToken(p) && cal.tokenStems.has(stem(p.slug)) ? K.sFamily : 1;
  const implied = Math.max(1, Math.round(tEff * cat.m * G * A * B * S));
  return { tEff, m: cat.m, d, G, age, A, B, S, implied };
}

export interface Backtest {
  n: number;
  medianRatio: number;
}

/** Apply the model to live tokens with a market cap (excluding CEX) and compare. In-sample. */
export function backtest(live: Protocol[], asOf: string, cal: Calib): Backtest {
  const ratios: number[] = [];
  for (const p of live) {
    if ((p.mcap_usd ?? 0) <= 0 || p.category === 'CEX') continue;
    const f = score(p, asOf, cal);
    ratios.push(Math.log(f.implied / p.mcap_usd!));
  }
  return { n: ratios.length, medianRatio: ratios.length > 0 ? Math.exp(median(ratios)) : NaN };
}
