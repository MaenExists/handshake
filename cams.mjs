// Relays phone and network cameras to the page as one stream of JPEG pictures.
// Browsers cannot read them directly: other origins are blocked and RTSP is not supported.
import { spawn } from 'node:child_process';
import { once } from 'node:events';

// Where popular apps and cameras keep their stream, tried when given only an address.
const PATHS = ['/video', '/mjpegfeed?640x480', '/stream', '/video.mjpg', '/mjpg/video.mjpg', '/videofeed', '/cam.mjpg'];
export const BOUNDARY = 'handshakeframe';

/** Accepts what people actually type: "192.168.1.5:8080", "http://…", "rtsp://…". */
export function parseAddress(text) {
  const raw = String(text || '').trim();
  const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`);
  if (!['http:', 'https:', 'rtsp:', 'rtsps:'].includes(url.protocol) || !url.hostname) throw new Error('Use an http or rtsp address');
  return url;
}

async function open(url, signal) {
  const headers = {}, clean = new URL(url);
  if (clean.username) headers.authorization = `Basic ${Buffer.from(`${decodeURIComponent(clean.username)}:${decodeURIComponent(clean.password)}`).toString('base64')}`;
  clean.username = clean.password = '';
  const quit = new AbortController(), stop = () => quit.abort();
  signal.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(stop, 5000); // only for the first reply; the stream itself runs on
  try {
    const res = await fetch(clean, { headers, signal: quit.signal });
    return { res, type: (res.headers.get('content-type') || '').toLowerCase(), close: stop };
  } finally { clearTimeout(timer); }
}
const isStream = (type) => type.startsWith('multipart/');

/** Finds the video behind an address. Returns { kind, url, first? }. */
export async function locate(url, signal) {
  if (url.protocol.startsWith('rtsp')) return { kind: 'ffmpeg', url };
  const first = await open(url, signal).catch(() => { throw new Error('No answer from that address. Is it on the same Wi-Fi?'); });
  if (first.res.status === 401) { first.close(); throw new Error('That camera wants a password: http://name:password@address'); }
  if (first.res.ok && isStream(first.type)) return { kind: 'mjpeg', url, first };
  first.close();
  if (first.res.ok && first.type.startsWith('image/jpeg')) return { kind: 'stills', url };
  if (first.res.ok && /^(video|application\/(octet-stream|vnd|x-mpeg))/.test(first.type)) return { kind: 'ffmpeg', url };
  for (const path of PATHS) {
    const guess = new URL(path, url); guess.username = url.username; guess.password = url.password;
    const hit = await open(guess, signal).catch(() => null);
    if (hit?.res.ok && isStream(hit.type)) return { kind: 'mjpeg', url: guess, first: hit };
    hit?.close();
  }
  throw new Error('That address answers, but no video was found there. Copy the video address from the camera app.');
}

const part = (jpeg) => Buffer.concat([Buffer.from(`--${BOUNDARY}\r\nContent-Type: image/jpeg\r\nContent-Length: ${jpeg.length}\r\n\r\n`), jpeg, Buffer.from('\r\n')]);

export async function relay(text, req, res) {
  const quit = new AbortController();
  res.on('close', () => quit.abort());
  const fail = (code, message) => { if (!res.headersSent) res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: message })); else res.end(); };
  const start = (type) => res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  let cam;
  try { cam = await locate(parseAddress(text), quit.signal); } catch (e) { return fail(502, e instanceof TypeError ? 'That does not look like an address' : e.message); }

  if (cam.kind === 'mjpeg') {
    start(cam.first.type);
    try { for await (const chunk of cam.first.res.body) if (!res.write(chunk)) await Promise.race([once(res, 'drain'), once(res, 'close')]); } catch { /* camera went away or the page closed */ }
    return res.end();
  }
  if (cam.kind === 'stills') { // cameras that only offer a snapshot: ask again and again
    start(`multipart/x-mixed-replace; boundary=${BOUNDARY}`);
    for (let misses = 0; !quit.signal.aborted && misses < 5;) {
      try { const { res: shot } = await open(cam.url, quit.signal); res.write(part(Buffer.from(await shot.arrayBuffer()))); misses = 0; } catch { misses++; }
      await new Promise((r) => setTimeout(r, 40));
    }
    return res.end();
  }
  // RTSP and compressed video need ffmpeg. Arguments go straight to it, never through a shell.
  const live = cam.url.protocol.startsWith('rtsp') ? ['-rtsp_transport', 'tcp'] : [];
  const ff = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-fflags', 'nobuffer', '-flags', 'low_delay', '-probesize', '400000', '-analyzeduration', '800000', ...live, '-i', cam.url.href, '-an', '-vf', 'scale=640:-2', '-r', '30', '-q:v', '5', '-f', 'mpjpeg', '-boundary_tag', BOUNDARY, 'pipe:1'], { stdio: ['ignore', 'pipe', 'pipe'] });
  quit.signal.addEventListener('abort', () => ff.kill('SIGKILL'));
  const patience = setTimeout(() => { if (!res.headersSent) { fail(504, 'The camera did not send any video'); ff.kill('SIGKILL'); } }, 12000);
  ff.on('error', (e) => fail(501, e.code === 'ENOENT' ? 'This kind of camera needs ffmpeg installed on this computer' : e.message));
  ff.stdout.once('data', () => { clearTimeout(patience); if (!res.headersSent) start(`multipart/x-mixed-replace; boundary=${BOUNDARY}`); });
  ff.stdout.on('data', (d) => { if (res.headersSent && !res.write(d)) { ff.stdout.pause(); res.once('drain', () => ff.stdout.resume()); } });
  ff.stderr.resume();
  ff.on('close', () => { clearTimeout(patience); fail(502, 'The camera refused the connection. Check the address and password.'); });
}
