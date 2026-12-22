// „Warum?“: Begründung einer Entscheidung aus den Solver-Daten (Roadmap 05, C-02). Rein, ohne DOM.
// Strukturen rein, Zahlen und fertige Sätze raus. Alle Regeln und Schwellen stehen als Tabelle in docs/DETAILS.md
// („Warum?“); es gibt keine freie Textgenerierung. Die Einordnung folgt immer der EV-Tabelle (judge in rating.js).
import { CMB } from './cards.js';
import { eval7 } from './evaluator.js';
import { judge } from './rating.js';
import { fR } from './hutree.js';
import { pathTo } from './spots.js';

/** Abstand in BB, unter dem Optionen als gleichwertig gelten (dieselbe Grenze wie in grade()). */
export const TIE = .03;
/** Zittern, mit dem der River-Solver die EVs auswertet (EPS_EV in solver/riversolve.js). */
export const EPS_EV = .005;
/** Ab diesem Anteil beigemischter seltener Züge weist der Text darauf hin (nur River). */
export const NOISE = .1;
/** Blocker nennen wir nur ab diesem Unterschied zwischen den Gruppen; jede Gruppe muss mindestens BLOCK_GROUP der Range sein. */
export const BLOCK_DIFF = .05, BLOCK_GROUP = .05;
/** Aktionen, die deine Range seltener spielt, gelten als „kommt praktisch nicht vor“. */
export const OFFPATH = .005;
/** Nach einem Check: ab dieser Häufigkeit nennen wir, dass der Gegner selbst setzt (und nur, wenn er öfter setzt, als er auf deine Bet foldet). */
export const PROBE = .25;
/** Um so viel muss deine Equity gegen die weitermachenden Hände unter der gegen alle liegen, damit wir beide vergleichen. */
export const SHIFT = .02;
/** River: Value-Bet ab dieser Equity gegen die weitermachenden Hände, Bluff unter BLUFF. */
export const VALUE = .5, BLUFF = .2;
/** Zwei Einsatzgrößen: Ab diesem Unterschied bei Folds oder Equity spricht eine Zahl für die bessere Größe. */
export const CLEAR = .005;
/** Weicht die eigene Rechnung weniger BB von der EV-Tabelle ab, bestätigt sie auch einen kleinen Vorsprung. */
export const MATCH = .01;

const nf = (x, d) => x.toFixed(d).replace('.', ',');
const bb = x => nf(x, Math.abs(x - Math.round(x)) < .005 ? 0 : 2);
/** Anteil als Prozent; 0 % und 100 % nur, wenn exakt. */
export function pct(x, d = 0) {
  if (x < 1e-9) return '0 %'; // 1e-9: nur Rundungsreste der Gleitkommarechnung
  if (x > 1 - 1e-9) return '100 %';
  const step = 10 ** -d, p = x * 100;
  if (p < step) return `unter ${nf(step, d)} %`;
  if (p > 100 - step) return `über ${nf(100 - step, d)} %`;
  return nf(p, d) + ' %';
}
/** „nur 5 %“, aber „0 %“ und „unter 1 %“ ohne „nur“. */
const only = (x, d) => (x * 100 < 10 ** -d ? '' : 'nur ') + pct(x, d);
/** „nur 5 % der Hände“ oder „keine der Hände“. */
const few = x => x < 1e-9 ? 'keine der Hände' : only(x, 0) + ' der Hände';
/** „20 % seiner Hände“ und „gegen den Rest“; foldet er nie, gibt es keinen Rest. */
const folded = r => r.fold < 1e-9 ? 'keine seiner Hände' : pct(r.fold) + ' seiner Hände';
const rest = r => r.fold < 1e-9 ? 'gegen sie' : 'gegen den Rest';
const isBet = a => a !== 'check' && a !== 'fold' && a !== 'call';
const NAME = { check: 'Check', fold: 'Fold', call: 'Call', raise: 'Raise', '3bet': '3-Bet', '4bet': '4-Bet', jam: 'All-in' };
const list = xs => xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' und ' + xs[xs.length - 1];

