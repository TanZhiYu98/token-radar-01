// Board assembly: rows, the gate check, and the dashboard data payload.
// Written fresh from docs/pseudocode.md.

import { type Protocol, type Snapshot } from './snapshot.ts';
import { farmPlan } from './farm.ts';
import { backtest, score, type Calib, type Factors } from './model.ts';

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  implied_value_usd: number;
  segment: 'watchlist' | 'early';
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  factors: { t_eff: number; m_cat: number; g_rel: number; G: number; A: number; B: number; S: number };
  steps: { text: string; cost_usd: number; minutes: number; days?: number }[];
  farm_steps: string[];
  plan_total: { cost_usd: number; minutes: number; days: number };
}

/** Round to 6 significant digits (deterministic, compact). */
export function sig6(x: number): number {
  if (x === 0) return 0;
  return Number.parseFloat(x.toPrecision(6));
}

/** One ranked row: score, rank, farm plan, factors. */
export function boardRow(
  p: Protocol,
  rank: number,
  snap: Snapshot,
  cal: Calib,
  f: Factors,
): BoardRow {
  const plan = farmPlan(p, snap.as_of, cal.cats[p.category ?? 'Other']?.gMed ?? cal.gAll);
  return {
    rank,
    slug: p.slug,
    name: p.name,
    implied_value_usd: f.implied,
    segment: snap.watchlist.includes(p.slug) ? 'watchlist' : 'early',
    category: p.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    listed_at: p.listed_at,
    age_days: f.age,
    factors: {
      t_eff: sig6(f.tEff),
      m_cat: sig6(f.m),
      g_rel: sig6(f.d),
      G: sig6(f.G),
      A: sig6(f.A),
      B: sig6(f.B),
      S: sig6(f.S),
    },
    steps: plan.steps,
    farm_steps: plan.farm_steps,
    plan_total: plan.total,
  };
}

/** The row as it goes into board.json: no structured steps. */
export function publicRow(row: BoardRow): Omit<BoardRow, 'steps'> {
  const { steps: _steps, ...rest } = row;
  return rest;
}

/** The gate's board rules, checked before anything is written. Null means pass. */
export function gateCheck(rows: BoardRow[], snap: Snapshot): string | null {
  const N = rows.length;
  if (N < 100 || N > 4000) return `board holds ${N} rows, outside 100..4000`;
  const slugs = new Set(snap.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  for (const r of rows) {
    if (!slugs.has(r.slug)) return `row slug ${r.slug} is not in the snapshot`;
    if (seen.has(r.slug)) return `row slug ${r.slug} appears twice`;
    seen.add(r.slug);
    if (r.name.length === 0) return `row ${r.slug} has an empty name`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd < 1 || r.implied_value_usd > 1e14) {
      return `row ${r.slug} has an implied value outside 1..1e14`;
    }
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) {
      return `row ${r.slug} has ${r.farm_steps.length} farm steps, outside 3..12`;
    }
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) {
        return `row ${r.slug} has a farm step of ${t.length} chars, outside 20..600`;
      }
    }
  }
  for (let i = 0; i < N; i++) {
    if (rows[i]!.rank !== i + 1) return `ranks are not 1..${N} in order`;
    if (i > 0 && rows[i]!.implied_value_usd > rows[i - 1]!.implied_value_usd) {
      return 'implied values rise with rank';
    }
  }
  if (new Set(rows.map((r) => r.implied_value_usd)).size === 1 && N >= 2) {
    return 'all implied values are equal: not a ranking';
  }
  for (const w of snap.watchlist) {
    if (!seen.has(w)) return `watchlist slug ${w} is missing from the board`;
  }
  return null;
}

export interface RadarData {
  meta: {
    as_of: string;
    source: string;
    floor: number;
    counts: { protocols: number; watchlist: number; ranked: number; live: number; aside: number };
    model_version: string;
  };
  K: Record<string, number>;
  cal: { mAll: number; gAll: number; lnAll: number; stems: string[] };
  categories: { name: string; n: number; raw: number | null; m: number; gN: number; gMed: number; count: number; ranked: number }[];
  rows: Omit<BoardRow, 'steps'>[];
  live: { slug: string; name: string; category: string | null; chains: string[]; tvl: number; mcap: number | null; symbol: string | null; change_7d: number | null; model: number }[];
  aside: { slug: string; name: string; category: string | null; tvl: number; reason: string }[];
  backtest: { n: number; medianRatio: number };
}

/** Everything the dashboard needs, as one JSON payload for data.js. */
export function buildData(
  snap: Snapshot,
  uni: { rank: Protocol[]; live: Protocol[]; aside: { p: Protocol; reason: string }[] },
  cal: Calib,
  rows: BoardRow[],
): RadarData {
  const rankedByCat = new Map<string, number>();
  for (const r of rows) rankedByCat.set(r.category ?? 'Other', (rankedByCat.get(r.category ?? 'Other') ?? 0) + 1);
  const countByCat = new Map<string, number>();
  for (const p of snap.protocols) countByCat.set(p.category ?? 'Other', (countByCat.get(p.category ?? 'Other') ?? 0) + 1);
  const categories = Object.keys(cal.cats)
    .sort()
    .map((name) => {
      const c = cal.cats[name]!;
      return {
        name,
        n: c.n,
        raw: c.raw,
        m: c.m,
        gN: c.gN,
        gMed: c.gMed,
        count: countByCat.get(name) ?? 0,
        ranked: rankedByCat.get(name) ?? 0,
      };
    });
  return {
    meta: {
      as_of: snap.as_of,
      source: snap.source,
      floor: snap.floor_usd,
      counts: {
        protocols: snap.protocols.length,
        watchlist: snap.watchlist.length,
        ranked: rows.length,
        live: uni.live.length,
        aside: uni.aside.length,
      },
      model_version: 'radar-2',
    },
    K: {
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
    },
    // Full precision here: the dashboard recomputes every row from these
    // numbers, and 6-figure rounding would move large implied values by more
    // than the page's |diff| <= 1 check allows. (Board rows keep sig6 factors
    // for display; the recompute uses raw fields + this calibration.)
    cal: { mAll: cal.mAll, gAll: cal.gAll, lnAll: cal.lnAll, stems: [...cal.tokenStems].sort() },
    categories,
    rows,
    live: uni.live.map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl: p.tvl_usd,
      mcap: p.mcap_usd,
      symbol: p.symbol,
      change_7d: p.change_7d,
      model: score(p, snap.as_of, cal).implied,
    })),
    aside: uni.aside.map(({ p, reason }) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      tvl: p.tvl_usd,
      reason,
    })),
    backtest: backtest(uni.live, snap.as_of, cal),
  };
}
