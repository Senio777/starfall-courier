// Local verification only: switch a real old cached release to the current build.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, relative, isAbsolute, sep, extname } from 'node:path';
const roots = { old: resolve(process.env.STARFALL_BASELINE_DIR || '.tools/pages-repo'), next: resolve('dist') };
let release = 'old';
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
createServer(async (request, response) => {
  const url = new URL(request.url || '/', 'http://localhost');
  if (url.pathname === '/__release' && request.method === 'POST') {
    release = url.searchParams.get('next') === 'true' ? 'next' : 'old';
    response.writeHead(200, { 'cache-control': 'no-store' }).end(release); return;
  }
  const root = roots[release], path = resolve(root, '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)));
  const rel = relative(root, path);
  if (isAbsolute(rel) || rel === '..' || rel.startsWith('..' + sep) || rel.split(sep).some(part => part.startsWith('.'))) { response.writeHead(403).end(); return; }
  try { response.writeHead(200, { 'content-type': mime[extname(path)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(await readFile(path)); }
  catch { response.writeHead(404).end(); }
}).listen(4184, '127.0.0.1', () => console.log('Update verification server: http://127.0.0.1:4184/'));