// ---------- Zahlen ----------

/** Startgewichte mal Strategie von pos auf dem Weg; strat(id, i, k) in 0..1. eps mischt seltene Züge bei wie der Solver. */
export function reach(w, tree, path, pos, strat, eps = 0) {
  const mine = path.filter(([id]) => tree[id].p === pos);
  return w.map((x, i) => mine.reduce((v, [id, k]) => v * (strat(id, i, k) * (1 - eps) + eps / tree[id].a.length), x));
}

let lastEq = null;
/**
 * Exakte Flop-Equity der Hand me gegen jede andere Kombo über alle 990 Turn-/River-Karten; Ergebnis (a, b) → 0..1.
 * Statt jede Kombo mit jeder Turn-/River-Karte zu bewerten, wird jede Gruppe aus vier freien Karten einmal bewertet
 * und auf ihre sechs Aufteilungen „Hand des Gegners | Turn und River“ verteilt. Die letzte Hand bleibt gemerkt.
 */
export function flopEquities(me, board) {
  const key = [...me, ...board].join();
  if (lastEq?.key === key) return lastEq.get;
  const used = new Set([...me, ...board]), rest = [];
  for (let k = 0; k < 52; k++) if (!used.has(k)) rest.push(k);
  const N = rest.length, my = new Int32Array(N * N), W = new Float64Array(N * N), h = new Int32Array(7), pos = new Map(rest.map((c, i) => [c, i]));
  h[0] = board[0]; h[1] = board[1]; h[2] = board[2]; h[3] = me[0]; h[4] = me[1];
  for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) { h[5] = rest[a]; h[6] = rest[b]; my[a * N + b] = eval7(h); }
  const add = (hand, run, z) => { const v = my[run]; W[hand] += v > z ? 1 : v === z ? .5 : 0; };
  for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) for (let c = b + 1; c < N; c++) for (let d = c + 1; d < N; d++) {
    h[3] = rest[a]; h[4] = rest[b]; h[5] = rest[c]; h[6] = rest[d];
    const z = eval7(h), ab = a * N + b, ac = a * N + c, ad = a * N + d, bc = b * N + c, bd = b * N + d, cd = c * N + d;
    add(ab, cd, z); add(cd, ab, z); add(ac, bd, z); add(bd, ac, z); add(ad, bc, z); add(bc, ad, z);
  }
  const runs = (N - 2) * (N - 3) / 2;
  const get = (x, y) => { const i = pos.get(x), j = pos.get(y); return W[Math.min(i, j) * N + Math.max(i, j)] / runs; };
  lastEq = { key, get };
  return get;
}

const sum = (xs, f = x => x) => { let s = 0; for (let i = 0; i < xs.length; i++) s += f(xs[i], i); return s; };
/** Equity gegen die Hände mit Gewicht w; null ohne Hände. */
const eqAgainst = (S, w) => { const W = sum(w); return W > 0 ? sum(w, (x, i) => x > 0 ? x * S.eq[i] : 0) / W : null; };
/** Strategie einer Hand an einem Knoten, auf Summe 1 gebracht (die Daten sind gerundet). */
const row = (S, id, i) => { const r = S.tree[id].a.map((_, k) => S.strat(id, i, k)), t = sum(r); return t > 0 ? r.map(x => x / t) : r.map(() => 1 / r.length); };

