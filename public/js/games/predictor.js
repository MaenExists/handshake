// Learns how people throw. Several simple models each guess the next throw; the
// ones that have been right lately get the vote. Counts persist, so it gets
// better over the course of the exhibition.
export const MOVES = ['rock', 'paper', 'scissors'];
export const beats = (m) => MOVES[(MOVES.indexOf(m) + 1) % 3]; // what beats m
export const judge = (you, it) => (you === it ? 'draw' : beats(it) === you ? 'win' : 'loss');

const KEYS = [
  () => 'any',
  (h) => `1:${h.at(-1)?.you}`,
  (h) => `2:${h.at(-2)?.you},${h.at(-1)?.you}`,
  (h) => `o:${h.at(-1)?.you},${h.at(-1)?.result}`,
  (h) => `n:${h.length}`, // opening habits: most people open with rock or scissors
];

export class Predictor {
  constructor(saved = {}) { this.counts = saved.counts || {}; this.seen = saved.seen || 0; this.history = []; this.trust = KEYS.map(() => 1); }
  guess(i) {
    const c = this.counts[i + KEYS[i](this.history)] || [0, 0, 0], total = c[0] + c[1] + c[2];
    const top = c.indexOf(Math.max(...c));
    return { move: MOVES[top], strength: total ? (c[top] + 0.33) / (total + 1) : 0 };
  }
  /** Picks the machine's move from past rounds only, before the player throws. */
  choose(random = Math.random) {
    const vote = [0, 0, 0];
    KEYS.forEach((_, i) => { const g = this.guess(i); vote[MOVES.indexOf(g.move)] += g.strength * this.trust[i]; });
    const best = Math.max(...vote);
    if (!best || random() < 0.12) return MOVES[Math.floor(random() * 3)]; // stay a little unpredictable
    return beats(MOVES[vote.indexOf(best)]);
  }
  learn(you, result) {
    KEYS.forEach((key, i) => {
      const g = this.guess(i);
      this.trust[i] = this.trust[i] * 0.8 + (g.strength && g.move === you ? 0.4 : 0);
      const c = (this.counts[i + key(this.history)] ||= [0, 0, 0]);
      c[MOVES.indexOf(you)]++;
      if (c[0] + c[1] + c[2] > 200) this.counts[i + key(this.history)] = c.map((n) => n / 2); // forget slowly
    });
    this.history.push({ you, result }); this.seen++;
  }
  save() { return { counts: this.counts, seen: this.seen }; }
}
