// „Gezielt üben“ (Roadmap 05, C-03): Welche Situation kommt als Nächstes? 60 % Schwächen, 30 % normal, 10 % Situationen
// gemeisterter Fehler. Dazu das Austeilen einer Hand, die an dieser Situation beginnt. Rein, ohne Netz und DOM.
import { pathTo, pickWeighted, reachWeights } from './spots.js';

/** Anteile der Mischung. Was mangels Daten nicht geht, wird normal gezogen. */
export const MIX = { weak: .6, mastered: .1, normal: .3 };
/** Ab so vielen Entscheidungen zählt eine Situation im Leck-Ranking … */
const MIN_DECISIONS = 3;
/** … und ab diesem EV-Verlust je Entscheidung (BB) gilt sie als Schwäche. */
export const LEAK_LOSS = .05;

/** Leck-Ranking aus der Situations-Statistik (dash.spots): höchster EV-Verlust je Entscheidung zuerst. */
export function leakRanking(spots) {
  return Object.entries(spots)
    .filter(([, s]) => s?.n >= MIN_DECISIONS)
    .map(([k, s]) => ({ k, ...s, avg: s.loss / s.n, rate: s.wrong / s.n }))
    .sort((a, b) => b.avg - a.avg);
}

/** Knoten einer Situation wie 'flop:f_ip', wenn sie zum Modus gehört und dort etwas zu entscheiden ist, sonst null. */
function nodeIn(key, mode, tree) {
  const [m, node] = String(key).split(':');
  return m === mode && Object.hasOwn(tree, node) && !tree[node].t ? node : null;
}
/** Schwächen eines Modus als [{ node, w }], Gewicht ist der EV-Verlust je Entscheidung. */
export function weakNodes(spots, mode, tree) {
  return leakRanking(spots)
    .filter(s => Number.isFinite(s.avg) && s.avg >= LEAK_LOSS)
    .map(s => ({ node: nodeIn(s.k, mode, tree), w: s.avg }))
    .filter(s => s.node);
}
/** Situationen gemeisterter Fehler (review.done, Schlüssel 'made|spot|orig') als [{ node, w }], Gewicht ist die Anzahl. */
export function masteredNodes(done, mode, tree) {
  const count = new Map();
  for (const d of done) {
    const node = nodeIn(String(d.k).split('|')[1], mode, tree);
    if (node) count.set(node, (count.get(node) || 0) + 1);
  }
  return [...count].map(([node, w]) => ({ node, w }));
}

/** Zieht die nächste Situation: { kind: 'weak' | 'mastered' | 'normal', node } (node null: normale Hand von vorn). */
export function pickFocus({ weak, mastered }, rand) {
  const r = rand();
  const [kind, list] = r < MIX.weak ? ['weak', weak] : r < MIX.weak + MIX.mastered ? ['mastered', mastered] : ['normal', []];
  const i = pickWeighted(list.map(x => x.w), rand);
  return i < 0 ? { kind: 'normal', node: null } : { kind, node: list[i].node };
}

/**
 * Teilt eine Hand aus, die am Knoten node beginnt. Beide Hände werden so gezogen, wie sie im Gleichgewicht dorthin kommen
 * (Startgewicht mal Strategie auf dem Weg). sol: Lösung mit sb, bb und n. Ergebnis { pos, mi, bi, path } mit den Indizes
 * von Held und Gegner, oder null, wenn die Situation auf diesem Board nicht vorkommt.
 */
export function dealAt(sol, tree, root, node, rand) {
  const path = pathTo(tree, root, node);
  if (!path) return null;
  const pos = tree[node].p, opp = pos === 'SB' ? 'BB' : 'SB', side = p => p === 'SB' ? sol.sb : sol.bb;
  const mine = side(pos), his = side(opp), mi = pickWeighted(reachWeights(mine, sol.n, tree, path, pos), rand);
  if (mi < 0) return null;
  const me = [Math.floor(mine.c[mi] / 52), mine.c[mi] % 52];
  const free = c => !me.includes(Math.floor(c / 52)) && !me.includes(c % 52);
  const bi = pickWeighted(reachWeights(his, sol.n, tree, path, opp).map((w, i) => free(his.c[i]) ? w : 0), rand);
  return bi < 0 ? null : { pos, mi, bi, path };
}