/** Reaktion der Gegner-Range auf Aktion k: Anteile je Antwort, Equity gegen die Hände, die weitermachen (split: Anteil geteilter Pots daran); null, wenn er nicht mehr entscheidet. */
export function reaction(S, k) {
  const id = S.tree[S.id].c[k], n = S.tree[id], W = sum(S.w);
  if (n.t || n.p === S.pos || !(W > 0)) return null;
  const share = n.a.map(() => 0), cont = new Array(S.w.length).fill(0), fi = n.a.indexOf('fold');
  S.w.forEach((w, i) => { if (!(w > 0)) return; const r = row(S, id, i); r.forEach((x, a) => { share[a] += w * x / W; if (a !== fi) cont[i] += w * x; }); });
  const fold = fi < 0 ? 0 : share[fi], C = sum(cont), on = C > 1e-12;
  return { node: id, acts: n.a, share, fold, eqCont: on ? eqAgainst(S, cont) : null, split: on ? sum(cont, (w, i) => S.eq[i] === .5 ? w : 0) / C : 0 };
}

/** Preis eines Calls, der den Knoten beendet: benötigter und vorhandener Anteil am Pot; null, wenn es hier keinen solchen Call gibt. */
export function price(S) {
  const n = S.tree[S.id], f = n.a.indexOf('fold'), c = n.a.indexOf('call');
  if (f < 0 || c < 0) return null;
  const tf = S.tree[n.c[f]], t = S.tree[n.c[c]], W = sum(S.w);
  if (!t.t || tf.t !== 'fold' || !(W > 0)) return null;
  const cost = t.inv + (S.pos === 'SB' ? 1 : -1) * tf.sb, eq = eqAgainst(S, S.w), d = t.d || 0;
  // Anteil, den das Modell rechnet: mit d wird die Equity-Realisierung geschätzt, sonst zählt die Equity genau
  const share = d ? sum(S.w, (w, i) => w > 0 ? w * (S.pos === 'SB' ? fR(S.eq[i], d) : 1 - fR(1 - S.eq[i], d)) : 0) / W : eq;
  const need = cost / t.pot, own = (share - need) * t.pot, table = S.ev[c] - S.ev[f];
  // Schluss nur, wenn eigene Rechnung und EV-Tabelle übereinstimmen
  const says = Math.abs(table) < TIE ? (Math.abs(own) < .1 ? 'gleich' : 'offen')
    : (Math.abs(own) >= TIE || Math.abs(own - table) < MATCH) && own > 0 === table > 0 ? (table > 0 ? 'mehr' : 'weniger') : 'offen';
  return { cost, pot: t.pot, inv: t.inv, need, eq, share, exact: !d, says, split: S.kind === 'river' && S.w.some((w, i) => w > 0 && S.eq[i] === .5) };
}

/** Anteil der Kombos zweier Gruppen, den deine Karten entfernen; a(i), b(i) = Zugehörigkeit 0..1. null, wenn nicht nennenswert. */
export function blockers(S, a, b) {
  const all = sum(S.full), A = sum(S.full, (w, i) => w && w * a(i)), B = sum(S.full, (w, i) => w && w * b(i));
  if (!(all > 0) || A < BLOCK_GROUP * all || B < BLOCK_GROUP * all) return null;
  const ra = 1 - sum(S.w, (w, i) => w && w * a(i)) / A, rb = 1 - sum(S.w, (w, i) => w && w * b(i)) / B;
  return Math.abs(ra - rb) >= BLOCK_DIFF ? { a: Math.max(0, ra), b: Math.max(0, rb) } : null;
}

const BANDS = [[0, .2, '0–20 %'], [.2, .4, '20–40 %'], [.4, .6, '40–60 %'], [.6, .8, '60–80 %'], [.8, 1.01, '80–100 %']];
/** Verteilung deiner Hand gegen die Range: am River gewonnen/geteilt/verloren, sonst fünf Equity-Bänder. */
export function distribution(S) {
  const W = sum(S.w), part = f => sum(S.w, (w, i) => w > 0 && f(S.eq[i]) ? w : 0) / W;
  return S.kind === 'river'
    ? [{ label: 'schlägst du', share: part(e => e > .5) }, { label: 'Split Pot', share: part(e => e === .5) }, { label: 'schlagen dich', share: part(e => e < .5) }]
    : BANDS.map(([lo, hi, label]) => ({ label, share: part(e => e >= lo && e < hi) }));
}

