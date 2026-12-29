// Vector-monitor renderer. Everything is a glowing line.
//
// The hand model and this renderer share one weak GPU, and Canvas 2D made the
// model four times slower. So each frame is recorded into one buffer and drawn
// with a single instanced call; the glow is computed in the fragment shader.
//
// Games are painted: sprites and surfaces come from one texture atlas (art.js),
// in the same draw call. The interface around them is a vector scope, where
// instead of clearing, each frame decays: blue dies first, so trails cool from
// blue-white to yellow-green like the P7 phosphor in radar tubes.
import { traceText } from './font.js';
import { paintArt } from './art.js';

// One colour language across every game: beam = you and the world,
// glow = good, collect it. alarm = it hurts you.
export const C = {
  strike: '#eaf2ff', beam: '#8fb8ff', dim: '#33496b', faint: '#18243a',
  glow: '#c9f04d', alarm: '#ff5638', rival: '#ffb547',
};
export const H = 720; // every screen is 720 units tall

const VS = `#version 300 es
layout(location=0) in vec4 ab; layout(location=1) in vec4 cd; layout(location=2) in vec4 color; layout(location=3) in vec4 uv; layout(location=4) in vec4 depth; layout(location=5) in float kind;
uniform vec2 view; uniform float k;
out vec4 vColor; out vec2 vP; flat out vec3 vSeg; flat out float vKind;
const vec2 Q[6] = vec2[6](vec2(0,0),vec2(1,0),vec2(1,1),vec2(0,0),vec2(1,1),vec2(0,1));
void main() {
  vec2 q = Q[gl_VertexID], p; float w = 1.0; vColor = color; vKind = kind; vSeg = vec3(0); vP = vec2(0);
  if (kind < 0.5) {                       // capsule: a, b, width, glow radius
    vec2 d = ab.zw - ab.xy; float len = length(d); vec2 u = len > 1e-4 ? d / len : vec2(1, 0), n = vec2(-u.y, u.x);
    float r = cd.x * 0.5 + max(cd.y, 1.0 / k);
    vP = vec2(mix(-r, len + r, q.x), mix(-r, r, q.y)); vSeg = vec3(len, cd.x * 0.5, cd.y);
    p = ab.xy + u * vP.x + n * vP.y;
  } else if (kind < 1.5) {                // triangle: a, b, c
    int i = gl_VertexID % 3; p = gl_VertexID > 2 || i == 0 ? ab.xy : i == 1 ? ab.zw : cd.xy;
  } else if (kind < 2.5) { p = ab.xy + q * ab.zw; vP = cd.xy + q * cd.zw; // glyph: position, size, uv, uv size
  } else {                                // picture: four corners, clockwise from top left
    p = q.y < 0.5 ? (q.x < 0.5 ? ab.xy : ab.zw) : (q.x < 0.5 ? cd.zw : cd.xy);
    w = q.y < 0.5 ? (q.x < 0.5 ? depth.x : depth.y) : (q.x < 0.5 ? depth.w : depth.z);
    vP = uv.xy + q * uv.zw;
  }
  gl_Position = vec4((p.x / view.x * 2.0 - 1.0) * w, (1.0 - p.y / view.y * 2.0) * w, 0, w); // w gives correct perspective on textures
}`;
const FS = `#version 300 es
precision highp float;
in vec4 vColor; in vec2 vP; flat in vec3 vSeg; flat in float vKind; uniform float k; uniform sampler2D atlas; uniform sampler2D art; out vec4 o;
void main() {
  if (vKind < 0.5) {
    float d = length(vec2(vP.x - clamp(vP.x, 0.0, vSeg.x), vP.y)), aa = 0.6 / k;
    float core = 1.0 - smoothstep(vSeg.y - aa, vSeg.y + aa, d);
    float g = vSeg.z > 0.0 ? 1.0 - clamp((d - vSeg.y) / vSeg.z, 0.0, 1.0) : 0.0;
    float c = max(core, g * g * 0.2); o = vec4(vColor.rgb * c, c) * vColor.a; // glow blends rather than adds, so afterglow cannot pile up
  } else if (vKind < 1.5) o = vec4(vColor.rgb, 1) * vColor.a;
  else if (vKind < 2.5) o = vec4(vColor.rgb, 1) * vColor.a * texture(atlas, vP).a;
  else { o = texture(art, vP) * vec4(vColor.rgb, 1) * vColor.a; if (vKind > 3.5) o.a = 0.0; } // 4 = adds light
}`;

