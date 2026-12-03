// A minimal static server for the built output (Node 22, standard library only),
// for viewing and screenshotting locally with no build step:
//   node serve.ts [--dir ../out1] [--port 8080]
// It serves the built /output directory on http://localhost:8080, sends the
// content types a browser page needs, and refuses any path that escapes it.
// A development helper only, not a server for the internet.
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const dirAt = argv.indexOf('--dir');
const root = resolve(
  fileURLToPath(new URL('.', import.meta.url)),
  dirAt === -1 ? '../out1' : argv[dirAt + 1]!,
);
const portAt = argv.indexOf('--port');
const wanted = portAt === -1 ? 8080 : Number(argv[portAt + 1]);
const port = Number.isInteger(wanted) && wanted > 0 && wanted < 65536 ? wanted : 8080;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  let path: string;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    response.writeHead(400);
    response.end('bad path');
    return;
  }
  const file = resolve(join(root, normalize(path).replace(/^(\.\.(\/|\\|$))+/, '')));
  if (!file.startsWith(root + sep) && file !== root) {
    response.writeHead(403);
    response.end('forbidden');
    return;
  }
  // The page lives at /dashboard/index.html; redirect the root there so the
  // page's relative URLs (app.css, ../data.js) resolve against /dashboard/.
  if (file === root) {
    response.writeHead(302, { location: `/dashboard/index.html${url.search}` });
    response.end();
    return;
  }
  const target = file;
  let st;
  try {
    st = statSync(target);
  } catch {
    response.writeHead(404);
    response.end('not found');
    return;
  }
  if (st.isDirectory()) {
    response.writeHead(302, { location: `${path.replace(/\/?$/, '/')}index.html${url.search}` });
    response.end();
    return;
  }
  if (!st.isFile()) {
    response.writeHead(404);
    response.end('not found');
    return;
  }
  response.writeHead(200, { 'content-type': TYPES[extname(target)] ?? 'application/octet-stream' });
  createReadStream(target).pipe(response);
}).listen(port, () => {
  process.stdout.write(`serving ${root} on http://localhost:${port}\n`);
});
