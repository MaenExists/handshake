// Zero-dependency static server. Binds to localhost only: the camera needs a
// secure context, and nobody else on the venue network should reach this.
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { relay } from './cams.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.svg': 'image/svg+xml',
  '.task': 'application/octet-stream',
};

// The camera relay can reach the local network, so only our own page may use it.
const ours = (req) => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '') && req.headers['sec-fetch-site'] === 'same-origin';

export const createApp = () => createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/cam') {
      if (!ours(req)) { res.writeHead(403).end(); return; }
      await relay(url.searchParams.get('url'), req, res);
      return;
    }
    let path = decodeURIComponent(url.pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(ROOT, path));
    if (!file.startsWith(ROOT + sep)) { res.writeHead(403).end(); return; }
    const info = await stat(file);
    if (!info.isFile()) throw new Error('not a file');
    res.writeHead(200, {
      'Content-Type': TYPES[extname(file)] || 'application/octet-stream',
      'Content-Length': info.size,
      'Cache-Control': path.startsWith('/vendor/') ? 'max-age=86400' : 'no-store',
    });
    createReadStream(file).pipe(res);
  } catch {
    if (res.headersSent) { res.end(); return; }
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
  }
});

/** Resolves with the running server, or rejects with a readable message. */
export const serve = (port) => new Promise((resolve, reject) => {
  const app = createApp();
  app.on('error', (e) => reject(new Error(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Try another with --port 4800` : e.message)));
  app.listen(port, '127.0.0.1', () => resolve(app));
});

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const port = Number(process.env.PORT || 4747);
  serve(port).then(() => console.log(`HANDSHAKE on http://localhost:${port}`), (e) => { console.error(e.message); process.exit(1); });
}
