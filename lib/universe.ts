// Universe split: which snapshot protocols are ranked, which are shown live,
// which are set aside with a reason. Written fresh from docs/pseudocode.md.

import type { Protocol, Snapshot } from './snapshot.ts';

/** Categories the house rule excludes from the board. */
export const EXCL_CATS = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

const VERSION = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPWORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)/;

export type Segment = 'rank' | 'live' | 'aside';

export interface AsideEntry {
  p: Protocol;
  reason: string;
}

export interface Universe {
  rank: Protocol[];
  live: Protocol[];
  aside: AsideEntry[];
}

/** True when DefiLlama records a token for the protocol (any of the three fields). */
export function recordsToken(p: Protocol): boolean {
  return p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
}

/** The slug stem: text before the first "-". Used for the family factor. */
export function stem(slug: string): string {
  return slug.split('-')[0]!;
}

/**
 * Split the snapshot. The watchlist always wins: a watchlist slug is ranked even
 * if another rule would exclude it. Protocols are already slug-sorted in the
 * snapshot, and that order is kept.
 */
export function classify(snap: Snapshot): Universe {
  const W = new Set(snap.watchlist);
  const rank: Protocol[] = [];
  const live: Protocol[] = [];
  const aside: AsideEntry[] = [];
  for (const p of snap.protocols) {
    if (W.has(p.slug)) {
      rank.push(p);
    } else if (recordsToken(p)) {
      live.push(p);
    } else if (p.category !== null && EXCL_CATS.has(p.category)) {
      aside.push({ p, reason: `category: ${p.category}` });
    } else if (VERSION.test(p.name)) {
      aside.push({ p, reason: 'versioned name' });
    } else if (WRAPWORD.test(p.name)) {
      aside.push({ p, reason: 'wrapped/staked product' });
    } else if (EXCHANGE.test(p.name)) {
      aside.push({ p, reason: 'exchange product' });
    } else if (p.tvl_usd <= 0) {
      aside.push({ p, reason: 'no TVL' });
    } else {
      rank.push(p);
    }
  }
  return { rank, live, aside };
}

/** Stems of live-token protocols: a pre-token protocol sharing one gets the family factor. */
export function tokenStems(live: Protocol[]): Set<string> {
  return new Set(live.map((p) => stem(p.slug)));
}
