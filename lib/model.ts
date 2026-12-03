import { unpack, priced, fitScale, fitOdds, gMedians, heldout } from '../dashboard/model.js';
import { recordsToken } from './universe.ts';
import type { Snapshot } from './snapshot.ts';

export { score, peers, verdict, slugOrder } from '../dashboard/model.js';

export function calibrate(snap: Snapshot) {
  const categories = [...new Set(snap.protocols.map((p) => p.category ?? 'Other'))].sort().map((name) => ({ name }));
  const indices = new Map(categories.map(({ name }, i) => [name, i]));
  const pool = snap.protocols.map((p) => [
    p.slug, indices.get(p.category ?? 'Other'), p.tvl_usd, p.mcap_usd ?? 0, p.change_7d,
    p.listed_at, p.chains.length, Number(recordsToken(p)),
  ]);
  const names = new Map(snap.protocols.map((p) => [p.slug, p.name]));
  const protocols = unpack(pool, categories, snap.as_of).map((p) => ({ ...p, name: names.get(p.slug) }));
  const points = priced(protocols);
  const growth = gMedians(protocols);
  const floor = snap.floor_usd;
  return {
    categories, pool, points, growth, floor,
    bySlug: new Map(protocols.map((p) => [p.slug, p])),
    fit: fitScale(points, floor),
    odds: fitOdds(protocols),
    checks: heldout(protocols, floor, growth),
  };
}