/** Wie oft deine Range an diesem Knoten Aktion k spielt (0, wenn sie ihn nie erreicht). */
const ownFreq = (S, k) => { const W = sum(S.own); return W > 0 ? sum(S.own, (w, i) => w > 0 ? w * S.ownStrat(i, k) : 0) / W : 0; };

// ---------- Sätze ----------

function priceText(p, pos) {
  const base = `Ein Call kostet ${bb(p.cost)} BB, danach liegen ${bb(p.pot)} BB im Pot: Du brauchst ${pct(p.need, 1)} davon.`;
  const end = { mehr: 'Call bringt damit mehr als Fold.', weniger: 'Call bringt damit weniger als Fold.', gleich: 'Call und Fold sind damit praktisch gleich gut.',
    offen: 'Diese Rechnung mit gerundeten Strategien trifft die EV-Tabelle hier nicht genau; es gilt die Tabelle.' }[p.says];
  return p.exact ? `${base} Deine Equity ist ${pct(p.eq, 1)}${p.split ? ' (Split Pots zählen halb)' : ''}, und nach dem Call wird nicht mehr gesetzt. ${end}`
    : `${base} Deine Equity ist ${pct(p.eq, 1)}. Weil die Hand weitergeht, zählt sie nicht eins zu eins: Das Modell schätzt deinen Anteil ${pos === 'SB' ? 'in Position' : 'außer Position'} auf ${pct(p.share, 1)}. ${end}`;
}
function reactionText(S, k, r) {
  let s = `Auf „${S.labels[k]}“ antwortet seine Range so: ${r.acts.map((a, i) => `${NAME[a] || 'Bet'} ${pct(r.share[i])}`).join(', ')}.`;
  if (r.eqCont !== null && r.fold > 0) s += ` Gegen die Hände, die weitermachen, hast du ${pct(r.eqCont, 1)} Equity.`;
  if (ownFreq(S, k) < OFFPATH) s += ' Deine Range spielt diesen Zug in der Lösung praktisch nie, deshalb ist die Reaktion darauf weniger verlässlich.';
  return s;
}
function blockerText(S, bet) {
  if (bet >= 0) {
    const id = S.tree[S.id].c[bet], fi = S.tree[id].a.indexOf('fold'), folds = S.w.map((_, i) => S.full[i] > 0 ? row(S, id, i)[fi] : 0);
    const b = blockers(S, i => 1 - folds[i], i => folds[i]);
    if (!b) return null;
    const on = `auf „${S.labels[bet]}“`;
    return b.a > b.b
      ? `Blocker: Deine Karten nehmen dem Bot ${pct(b.a)} der Hände, die ${on} weitermachen, aber ${few(b.b)}, die folden. Er foldet dadurch etwas öfter.`
      : `Blocker: Deine Karten nehmen dem Bot ${pct(b.b)} der Hände, die ${on} folden, aber ${few(b.a)}, die weitermachen. Er foldet dadurch etwas seltener.`;
  }
  if (S.kind !== 'river' || !S.tree[S.id].a.includes('call')) return null;
  const b = blockers(S, i => S.eq[i] < .5 ? 1 : 0, i => S.eq[i] > .5 ? 1 : 0);
  // die Folge für die Equity nur behaupten, wenn sie (mit Split Pots) auch herauskommt
  if (!b || b.a > b.b !== eqAgainst(S, S.w) > eqAgainst(S, S.full)) return null;
  return b.a > b.b
    ? `Blocker: Deine Karten nehmen dem Bot ${pct(b.a)} der Hände, die dich schlagen, aber ${few(b.b)}, die du schlägst. Das hebt deine Equity.`
    : `Blocker: Deine Karten nehmen dem Bot ${pct(b.b)} der Hände, die du schlägst, aber ${few(b.a)}, die dich schlagen. Das senkt deine Equity.`;
}

