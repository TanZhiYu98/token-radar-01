// Board assembly: rows, the gate check, and the dashboard data payload.
// Written fresh from docs/pseudocode.md.

import { type Protocol, type Snapshot } from './snapshot.ts';
import { farmPlan } from './farm.ts';
import { calibrate, peers, score } from './model.ts';
import type { Universe } from './universe.ts';

type Calibration = ReturnType<typeof calibrate>;

export function boardRow(p: Protocol, rank: number, snap: Snapshot, cal: Calibration, f: ReturnType<typeof score>) {
  const proto = cal.bySlug.get(p.slug)!;
  const gMed = cal.growth.medians[proto.category] ?? cal.growth.global;
  const plan = farmPlan(p, snap.as_of, gMed);
  const lane = snap.watchlist.includes(p.slug) ? 'watchlist' : 'early';
  return {
    rank, slug: p.slug, name: p.name, implied_value_usd: f.implied, implied_usd: f.implied,
    implied: f.implied,
    lane, segment: lane, category: p.category, chains: p.chains, tvl_usd: p.tvl_usd,
    change_7d: p.change_7d, listed_at: p.listed_at, age_days: proto.age,
    factors: { vfit: f.vfit, G: f.G, A: f.A },
    peers: peers(proto, cal.points, cal.fit, cal.floor),
    steps: plan.steps, farm_steps: plan.farm_steps, plan_total: plan.total, totals: plan.totals,
  };
}

export type BoardRow = ReturnType<typeof boardRow>;

export function publicRow({ steps: _steps, ...row }: BoardRow) {
  return row;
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

export function buildData(snap: Snapshot, uni: Universe, cal: Calibration, rows: BoardRow[]) {
  const slugs = [...rows, ...uni.live, ...uni.aside.map(({ p }) => p)].map((p) => p.slug);
  if (slugs.length !== snap.protocols.length || new Set(slugs).size !== slugs.length) {
    throw new Error('board and live views must partition the snapshot');
  }
  return {
    meta: {
      as_of: snap.as_of, source: snap.source, floor: snap.floor_usd, model_version: 'radar-4',
      counts: { protocols: slugs.length, watchlist: snap.watchlist.length, ranked: rows.length, live: uni.live.length, aside: uni.aside.length },
    },
    categories: cal.categories,
    watchlist: snap.watchlist, rows, pool: cal.pool, fit: cal.fit, checks: cal.checks,
    live: uni.live.map((p) => ({
      slug: p.slug, name: p.name, category: p.category, chains: p.chains, tvl: p.tvl_usd,
      mcap: p.mcap_usd, symbol: p.symbol, change_7d: p.change_7d,
      model: score(cal.bySlug.get(p.slug)!, cal.fit, cal.floor, cal.growth).implied,
    })),
    aside: uni.aside.map(({ p, reason }) => ({ slug: p.slug, name: p.name, category: p.category, tvl: p.tvl_usd, reason })),
  };
}
