// Leaderboards, kept in this browser profile only.
const KEY = 'handshake.scores', KEEP = 10;
const RUDE = new Set(['ASS', 'SEX', 'FUK', 'FUC', 'FCK', 'FUX', 'CUM', 'TIT', 'KKK', 'NIG', 'FAG', 'CNT', 'DIK', 'DIC', 'COK', 'COC', 'JIZ', 'PIS', 'SHT', 'WTF', 'GAY', 'JEW', 'NAZ', 'HOE', 'SUK', 'VAG', 'POO', 'PEE', 'BUM', 'STD']);
const today = () => new Date().toLocaleDateString('sv');

export class Scores {
  constructor(store = localStorage) { this.store = store; try { this.all = JSON.parse(store.getItem(KEY)) || {}; } catch { this.all = {}; } }
  top(id, n = 5) { return (this.all[id] || []).slice(0, n); }
  best(id) { return this.all[id]?.[0]?.score || 0; }
  /** Place this score would take, 1 = first. 0 if it does not make the board. */
  rank(id, score) { const list = this.all[id] || [], i = list.filter((e) => e.score >= score).length; return score > 0 && i < KEEP ? i + 1 : 0; }
  add(id, name, score) {
    const entry = { name: RUDE.has(name) ? 'ACE' : name, score, day: today() };
    const list = (this.all[id] ||= []);
    list.push(entry); list.sort((a, b) => b.score - a.score); list.length = Math.min(list.length, KEEP);
    this.store.setItem(KEY, JSON.stringify(this.all));
    return entry;
  }
  bestToday() { // one entry per game that has a score today
    return Object.entries(this.all).map(([id, l]) => ({ id, ...l.find((e) => e.day === today()) })).filter((e) => e.score);
  }
  clear() { this.all = {}; this.store.removeItem(KEY); }
}
