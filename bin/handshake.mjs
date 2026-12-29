#!/usr/bin/env node
// Starts the server and opens HANDSHAKE in a browser window of its own.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { serve } from '../server.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const HELP = `HANDSHAKE: arcade games played with your hands and a webcam

  handshake-arcade              full screen
  handshake-arcade --window     normal window
  handshake-arcade --serve      only start the server, then open the address yourself

  --port 4747        use another port (scores are kept per port)
  --browser <path>   use this browser
  --version, --help

In the game: S settings and cameras, M sound, Esc menu, Alt+F4 quit.`;

let opts;
try {
  opts = parseArgs({ options: { window: { type: 'boolean' }, serve: { type: 'boolean' }, port: { type: 'string' }, browser: { type: 'string' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' } } }).values;
} catch (e) { console.error(`${e.message}\n\n${HELP}`); process.exit(1); }
if (opts.help) { console.log(HELP); process.exit(0); }
if (opts.version) { console.log(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version); process.exit(0); }

const port = Number(opts.port || process.env.PORT || 4747);
if (!Number.isInteger(port) || port < 1 || port > 65535) { console.error('The port must be a number from 1 to 65535'); process.exit(1); }

function findBrowser() {
  const env = process.env, home = homedir();
  if (process.platform === 'win32') {
    const apps = ['BraveSoftware\\Brave-Browser\\Application\\brave.exe', 'Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe'];
    return apps.flatMap((a) => [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean).map((d) => join(d, a))).find(existsSync);
  }
  if (process.platform === 'darwin') return ['Google Chrome', 'Brave Browser', 'Microsoft Edge', 'Chromium'].flatMap((n) => ['/Applications', join(home, 'Applications')].map((d) => join(d, `${n}.app/Contents/MacOS/${n}`))).find(existsSync);
  const names = ['brave', 'brave-browser', 'chromium', 'chromium-browser', 'google-chrome-stable', 'google-chrome', 'microsoft-edge'];
  return names.flatMap((n) => (env.PATH || '').split(delimiter).map((d) => join(d, n))).find(existsSync);
}

/** Scores and settings live outside the package, so updates and reinstalls keep them. */
function profileDir() {
  const old = join(ROOT, '.kiosk'); // used by earlier versions run from a clone
  if (existsSync(old)) return old;
  const home = homedir(), base = process.platform === 'win32' ? process.env.LOCALAPPDATA || join(home, 'AppData', 'Local')
    : process.platform === 'darwin' ? join(home, 'Library', 'Application Support') : process.env.XDG_DATA_HOME || join(home, '.local', 'share');
  return join(base, 'handshake-arcade');
}

try { await serve(port); } catch (e) { console.error(e.message); process.exit(1); }
const address = `http://localhost:${port}`;
const browser = opts.serve ? null : opts.browser || findBrowser();
if (!browser) {
  console.log(opts.serve ? `HANDSHAKE is at ${address}. Ctrl+C stops it.` : `No Chrome, Brave, Edge or Chromium found. Open ${address} in one of them, or pass --browser <path>.`);
} else {
  const profile = profileDir(), state = join(profile, 'Local State');
  if (!existsSync(state)) { // answer Brave's analytics notice (off) so it does not cover the screen
    mkdirSync(profile, { recursive: true });
    writeFileSync(state, JSON.stringify({ brave: { p3a: { enabled: false, notice_acknowledged: true }, stats: { reporting_enabled: false } } }));
  }
  console.log(`HANDSHAKE is starting. Press S in the game for cameras and settings.\nScores and settings: ${profile}`);
  const child = spawn(browser, [
    `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    '--use-fake-ui-for-media-stream', // answers the camera prompt, in this profile only
    '--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist', '--disable-session-crashed-bubble', '--disable-features=Translate',
    ...(process.env.EXTRA_FLAGS || '').split(' ').filter(Boolean),
    ...(opts.window ? [`--app=${address}`] : ['--kiosk', address]),
  ], { stdio: 'ignore' });
  child.on('error', (e) => { console.error(`Could not start ${browser}: ${e.message}`); process.exit(1); });
  child.on('exit', () => process.exit(0));
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { child.kill(); process.exit(0); });
}
