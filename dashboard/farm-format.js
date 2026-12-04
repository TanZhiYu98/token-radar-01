function isDateString(x) {
  return typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
}

export function ageDays(asOf, listedAt) {
  if (listedAt === null || !isDateString(listedAt) || !isDateString(asOf)) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / 86_400_000));
}

export function fmtUsd(n) {
  if (n >= 1000) return `$${Math.round(n).toLocaleString('en-US')}`;
  return `$${(Math.round(n * 100) / 100).toFixed(2)}`;
}

export function fmtBig(n) {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${Math.round(n)}`;
}

export function fmtTime(s) {
  const mins =
    s.minutes >= 60
      ? `${(s.minutes / 60).toFixed(s.minutes % 60 === 0 ? 0 : 1)}h`
      : `${s.minutes} min`;
  if (s.days !== undefined && s.days > 0) return `about ${mins} hands-on over ${s.days} days`;
  return mins;
}