const FLOATS = 21, MAX = 9000, ATLAS = 1024;
const rgbCache = {};
const rgb = (hex) => (typeof hex !== 'string' ? hex : rgbCache[hex] ||= (hex.length === 4 ? [1, 2, 3].map((i) => parseInt(hex[i] + hex[i], 16)) : [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))).map((v) => v / 255));

/** Records canvas-style path calls as flat point lists. */
class Path {
  constructor() { this.subs = []; this.cur = null; }
  reset() { this.subs.length = 0; this.cur = null; return this; }
  moveTo(x, y) { this.subs.push(this.cur = [x, y]); }
  lineTo(x, y) { if (this.cur) this.cur.push(x, y); else this.moveTo(x, y); }
  closePath() { if (this.cur) { const [x, y] = this.cur; this.cur.push(x, y); this.moveTo(x, y); } }
  rect(x, y, w, h) { this.subs.push([x, y, x + w, y, x + w, y + h, x, y + h, x, y]); this.cur = null; }
  arc(x, y, r, a0, a1) { this.ellipse(x, y, r, r, 0, a0, a1); }
  ellipse(x, y, rx, ry, _rot, a0, a1) {
    const span = Math.min(a1 - a0, Math.PI * 2), n = Math.max(4, Math.ceil(Math.min(180, 8 + Math.max(rx, ry) * 0.45) * span / 6.283));
    for (let i = 0; i <= n; i++) { const a = a0 + span * i / n; this.lineTo(x + Math.cos(a) * rx, y + Math.sin(a) * ry); }
  }
}

