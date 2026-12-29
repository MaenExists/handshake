// Single-stroke vector font on a 4 x 6 grid, the way arcade vector monitors drew
// text: the beam traces each letter. "02" is x=0, y=2. "|" lifts the beam.
const G = {
  A: '06 02 20 42 46|04 44', B: '00 06 36 45 44 33 03|33 42 41 30 00', C: '40 10 01 05 16 46', D: '00 06 26 44 42 20 00',
  E: '40 00 06 46|03 33', F: '40 00 06|03 33', G: '41 40 10 01 05 16 46 43 23', H: '00 06|40 46|03 43', I: '00 40|20 26|06 46',
  J: '40 45 36 16 05', K: '00 06|40 03 46', L: '00 06 46', M: '06 00 23 40 46', N: '06 00 46 40', O: '10 30 41 45 36 16 05 01 10',
  P: '06 00 30 41 42 33 03', Q: '10 30 41 45 36 16 05 01 10|24 46', R: '06 00 30 41 42 33 03|13 46', S: '40 10 01 02 13 33 44 45 36 06',
  T: '00 40|20 26', U: '00 05 16 36 45 40', V: '00 26 40', W: '00 06 23 46 40', X: '00 46|40 06', Y: '00 23 40|23 26', Z: '00 40 06 46',
  0: '10 30 41 45 36 16 05 01 10|14 32', 1: '11 20 26|16 36', 2: '01 10 30 41 42 06 46', 3: '00 40 23 33 44 45 36 16 05', 4: '36 30 04 44',
  5: '40 00 03 33 44 45 36 06', 6: '40 10 01 05 16 36 45 44 33 03', 7: '00 40 16', 8: '10 30 41 42 33 13 02 01 10|13 04 05 16 36 45 44 33', 9: '06 36 45 41 30 10 01 02 13 43',
  '.': '26 25', ',': '25 16', ':': '22 21|25 24', '-': '13 33', '+': '13 33|22 24', '!': '20 24|26 25', '?': '01 10 30 41 42 23 24|26 25',
  '/': '06 40', "'": '20 21', '%': '06 40|01 10|35 46', '<': '40 03 46', '>': '00 43 06', '*': '11 35|31 15|03 43', '_': '06 46', '=': '02 42|04 44', ' ': '',
};
const GLYPHS = Object.fromEntries(Object.entries(G).map(([k, s]) => [k, s
  ? s.split('|').map((l) => l.trim().split(' ').map((p) => [+p[0], +p[1]])) : []]));

export const textWidth = (str, size) => (String(str).length * 6 - 2) * size / 6;

/** Adds text to the current path. `size` is cap height; `reveal` 0..1 draws it in with the beam. */
export function traceText(c, str, x, y, size, align = 'left', reveal = 1) {
  str = String(str).toUpperCase();
  const k = size / 6, w = textWidth(str, size);
  let ox = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  const shown = reveal * str.length;
  for (let i = 0; i < str.length && i < shown; i++, ox += 6 * k) {
    for (const line of GLYPHS[str[i]] || GLYPHS['?']) {
      const n = Math.max(2, Math.ceil(line.length * Math.min(1, shown - i)));
      for (let j = 0; j < Math.min(n, line.length); j++) {
        const px = ox + line[j][0] * k, py = y + line[j][1] * k;
        j ? c.lineTo(px, py) : c.moveTo(px, py);
      }
    }
  }
}
