import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { once } from 'node:events';
import { JpegSplitter } from '../public/js/vision/jpegs.js';
import { locate, parseAddress } from '../cams.mjs';
import { createApp } from '../server.mjs';

// A tiny well-formed JPEG layout with a thumbnail (its own start and end marks) in the header.
const jpeg = (n) => { const thumb = [0xff, 0xd8, 1, 2, 0xff, 0xd9]; return Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0, 2 + thumb.length, ...thumb, 0xff, 0xda, 0, 4, 0, 0, n, 0xff, 0, 7, 0xff, 0xd9]); };
const listen = async (app) => { app.listen(0, '127.0.0.1'); await once(app, 'listening'); return app.address().port; };
const never = new AbortController().signal;

// Behaves like a phone camera app: a web page at the root, video at /video.
const phone = (lock) => createServer((q, s) => {
  if (lock && q.headers.authorization !== `Basic ${Buffer.from('me:p@ss').toString('base64')}`) return s.writeHead(401).end();
  if (q.url === '/shot.jpg') return s.writeHead(200, { 'content-type': 'image/jpeg' }).end(jpeg(5));
  if (q.url !== '/video') return s.writeHead(q.url === '/' ? 200 : 404, { 'content-type': 'text/html' }).end('<h1>My phone</h1>');
  s.writeHead(200, { 'content-type': 'multipart/x-mixed-replace; boundary=b' });
  let n = 0; const t = setInterval(() => s.write(Buffer.concat([Buffer.from('--b\r\n\r\n'), jpeg(n++), Buffer.from('\r\n')])), 10); s.on('close', () => clearInterval(t));
});

test('pictures are cut out of the stream whole, however it is chunked', () => {
  const all = Uint8Array.from([9, 9, ...jpeg(1), 13, 10, ...jpeg(2), 45, 45]);
  for (const size of [1, 3, 7, 100]) { const sp = new JpegSplitter(), got = []; for (let i = 0; i < all.length; i += size) got.push(...sp.push(all.slice(i, i + size))); assert.deepEqual(got, [jpeg(1), jpeg(2)], `chunk ${size}`); }
});
test('addresses are accepted the way people type them', () => {
  assert.equal(parseAddress(' 192.168.1.5:8080 ').href, 'http://192.168.1.5:8080/'); assert.equal(parseAddress('rtsp://cam/live').protocol, 'rtsp:');
  for (const bad of ['file:///etc/passwd', 'ftp://x', '', 'data:text/html,x']) assert.throws(() => parseAddress(bad), undefined, bad);
});
test('finds the video from just the phone address, with or without a password', async (t) => {
  const a = phone(false), b = phone(true); t.after(() => { for (const x of [a, b]) { x.closeAllConnections(); x.close(); } });
  const pa = await listen(a), pb = await listen(b);
  const hit = await locate(parseAddress(`127.0.0.1:${pa}`), never); assert.equal(hit.kind, 'mjpeg'); assert.equal(hit.url.pathname, '/video'); hit.first.close();
  assert.equal((await locate(parseAddress(`127.0.0.1:${pa}/shot.jpg`), never)).kind, 'stills');
  const locked = await locate(parseAddress(`http://me:p%40ss@127.0.0.1:${pb}`), never); assert.equal(locked.kind, 'mjpeg'); locked.first.close();
  await assert.rejects(locate(parseAddress(`127.0.0.1:${pb}`), never), /password/);
});
test('the relay passes pictures to our page and refuses everyone else', async (t) => {
  const cam = phone(false), app = createApp(); t.after(() => { for (const x of [cam, app]) { x.closeAllConnections(); x.close(); } });
  const pc = await listen(cam), port = await listen(app);
  const ask = (headers, url = `127.0.0.1:${pc}`) => new Promise((ok) => request({ port, host: '127.0.0.1', path: `/cam?url=${encodeURIComponent(url)}`, headers }, ok).end());
  assert.equal((await ask({ 'sec-fetch-site': 'cross-site' })).statusCode, 403);
  assert.equal((await ask({})).statusCode, 403);
  assert.equal((await ask({ 'sec-fetch-site': 'same-origin', host: 'evil.example' })).statusCode, 403);
  const res = await ask({ 'sec-fetch-site': 'same-origin' }); assert.equal(res.statusCode, 200);
  const sp = new JpegSplitter(); let got = 0; for await (const chunk of res) if ((got += sp.push(chunk).length) >= 3) break; assert.ok(got >= 3);
  const bad = await ask({ 'sec-fetch-site': 'same-origin' }, 'file:///etc/passwd'); assert.equal(bad.statusCode, 502);
});