export class Gfx {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL 2 is required');
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setTimeout(() => location.reload(), 500); });
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(prog, s);
    }
    gl.linkProgram(prog); gl.useProgram(prog);
    this.uView = gl.getUniformLocation(prog, 'view'); this.uK = gl.getUniformLocation(prog, 'k');
    this.data = new Float32Array(MAX * FLOATS); this.n = 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    [[0, 4, 0], [1, 4, 4], [2, 4, 8], [3, 4, 12], [4, 4, 16], [5, 1, 20]].forEach(([loc, size, off]) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, FLOATS * 4, off * 4); gl.vertexAttribDivisor(loc, 1); });
    gl.enable(gl.BLEND);
    // Glyphs are rasterised once per size into one texture.
    this.sheet = new OffscreenCanvas(ATLAS, ATLAS); this.sc = this.sheet.getContext('2d', { willReadFrequently: true });
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
    gl.uniform1i(gl.getUniformLocation(prog, 'atlas'), 0); gl.uniform1i(gl.getUniformLocation(prog, 'art'), 1);
    this.loadArt(gl);
    this.path = new Path(); this.quality = 1; this.ox = this.oy = 0;
    this.resize();
  }
  loadArt(gl) {
    const { sheet, regions } = paintArt();
    this.art = regions;
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet); gl.generateMipmap(gl.TEXTURE_2D);
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
    const af = gl.getExtension('EXT_texture_filter_anisotropic'); if (af) gl.texParameterf(gl.TEXTURE_2D, af.TEXTURE_MAX_ANISOTROPY_EXT, 2);
    gl.activeTexture(gl.TEXTURE0);
    sheet.width = sheet.height = 1; // give the memory back
  }
  resize() {
    const r = this.canvas.getBoundingClientRect();
    if (!r.height) return;
    const px = Math.min(r.height, 1080) * this.quality;
    this.canvas.height = Math.round(px); this.canvas.width = Math.round(px * r.width / r.height);
    this.k = this.canvas.height / H; this.W = this.canvas.width / this.k;
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.gl.uniform2f(this.uView, this.W, H); this.gl.uniform1f(this.uK, this.k);
    this.fonts = {}; this.sheetY = 0; this.sc.clearRect(0, 0, ATLAS, ATLAS);
  }

  /** Start a frame. `hold` is afterglow: 0 wipes, 1 is a long trail. */
  begin(dt, hold = 0.6) {
    this.n = 0; this.ox = this.oy = 0;
    this.decay = hold <= 0 ? null : [0.86, 0.93, 0.62].map((v) => Math.pow(v * hold, dt * 60));
  }
  /** Send the frame to the GPU. */
  end() {
    const gl = this.gl, count = this.n;
    if (this.decay) this.dim(gl); else gl.clear(gl.COLOR_BUFFER_BIT);
    if (!count) return;
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.STREAM_DRAW, 0, count * FLOATS); // new storage, so we never wait for the GPU
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
  }
  /** Afterglow: a full-screen rectangle that darkens the previous frame. */
  dim(gl) {
    if (!this.dimmer) { this.dimmer = new Float32Array(FLOATS * 2); }
    const d = this.dimmer, W = this.W;
    const rest = [...this.decay, 1, 0, 0, 0, 0, 1, 1, 1, 1, 1];
    d.set([0, 0, W, 0, W, H, 0, 0, ...rest, 0, 0, W, H, 0, H, 0, 0, ...rest]);
    gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.STREAM_DRAW); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, 2);
  }
  shift(x, y) { this.ox = x; this.oy = y; }

  put(ax, ay, bx, by, cx, cy, dx, dy, color, alpha, kind) {
    if (this.n >= MAX) return;
    const d = this.data, i = this.n++ * FLOATS, c = rgb(color);
    d[i] = ax; d[i + 1] = ay; d[i + 2] = bx; d[i + 3] = by; d[i + 4] = cx; d[i + 5] = cy; d[i + 6] = dx; d[i + 7] = dy;
    d[i + 8] = c[0]; d[i + 9] = c[1]; d[i + 10] = c[2]; d[i + 11] = alpha; d[i + 20] = kind;
  }

  /** Textured surface with corners [x, y] clockwise from top left. `w` is depth per corner, for perspective.
   *  `part` picks a sub-rectangle of the picture: [u0, v0, u1, v1] from 0 to 1. */
  quad(name, p, { w, alpha = 1, tint = '#ffffff', add = false, part } = {}) {
    const r = this.art[name];
    if (!r) throw new Error(`No art called ${name}`);
    const i = this.n * FLOATS, d = this.data, { ox, oy } = this;
    this.put(p[0][0] + ox, p[0][1] + oy, p[1][0] + ox, p[1][1] + oy, p[2][0] + ox, p[2][1] + oy, p[3][0] + ox, p[3][1] + oy, tint, alpha, add ? 4 : 3);
    const [a, b, c, e] = part || [0, 0, 1, 1];
    d[i + 12] = r.u + r.w * a; d[i + 13] = r.v + r.h * b; d[i + 14] = r.w * (c - a); d[i + 15] = r.h * (e - b);
    d[i + 16] = w ? w[0] : 1; d[i + 17] = w ? w[1] : 1; d[i + 18] = w ? w[2] : 1; d[i + 19] = w ? w[3] : 1;
  }
  /** Picture in an upright rectangle from its top left corner. */
  image(name, x, y, w, h, opt) { this.quad(name, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], opt); }
  /** Picture centred on a point, optionally turned. Negative sizes mirror it. */
  sprite(name, x, y, w, h = w, rot = 0, opt) {
    const c = Math.cos(rot) / 2, s = Math.sin(rot) / 2, ax = w * c, ay = w * s, bx = -h * s, by = h * c;
    this.quad(name, [[x - ax - bx, y - ay - by], [x + ax - bx, y + ay - by], [x + ax + bx, y + ay + by], [x - ax + bx, y - ay + by]], opt);
  }
  /** Thick rounded limb with a dark outline. */
  limb(color, width, trace, edge = '#1b1430') { this.hair(edge, trace, width + 6); this.hair(color, trace, width); }
  lines(color, width, glow, alpha, trace) {
    const p = this.path.reset(), { ox, oy } = this; trace(p);
    for (const s of p.subs) for (let i = 2; i < s.length; i += 2) this.put(s[i - 2] + ox, s[i - 1] + oy, s[i] + ox, s[i + 1] + oy, width, glow, 0, 0, color, alpha, 0);
  }

  /** Glowing line: bright core plus bloom. */
  stroke(color, width, trace, alpha = 1) { this.lines(color, width, Math.min(13, 3 + width * 2), alpha, trace); }
  /** Plain line without bloom, for backgrounds. */
  hair(color, trace, width = 1.2, alpha = 1) { this.lines(color, width, 0, alpha, trace); }
  /** Solid shape: black body hides what is behind it, then the glowing outline. */
  solid(color, width, trace, alpha = 1, body = '#000') { this.fill(body, trace); this.stroke(color, width, trace, alpha); }
  fill(color, trace, alpha = 1) {
    const p = this.path.reset(), { ox, oy } = this; trace(p);
    for (const s of p.subs) if (s.length >= 6) for (const [a, b, c] of triangles(s)) this.put(s[a] + ox, s[a + 1] + oy, s[b] + ox, s[b + 1] + oy, s[c] + ox, s[c + 1] + oy, 0, 0, color, alpha, 1);
  }
  line(color, w, x1, y1, x2, y2, a) { this.stroke(color, w, (c) => { c.moveTo(x1, y1); c.lineTo(x2, y2); }, a); }
  circle(color, w, x, y, r, a) { this.stroke(color, w, (c) => c.arc(x, y, r, 0, 7), a); }
  /** Display text, traced by the beam. y is the top of the capitals. */
  title(str, x, y, size, color = C.strike, align = 'left', reveal = 1, alpha = 1) {
    this.stroke(color, Math.max(1.6, size / 15), (c) => traceText(c, str, x, y, size, align, reveal), alpha);
  }

  /** Display text with a dark edge, readable on top of artwork. */
  sign(str, x, y, size, color = '#ffffff', align = 'left', alpha = 1) {
    const w = Math.max(2.4, size / 9), t = (c) => traceText(c, str, x, y, size, align);
    this.hair('#1b1430', t, w + Math.max(6, size / 7), alpha); this.hair(color, t, w, alpha);
  }

  font(px) {
    if (this.fonts[px]) return this.fonts[px];
    const c = this.sc; c.font = `${px}px "Martian Mono"`; c.textBaseline = 'alphabetic'; c.fillStyle = '#fff';
    const adv = c.measureText('M').width, w = Math.ceil(adv) + 2, h = Math.ceil(px * 1.5), per = Math.floor(ATLAS / w), y0 = this.sheetY;
    for (let i = 0; i < 95; i++) c.fillText(String.fromCharCode(32 + i), (i % per) * w + 1, y0 + Math.floor(i / per) * h + Math.round(px * 1.1));
    this.sheetY += Math.ceil(95 / per) * h;
    const gl = this.gl; gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.sheet);
    return (this.fonts[px] = { adv, w, h, per, y0, up: Math.round(px * 1.1) });
  }
  /** Reading text in Martian Mono. y is the baseline. */
  text(str, x, y, size = 16, color = C.beam, align = 'left', alpha = 1) {
    str = String(str);
    const k = this.k, f = this.font(Math.max(8, Math.round(size * k))), W = str.length * f.adv / k, snap = (v) => Math.round(v * k) / k;
    let px = align === 'center' ? x - W / 2 : align === 'right' ? x - W : x;
    for (const ch of str) {
      const i = ch.charCodeAt(0) - 32;
      if (i > 0 && i < 95) this.put(snap(px + this.ox) - 1 / k, snap(y + this.oy) - f.up / k, f.w / k, f.h / k, (i % f.per) * f.w / ATLAS, (f.y0 + Math.floor(i / f.per) * f.h) / ATLAS, f.w / ATLAS, f.h / ATLAS, color, alpha, 2);
      px += f.adv / k;
    }
  }
}

