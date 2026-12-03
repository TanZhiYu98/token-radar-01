// Snapshot parsing: the sealed DefiLlama snapshot, strict 10-field shape.
// Node 22 stdlib only. Written fresh from docs/pseudocode.md.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

function isFiniteNumber(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}

function isDateString(x: unknown): x is string {
  return typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
}

/** Whole days from listed_at to as_of; null when unknown, 0 when in the future. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null || !isDateString(listedAt) || !isDateString(asOf)) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / 86_400_000));
}

/** Parse and validate the snapshot text; throws with a plain message on bad shape. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('snapshot is not valid JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('snapshot must be a JSON object');
  }
  const o = raw as Record<string, unknown>;
  if (!isDateString(o.as_of)) throw new Error('snapshot.as_of must be a YYYY-MM-DD date');
  if (!isFiniteNumber(o.floor_usd) || o.floor_usd <= 0) {
    throw new Error('snapshot.floor_usd must be a positive number');
  }
  if (!Array.isArray(o.protocols)) throw new Error('snapshot.protocols must be an array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((w) => typeof w !== 'string')) {
    throw new Error('snapshot.watchlist must be an array of strings');
  }
  const protocols: Protocol[] = o.protocols.map((p, i) => {
    if (typeof p !== 'object' || p === null || Array.isArray(p)) {
      throw new Error(`protocol ${i} must be an object`);
    }
    const q = p as Record<string, unknown>;
    if (typeof q.slug !== 'string' || q.slug.length === 0) {
      throw new Error(`protocol ${i} must have a string slug`);
    }
    if (typeof q.name !== 'string' || q.name.length === 0) {
      throw new Error(`protocol ${i} (${q.slug}) must have a string name`);
    }
    if (!isFiniteNumber(q.tvl_usd)) {
      throw new Error(`protocol ${q.slug} must have a finite tvl_usd`);
    }
    return {
      slug: q.slug,
      name: q.name,
      category: typeof q.category === 'string' ? q.category : null,
      chains: Array.isArray(q.chains)
        ? q.chains.filter((c): c is string => typeof c === 'string')
        : [],
      tvl_usd: q.tvl_usd,
      change_7d: isFiniteNumber(q.change_7d) ? q.change_7d : null,
      mcap_usd: isFiniteNumber(q.mcap_usd) ? q.mcap_usd : null,
      listed_at: isDateString(q.listed_at) ? q.listed_at : null,
      gecko_id: typeof q.gecko_id === 'string' ? q.gecko_id : null,
      symbol: typeof q.symbol === 'string' ? q.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: typeof o.source === 'string' ? o.source : '',
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}