/** Hauptgrund, warum Option x vor Option y liegt: [Regel, Satz]. Setzt voraus, dass die EV-Tabelle x mindestens TIE vor y sieht. */
function reason(S, x, y, P, R) {
  const L = S.labels.map(l => `„${l}“`), act = S.tree[S.id].a, a = act[x], b = act[y], rx = R(x), ry = R(y), eqAll = P?.eq ?? eqAgainst(S, S.w);
  const have = P && (P.exact ? `Du hast ${pct(P.eq, 1)} Equity` : `Das Modell schätzt deinen Anteil auf ${pct(P.share, 1)}`);
  if (a === 'call' && b === 'fold' && P?.says === 'mehr') return ['preis+', `${have}, gebraucht werden nur ${pct(P.need, 1)}.`];
  if (a === 'fold' && b === 'call' && P?.says === 'weniger') return ['preis-', `${have}, gebraucht werden ${pct(P.need, 1)}.`];
  if (isBet(b) && !isBet(a) && ry?.eqCont != null && ry.eqCont < VALUE) {
    if (a === 'fold') return ['fold-raise', `Der Bot foldet darauf ${folded(ry)}, ${rest(ry)} hast du ${only(ry.eqCont, 1)} Equity. Das reicht nicht.`];
    if (ry.eqCont <= eqAll - SHIFT) return ['passiv', `Auf ${L[y]} machen Hände weiter, gegen die du ${only(ry.eqCont, 1)} Equity hast; gegen alle seine Hände hier sind es ${pct(eqAll, 1)}.`];
    return ['schwach', `Auf ${L[y]} foldet der Bot ${folded(ry)}, und ${rest(ry)} hast du ${only(ry.eqCont, 1)} Equity.`];
  }
  if (a === 'check' && isBet(b) && rx) {
    const bets = 1 - rx.share[rx.acts.indexOf('check')];
    if (bets >= PROBE && bets > (ry?.fold ?? 0)) return ['probe', `Nach deinem Check setzt der Bot selbst mit ${pct(bets)} seiner Hände, auf ${L[y]} foldet er ${pct(ry?.fold ?? 0)}.`];
  }
  // Sprechen beide Zahlen für die schlechtere Größe, erklären sie nichts: dann bleibt es beim EV-Abstand
  if (isBet(a) && isBet(b) && rx?.eqCont != null && ry?.eqCont != null && (rx.fold - ry.fold >= CLEAR || rx.eqCont - ry.eqCont >= CLEAR))
    return ['groesse', `Auf ${L[x]} foldet der Bot ${folded(rx)}, und ${rest(rx)} hast du ${pct(rx.eqCont, 1)} Equity; auf ${L[y]} sind es ${pct(ry.fold)} und ${pct(ry.eqCont, 1)}.`];
  if (isBet(a) && !isBet(b) && rx?.eqCont != null) {
    if (rx.eqCont >= VALUE) return ['value', `Auch gegen die Hände, die weitermachen, hast du ${pct(rx.eqCont, 1)} Equity.${S.kind === 'river' && rx.eqCont >= VALUE + SHIFT && rx.split < .5 ? ' Das ist eine Value-Bet.' : ''}`];
    if (rx.fold > 0) return ['folds', `Auf ${L[x]} foldet der Bot ${folded(rx)}. Gegen den Rest hast du ${pct(rx.eqCont, 1)} Equity, zusammen bringt das mehr.${S.kind === 'river' && rx.eqCont < BLUFF ? ' Das ist ein Bluff.' : ''}`];
  }
  if (isBet(a) && rx?.fold >= 1) return ['alle-folden', `Auf ${L[x]} foldet der Bot alle seine Hände.`];
  if (S.empty) return ['ev', `Laut EV-Tabelle beträgt der Vorsprung ${nf(S.ev[x] - S.ev[y], 2)} BB.`];
  if (P && !isBet(a) && !isBet(b)) return ['ev', `Der Vorsprung beträgt ${nf(S.ev[x] - S.ev[y], 2)} BB. Er kommt aus der EV-Tabelle; für die Rechnung mit dem Preis sind die gerundeten Strategien hier zu ungenau.`];
  return ['ev', `Der Vorsprung beträgt ${nf(S.ev[x] - S.ev[y], 2)} BB. Er ergibt sich aus dem ganzen Spielbaum, eine einzelne Zahl oben erklärt ihn nicht.`];
}