/** Ear clipping on a flat [x, y, ...] outline. Convex shapes take the fast path. */
export function triangles(s) {
  let n = s.length / 2;
  if (s[0] === s[2 * n - 2] && s[1] === s[2 * n - 1]) n--;
  const cross = (a, b, c) => (s[b] - s[a]) * (s[c + 1] - s[a + 1]) - (s[b + 1] - s[a + 1]) * (s[c] - s[a]);
  const ids = Array.from({ length: n }, (_, i) => i * 2), out = [];
  let area = 0, pos = 0, neg = 0;
  for (let i = 0; i < n; i++) { const a = ids[i], b = ids[(i + 1) % n], c = ids[(i + 2) % n], z = cross(a, b, c); if (z > 1e-6) pos++; else if (z < -1e-6) neg++; area += s[a] * s[b + 1] - s[b] * s[a + 1]; }
  if (!pos || !neg) { for (let i = 1; i < n - 1; i++) out.push([0, ids[i], ids[i + 1]]); return out; }
  const sign = area > 0 ? 1 : -1;
  for (let guard = 0; ids.length > 3 && guard < 400; guard++) {
    const m = ids.length;
    let cut = false;
    for (let i = 0; i < m; i++) {
      const a = ids[(i + m - 1) % m], b = ids[i], c = ids[(i + 1) % m];
      if (cross(a, b, c) * sign <= 0) continue;
      if (ids.some((q) => q !== a && q !== b && q !== c && cross(a, b, q) * sign >= 0 && cross(b, c, q) * sign >= 0 && cross(c, a, q) * sign >= 0)) continue;
      out.push([a, b, c]); ids.splice(i, 1); cut = true; break;
    }
    if (!cut) break;
  }
  if (ids.length === 3) out.push([...ids]);
  return out;
}

export const poly = (pts, close = true) => (c) => {
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  if (close) c.closePath();
};
/** Places a shape made of [x, y] points: scale, rotate, move. */
export const place = (pts, x, y, s = 1, r = 0) => {
  const cs = Math.cos(r) * s, sn = Math.sin(r) * s;
  return pts.map(([a, b]) => [x + a * cs - b * sn, y + a * sn + b * cs]);
};
