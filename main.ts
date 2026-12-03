// token-radar-01 entry (Node 22, standard library only).
//
// Reads the sealed snapshot from /input/snapshot.json (or --input <file|dir>),
// scores every pre-token protocol with the model in lib/model.ts, writes the
// ranked board to /output/board.json, writes the dashboard's data to
// /output/data.js, copies dashboard/ and screenshots/ to /output, and writes
// /output/dossier.json with the vendored make.fun library.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
//
// Written fresh from docs/pseudocode.md. Only vendor/makefun-board.ts is copied.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardRow, buildData, gateCheck, publicRow } from './lib/board.ts';
import { calibrate, score, slugOrder, verdict } from './lib/model.ts';
import { parseSnapshot, type Snapshot } from './lib/snapshot.ts';
import { classify } from './lib/universe.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** --name <value> out of the arguments, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
function build(snap: Snapshot) {
  const universe = classify(snap);
  const cal = calibrate(snap);
  const candidates = universe.rank.map((p) => ({
    p, slug: p.slug, value: score(cal.bySlug.get(p.slug)!, cal.fit, cal.odds, cal.floor, cal.growth),
  }));
  candidates.sort((a, b) => b.value.implied - a.value.implied || slugOrder(a, b));
  const ranked = candidates.map(({ p, value }, i) => boardRow(p, i + 1, snap, cal, value));
  const rows = ranked.map((row) => ({ ...row, verdict: verdict(row, ranked) }));
  const data = buildData(snap, universe, cal, rows);
  const boardText = JSON.stringify({ model_version: data.meta.model_version, as_of: snap.as_of, rows: rows.map(publicRow) });
  return { rows, data, boardText, dataText: JSON.stringify(data) };
}
const first = build(snapshot);
const second = build(snapshot);
if (first.boardText !== second.boardText || first.dataText !== second.dataText) {
  process.stderr.write('token radar: in-process builds differ\n');
  process.exit(1);
}
const { rows, data } = first;
const issue = gateCheck(rows, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), first.boardText + '\n');
writeFileSync(join(out, 'data.js'), `window.RADAR=${JSON.stringify({ ...data, selfcheck: { identical: true } })};\n`);

/** Copy a directory's regular files into `to`, recursively, sorted, skipping dot names. */
function copyDir(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from).sort()) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    const st = statSync(path);
    if (st.isDirectory()) {
      copied.push(...copyDir(path, join(to, name)).map((n) => `${name}/${n}`));
    } else if (st.isFile()) {
      copyFileSync(path, join(to, name));
      copied.push(name);
    }
  }
  return copied;
}

copyDir(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyDir(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3 || shots.length > 4) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} images: hand in 3 or 4\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: TEXT_MAX_BYTES,
    screenshots: SCREENSHOT_CAPS,
    dashboard: { max_files: 400, max_bytes: 4_194_304 },
  }),
);

process.stdout.write(
  `token radar: lanes ${Object.values(data.lanes).join(' + ')} = ${snapshot.protocols.length}; in-process double build identical ✓\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')}, ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
);
