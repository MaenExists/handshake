// Pulls whole JPEG pictures out of a byte stream, whatever the camera puts between them.
export class JpegSplitter {
  constructor() { this.buf = new Uint8Array(0); }
  /** Feed a chunk, get back the complete pictures it finished. */
  push(chunk) {
    const b = new Uint8Array(this.buf.length + chunk.length); b.set(this.buf); b.set(chunk, this.buf.length);
    const out = []; let at = 0;
    for (;;) {
      const s = find(b, 0xd8, at); if (s < 0) { at = Math.max(at, b.length - 1); break; }
      const e = end(b, s); if (e < 0) { at = s; break; }
      out.push(b.slice(s, e)); at = e;
    }
    this.buf = b.slice(at);
    if (this.buf.length > 8e6) this.buf = new Uint8Array(0); // not a picture stream
    return out;
  }
}
const find = (b, code, from) => { for (let i = b.indexOf(0xff, from); i >= 0 && i < b.length - 1; i = b.indexOf(0xff, i + 1)) if (b[i + 1] === code) return i; return -1; };
/** Walks the header segments by length, so a thumbnail inside them is not mistaken for the end. */
function end(b, s) {
  let i = s + 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return i; // damaged: skip on
    if (b[i + 1] === 0xff) { i++; continue; }
    const len = b[i + 2] * 256 + b[i + 3];
    if (b[i + 1] === 0xda) { const e = find(b, 0xd9, i + 2 + len); return e < 0 ? -1 : e + 2; }
    i += 2 + len;
  }
  return -1;
}