/** Einordnung: { rule, best, other, text }. best und other sind Indizes; bei Gleichstand ohne schlechtere Wahl ist other -1. */
function verdict(S, P, R) {
  const j = judge(S.ev, S.k), L = S.labels, top = S.ev.map((_, i) => i).filter(i => S.ev[j.bi] - S.ev[i] < TIE);
  const same = top.length > 1 ? `${list(top.map(i => L[i]))} liegen weniger als 0,03 BB auseinander und sind praktisch gleich gut.` : '';
  if (same && top.includes(S.k)) return { rule: 'gleich', best: j.bi, other: -1, text: same };
  // erklärt wird der Abstand zu deiner Wahl, bei richtiger Wahl der zur nächstbesten Option
  const other = S.k !== j.bi ? S.k : S.ev.reduce((m, e, i) => i !== j.bi && (m < 0 || e > S.ev[m]) ? i : m, -1);
  const [rule, why] = reason(S, j.bi, other, P, R);
  return { rule, best: j.bi, other, text: `${same ? same + ' ' : ''}${L[j.bi]} ist besser als ${L[other]}. ${why}` };
}

/**
 * Begründung aus einer Situation S:
 * { kind, tree, id, pos, k, ev, labels, w, full, eq, strat(id, i, k), own, ownStrat(i, k), noise, fresh }
 * w: Gewicht je Gegner-Hand ohne Kollision mit deinen Karten, full: mit Kollision, eq: deine Equity je Gegner-Hand,
 * own/ownStrat: deine Range am Knoten, noise: Anteil beigemischter Züge, fresh: Der Gegner hat noch nicht gehandelt.
 * Ergebnis { empty, title, bars: [{ label, share, text }], points: [{ key, text }], verdict, price, reactions }.
 */
export function explain(S) {
  if (!(sum(S.w) > 0)) {
    return { empty: true, title: '', bars: [], points: [{ key: 'leer', text: 'In der Lösung kommt der Bot praktisch mit keiner Hand in diese Situation, die neben deinen Karten möglich ist. Eine Range, gegen die sich deine Hand messen ließe, gibt es hier nicht.' }], verdict: verdict({ ...S, empty: true }, null, () => null), price: null, reactions: {} };
  }
  const cache = {}, R = k => (cache[k] ??= { r: reaction(S, k) }).r, acts = S.tree[S.id].a, { bi } = judge(S.ev, S.k);
  const P = price(S), points = [], reactions = {}, add = (key, text) => { if (text) points.push({ key, text }); };
  // Am River steht dieselbe Zahl schon in den Balken; vor der ersten Aktion des Bots nennt sie der Flop-Modus am Anfang der Analyse
  if (!P && (S.kind === 'duel' || (S.kind === 'flop' && !S.fresh))) add('equity', `Im Schnitt hast du gegen diese Hände ${pct(eqAgainst(S, S.w), 1)} Equity.`);
  if (P) add('preis', priceText(P, S.pos));
  for (const k of new Set([S.k, bi])) if (isBet(acts[k]) && R(k)) { reactions[k] = R(k); add('reaktion', reactionText(S, k, R(k))); }
  add('blocker', blockerText(S, isBet(acts[bi]) && R(bi) ? bi : isBet(acts[S.k]) && R(S.k) ? S.k : -1));
  if (S.noise >= NOISE) add('selten', `Etwa ${pct(S.noise)} dieser Range sind seltene Züge, die der Solver beim Berechnen der EVs beimischt; im Gleichgewicht kommen sie hier kaum vor.`);
  const title = S.kind === 'river' ? 'Von den Händen, mit denen der Bot hier ist:' : 'Deine Equity gegen die Hände, mit denen der Bot hier ist:';
  return { empty: false, title, bars: distribution(S).map(b => ({ ...b, text: pct(b.share) })), points, verdict: verdict(S, P, R), price: P, reactions };
}

// ---------- Situationen aus den Solver-Daten ----------

/**
 * Flop oder River (Kombo-Ebene). sol: Lösung mit sb/bb { c, w } und n[Knoten].s in Prozent, tree: Spielbaum,
 * hero und board als Kartenzahlen, id: Knoten, an dem du handelst, k: deine Wahl, ev und labels je Option.
 */
export function postflopWhy({ kind, sol, tree, id, hero, board, k, ev, labels }) {
  const pos = tree[id].p, mine = pos === 'SB' ? sol.sb : sol.bb, his = pos === 'SB' ? sol.bb : sol.sb;
  const strat = (n, i, a) => sol.n[n].s[i * tree[n].a.length + a] / 100, path = pathTo(tree, kind === 'river' ? 'r_root' : 'f_root', id);
  const other = pos === 'SB' ? 'BB' : 'SB', cards = his.c.map(c => [Math.floor(c / 52), c % 52]);
  const free = cards.map(([a, b]) => !hero.includes(a) && !hero.includes(b));
  const pure = reach(his.w, tree, path, other, strat), cut = w => w.map((x, i) => free[i] ? x : 0);
  // Die River-EVs sind mit leichtem Zittern ausgewertet; die Range hier ist dieselbe, sonst passten Preis und EV-Tabelle nicht zusammen
  const full = kind === 'river' ? reach(his.w, tree, path, other, strat, EPS_EV) : pure;
  const W0 = sum(cut(pure)), w = W0 > 0 ? cut(full) : cut(pure);
  let eq;
  if (kind === 'river') { const me = eval7([...hero, ...board]); eq = cards.map(c => { const v = eval7([...c, ...board]); return me > v ? 1 : me === v ? .5 : 0; }); }
  else { const get = W0 > 0 ? flopEquities(hero, board) : null; eq = cards.map(([a, b], i) => get && free[i] ? get(a, b) : 0); }
  return explain({ kind, tree, id, pos, k, ev, labels, w, full, eq, strat, noise: W0 > 0 ? 1 - W0 / sum(w) : 0, fresh: !path.some(([n]) => tree[n].p !== pos),
    own: reach(mine.w, tree, path, pos, strat), ownStrat: (i, a) => strat(id, i, a) });
}

/** Preflop-Duell (Klassen-Ebene): Tabellen EQ und CPT aus preflop.js, h: deine Klasse. */
export function duelWhy({ EQ, CPT, tree, strat: st, id, h, k, ev, labels }) {
  const pos = tree[id].p, path = pathTo(tree, 'root', id), strat = (n, i, a) => st[n][i][a], ones = CMB.map(() => 1), combos = CMB.map(c => c.length);
  const r = reach(ones, tree, path, pos === 'SB' ? 'BB' : 'SB', strat);
  return explain({ kind: 'duel', tree, id, pos, k, ev, labels, strat, eq: EQ[h], w: r.map((x, o) => x * CPT[h][o]), full: r.map((x, o) => x * combos[o]), noise: 0,
    fresh: !path.some(([n]) => tree[n].p !== pos), own: reach(combos, tree, path, pos, strat), ownStrat: (i, a) => strat(id, i, a) });
}
