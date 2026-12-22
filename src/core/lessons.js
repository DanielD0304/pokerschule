// Inhalt der fünf Konzept-Lektionen (Roadmap 05, C-01). Rein, ohne Netz und DOM.
// Regel: Jede Zahl im Text wird aus den Solver-Daten (facts) oder aus reiner Arithmetik berechnet, und jede Aussage
// ist in test/lessons.test.js gegen public/data geprüft. Wer einen Text ändert, ändert auch den Test.
// ctx: { flop: { tree, boards }, river } wie in spots.js; welche Boards eine Lektion braucht, steht in needs.
import { cardFromStr, classOfInts, idLabel, labelId } from './cards.js';
import { eval7, category } from './evaluator.js';
import { requiredEquity } from './potodds.js';
import { makeSpot, pathTo, reachWeights, MODEL } from './spots.js';
import { LESSON_LIST, PRACTICE_N } from './lessonlist.js';

// ---------- Rechnen mit den Solver-Daten ----------

const cardsOf = c => [Math.floor(c / 52), c % 52];
const boardCards = s => s.match(/../g).map(cardFromStr);
const ROOT = { flop: 'f_root', river: 'r_root' };
const SIZES = [['b33', 1 / 3], ['b75', .75], ['b150', 1.5]];

/** Mittel von f(i), gewichtet mit w; null, wenn nichts zählt. Einträge mit f(i) === null bleiben außen vor. */
function mean(w, f) {
  let t = 0, a = 0;
  for (let i = 0; i < w.length; i++) { if (!w[i]) continue; const v = f(i); if (v === null) continue; t += w[i]; a += w[i] * v; }
  return t ? a / t : null;
}
const sum = a => a.reduce((x, y) => x + y, 0);

const caches = new WeakMap();
/** Merkt sich Ergebnisse je Board, damit Text, Matrix und Übung nicht mehrfach rechnen. */
function cached(B, key, make) {
  if (!caches.has(B)) caches.set(B, new Map());
  const m = caches.get(B);
  if (!m.has(key)) m.set(key, make());
  return m.get(key);
}
const scores = (B, side) => cached(B, 'score:' + side, () => { const b = boardCards(B.board); return B[side].c.map(c => eval7([...cardsOf(c), ...b])); });

/** River: Gewinnanteil jeder Hand von `side` gegen die mit w gewichteten Hände des anderen; null ohne passende Hand. */
export function equities(B, side, w) {
  const opp = side === 'sb' ? 'bb' : 'sb', mine = scores(B, side), his = scores(B, opp);
  const list = []; B[opp].c.forEach((c, j) => { if (w[j] > 0) list.push([...cardsOf(c), his[j], w[j]]); });
  return B[side].c.map((c, i) => {
    const [a, b] = cardsOf(c), r = mine[i]; let t = 0, e = 0;
    for (const [x, y, s, g] of list) if (x !== a && x !== b && y !== a && y !== b) { t += g; e += r > s ? g : r === s ? g / 2 : 0; }
    return t ? e / t : null;
  });
}

/**
 * Entscheidungspunkt auf einem Board: wer dran ist, Reichweite je Hand (w: Startgewicht mal eigene Strategie auf dem
 * Weg; Hände, die den Knoten nie erreichen, haben 0 und zählen nirgends mit), Strategie, EV und Equity.
 * Am Flop steht die Equity gegen die ganze Start-Range in den Daten, am River wird sie gegen die Range des Gegners an diesem Punkt gerechnet.
 */
export function nodeAt(ctx, kind, board, node) {
  const B = (kind === 'flop' ? ctx.flop.boards : ctx.river.spots).find(b => b.board === board);
  if (!B) throw new Error('Board nicht geladen: ' + board);
  return cached(B, kind + ':' + node, () => {
    const tree = kind === 'flop' ? ctx.flop.tree : B.tree, n = tree[node], path = pathTo(tree, ROOT[kind], node);
    const side = n.p === 'SB' ? 'sb' : 'bb', opp = side === 'sb' ? 'bb' : 'sb', A = n.a.length;
    const w = reachWeights(B[side], B.n, tree, path, n.p), oppW = reachWeights(B[opp], B.n, tree, path, n.p === 'SB' ? 'BB' : 'SB');
    return {
      B, kind, node, side, pos: n.p, acts: n.a, c: B[side].c, w, oppW,
      s: (i, k) => B.n[node].s[i * A + k] / 100, ev: (i, k) => B.n[node].e[i * A + k] / 100,
      eq: kind === 'flop' ? B[side].eq.map(x => x / 1000) : equities(B, side, oppW),
    };
  });
}
/** Häufigkeit einer Aktion; only(i) schränkt auf einen Teil der Range ein. */
export const freq = (N, act, only = () => true) => mean(N.w.map((w, i) => only(i) ? w : 0), i => N.s(i, N.acts.indexOf(act)));
export const avgEv = (N, act, only) => mean(N.w.map((w, i) => only(i) ? w : 0), i => N.ev(i, N.acts.indexOf(act)));
/** Anteil der Range, für den ok(i) gilt. */
export const share = (N, ok) => mean(N.w, i => ok(i) ? 1 : 0);
const avgEq = N => mean(N.w, i => N.eq[i]);
const eqIn = (N, lo, hi) => i => N.eq[i] !== null && N.eq[i] >= lo && N.eq[i] < hi;
/** Anteil der Hände mit Equity in [lo, hi) unter denen, die act wählen. */
export const inAction = (N, act, lo, hi) => mean(N.w.map((w, i) => w * N.s(i, N.acts.indexOf(act))), i => eqIn(N, lo, hi)(i) ? 1 : 0);

/** River: Gewinnanteil der SB-Hände, nachdem der BB die Bet nicht gefoldet hat. */
function eqWhenCalled(ctx, board, size, only) {
  const N = nodeAt(ctx, 'river', board, 'r_ip'), V = nodeAt(ctx, 'river', board, 'r_vs' + size.slice(1));
  const eq = cached(N.B, 'called:' + size, () => equities(N.B, 'sb', V.w.map((w, i) => w * (1 - V.s(i, 0)))));
  return mean(N.w.map((w, i) => only(i) ? w : 0), i => eq[i]);
}

/** Die Farbe, von der am River mindestens drei Karten liegen, sonst -1. */
export function flushSuit(board) {
  const n = [0, 0, 0, 0];
  for (const c of boardCards(board)) n[c & 3]++;
  return n.findIndex(x => x >= 3);
}
/** Zahl der eigenen Karten in dieser Farbe. */
export const suitCount = (c, suit) => cardsOf(c).filter(x => (x & 3) === suit).length;
const isSuited = c => { const [a, b] = cardsOf(c); return (a & 3) === (b & 3); };
const catAt = (N, i) => category(scores(N.B, N.side)[i]);

/**
 * Vergleicht dieselbe Starthand mit genau einer und ohne Karte der Flush-Farbe (je Starthand-Klasse, damit nicht
 * verschieden starke Hände verglichen werden): { n Klassen, with, without } als Mittel von f(i).
 */
export function suitCompare(N, ok, f) {
  const suit = flushSuit(N.B.board), cls = new Map();
  N.c.forEach((c, i) => {
    const k = suitCount(c, suit); if (!N.w[i] || k > 1 || !ok(i)) return;
    const id = classOfInts(...cardsOf(c)); if (!cls.has(id)) cls.set(id, [[0, 0], [0, 0]]);
    const g = cls.get(id)[k]; g[0] += N.w[i]; g[1] += N.w[i] * f(i);
  });
  const both = [...cls.values()].filter(([a, b]) => a[0] && b[0]), t = sum(both.map(([a, b]) => Math.min(a[0], b[0])));
  const avg = k => sum(both.map(g => Math.min(g[0][0], g[1][0]) * g[k][1] / g[k][0])) / t;
  return both.length ? { n: both.length, with: avg(1), without: avg(0) } : null;
}

// ---------- Arithmetik ----------

/** Mindestverteidigung: So viel der Range muss weitermachen, damit ein reiner Bluff keinen Gewinn macht. bet in Teilen des Pots. */
export const mdf = bet => 1 - bet / (1 + bet);
/** Bluff-Anteil, bei dem eine Hand, die nur Bluffs schlägt, beim Callen weder gewinnt noch verliert; zugleich die nötige Equity. */
export const bluffShare = bet => requiredEquity(1, bet);
const pairs = n => n * (n - 1) / 2;

const pct = x => `${Math.round(x * 100)} %`;
const pct1 = x => `${(x * 100).toFixed(1).replace('.', ',')} %`;
const bb = x => (x < 0 ? '−' : '') + Math.abs(x).toFixed(2).replace('.', ',') + ' BB';

// ---------- Bausteine der Texte ----------

const TERMS = {
  range: ['Range', 'alle Hände, die ein Spieler in dieser Situation haben kann, jede mit ihrer Häufigkeit'],
  equity: ['Equity', 'der Anteil am Pot, den eine Hand im Schnitt gewinnt, wenn niemand mehr setzt'],
  sbbb: ['SB und BB', 'Small Blind und Big Blind. Zu zweit handelt der SB nach dem Flop zuletzt.'],
  bb: ['1 BB', 'als Betrag: ein Big Blind, die Maßeinheit für alle Einsätze'],
  solver: ['Solver', 'ein Programm, das eine Strategie berechnet, gegen die ein Gegner kaum noch Gewinn machen kann'],
  river: ['River', 'die fünfte und letzte Gemeinschaftskarte. Danach ändert sich keine Hand mehr.'],
  value: ['Value-Bet', 'Einsatz mit einer guten Hand, der von schlechteren Händen bezahlt werden soll'],
  bluff: ['Bluff', 'Einsatz mit einer schwachen Hand, der den Gegner zum Folden bringen soll'],
  overbet: ['Overbet', 'Einsatz, der größer ist als der Pot; hier immer das 1,5-Fache'],
  ev: ['EV', 'Erwartungswert: was eine Aktion im Schnitt einbringt, hier in BB und für die ganze Hand gerechnet'],
};
const terms = (...k) => k.map(x => TERMS[x]);
const riverLimit = (...exp) => [
  MODEL.river(Math.max(...exp)),
  'Vorgegeben sind die Größen (nach einem Check ⅓, ¾ oder 1,5× Pot; setzt der BB zuerst, dann immer ½ Pot; ein Raise geht immer auf das Dreifache) und die Linie davor: C-Bet und Call am Flop, zweimal Check am Turn. Mit anderen Größen oder Linien können die Zahlen anders aussehen.',
];
const FLOP_LIMIT = 'Das Flop-Modell spielt Turn und River nicht aus. Es bevorzugt deshalb große Bets. Verlass dich auf den Vergleich der Boards, nicht auf die genauen Prozente und nicht auf die Einsatzgröße.';
const weak = N => i => N.eq[i] !== null && N.eq[i] < .3;

/** Übungen zu Call oder Fold: Ein Raise darf höchstens so viele BB (Gleichstand in grade()) vor beidem liegen, sonst wäre nur er richtig. */
const RAISE_OK = .03;

const LESSONS = {
  // ------------------------------------------------------------------ 1
  'range-vorteil': {
    needs: { flop: ['As7d2c', '7h6h5c'], river: false },
    terms: terms('range', 'equity', 'sbbb', 'solver'),
    facts(ctx) {
      const at = board => {
        const S = nodeAt(ctx, 'flop', board, 'f_ip'), R = nodeAt(ctx, 'flop', board, 'f_root');
        const strong = N => share(N, i => N.eq[i] >= .75), straight = N => share(N, i => catAt(N, i) >= 4);
        const ace = N => share(N, i => cardsOf(N.c[i]).some(x => x >> 2 === 12));
        return {
          eq: avgEq(S), strong: strong(S), strongBB: strong(R), ace: ace(S), aceBB: ace(R), straight: straight(S), straightBB: straight(R),
          bet: 1 - freq(S, 'check'), big: freq(S, 'b75'), lead: freq(R, 'donk'), expl: S.B.expl,
          betMid: 1 - freq(S, 'check', eqIn(S, .3, .6)), betStrong: 1 - freq(S, 'check', eqIn(S, .75, 2)),
        };
      };
      return { a: at('As7d2c'), b: at('7h6h5c') };
    },
    text: ({ a, b }) => [
      { h: 'Wessen Board ist das?', p: [
        'Die Karten deines Gegners siehst du nie. Du kannst aber überlegen, welche Hände er haben kann, wenn er bis hierher so gespielt hat. Das ist seine Range. Deine eigene Range gibt es genauso: alle Hände, mit denen du genauso gespielt hättest.',
        'Ist deine Range auf einem Board im Schnitt stärker als seine, hast du einen Range-Vorteil. Messen lässt sich das mit der Equity, also dem Anteil am Pot, den eine Hand im Schnitt gewinnt. 50 % heißt ausgeglichen. Als stark zählt in dieser Lektion eine Hand mit mindestens 75 % Equity gegen die ganze Range des Gegners.',
      ] },
      { h: 'A♠ 7♦ 2♣: ein Board für den Erhöher', p: [
        `Vor dem Flop hat der SB erhöht und der BB gecallt. Auf A♠ 7♦ 2♣ hat der SB im Schnitt ${pct(a.eq)} Equity. Wichtiger ist, wo die starken Hände liegen: ${pct(a.strong)} der SB-Hände sind stark, beim BB nur ${pct(a.strongBB)}.`,
        `Ein wichtiger Grund ist das Ass: ${pct(a.ace)} der SB-Hände enthalten eines, aber nur ${pct(a.aceBB)} der BB-Hände. Mit den meisten Assen hätte der BB vor dem Flop noch einmal erhöht, statt nur zu callen.`,
      ] },
      { h: '7♥ 6♥ 5♣: der Vorteil schrumpft', p: [
        `Dieselben zwei Ranges, anderes Board: Jetzt hat der SB nur noch ${pct(b.eq)} Equity. Starke Hände halten beide etwa gleich oft (SB ${pct(b.strong)}, BB ${pct(b.strongBB)}). Eine fertige Straße hat der BB sogar etwas häufiger (${pct1(b.straightBB)} gegen ${pct1(b.straight)}).`,
      ] },
      { h: 'Was der Solver daraus macht', p: [
        `Setzt der Spieler, der vor dem Flop zuletzt erhöht hat, am Flop weiter, heißt das C-Bet (Fortsetzungs-Bet). Wenn der BB checkt, macht der SB das auf A♠ 7♦ 2♣ in ${pct(a.bet)} der Fälle, auf 7♥ 6♥ 5♣ in ${pct(b.bet)}. Umgekehrt setzt der BB auf 7♥ 6♥ 5♣ viel öfter selbst zuerst: ${pct(b.lead)} statt ${pct(a.lead)}.`,
        'Als Tendenz gilt das über alle 60 Flops der Pokerschule: Je mehr Equity der SB im Schnitt hat, desto öfter setzt er und desto seltener kommt ihm der BB zuvor.',
        `Achte auf die Grenzen dieser Regel. Auch auf 7♥ 6♥ 5♣ setzt der SB im Modell noch mehr als die Hälfte seiner Hände. Und auch auf A♠ 7♦ 2♣ checkt er ${pct(1 - a.bet)}. Das sind vor allem mittlere Hände: Mit 30 bis 60 % Equity setzt er nur ${pct(a.betMid)}, mit starken Händen fast immer. Der Vorteil gehört der Range, nicht jeder einzelnen Hand.`,
      ] },
    ],
    example: {
      text: 'Wechsle zwischen den Boards und den beiden Spielern und tippe Hände an. Vergleiche zum Beispiel T6o in allen vier Ansichten.',
      pick: 'T6o',
      views: [
        { label: 'A♠7♦2♣ · SB nach Check', kind: 'flop', board: 'As7d2c', node: 'f_ip' },
        { label: '7♥6♥5♣ · SB nach Check', kind: 'flop', board: '7h6h5c', node: 'f_ip' },
        { label: 'A♠7♦2♣ · BB zuerst', kind: 'flop', board: 'As7d2c', node: 'f_root' },
        { label: '7♥6♥5♣ · BB zuerst', kind: 'flop', board: '7h6h5c', node: 'f_root' },
      ],
    },
    questions: ({ a, b }) => [
      { q: 'Warum setzt der SB auf A♠ 7♦ 2♣ öfter als auf 7♥ 6♥ 5♣?', right: 1,
        options: ['Weil auf A♠ 7♦ 2♣ kein Flush möglich ist.', 'Weil er dort viel mehr starke Hände hat als der BB.', 'Weil der BB auf A♠ 7♦ 2♣ immer foldet.'],
        why: `Auf A♠ 7♦ 2♣ sind ${pct(a.strong)} der SB-Hände stark, aber nur ${pct(a.strongBB)} der BB-Hände. Auf 7♥ 6♥ 5♣ halten beide etwa gleich viele starke Hände.` },
      { q: 'Der Flop ist 7♥ 6♥ 5♣ und der BB checkt. Was macht der SB im Modell?', right: 2,
        options: ['Er checkt fast immer, weil er keinen Vorteil hat.', 'Er setzt genauso oft wie auf A♠ 7♦ 2♣.', 'Er setzt seltener als auf A♠ 7♦ 2♣, aber noch mehr als die Hälfte seiner Hände.'],
        why: `Er setzt ${pct(b.bet)}, auf A♠ 7♦ 2♣ sind es ${pct(a.bet)}. Ein kleinerer Vorteil heißt seltener setzen, nicht nie.` },
      { q: 'Du hast als SB auf A♠ 7♦ 2♣ einen Range-Vorteil. Was folgt daraus für deine konkrete Hand?', right: 0,
        options: ['Setzen ist oft gut, aber mittlere Hände checken häufig.', 'Jede Hand muss setzen.', 'Nur Hände mit einem Ass dürfen setzen.'],
        why: `Auch hier checkt der SB ${pct(1 - a.bet)} seiner Hände. Mit 30 bis 60 % Equity setzt er nur ${pct(a.betMid)}.` },
    ],
    takeaways: ({ a, b }) => [
      'Frag dich am Flop zuerst: Wer kann hier öfter eine starke Hand haben?',
      `Mehr Vorteil heißt öfter setzen: ${pct(a.bet)} auf A♠ 7♦ 2♣, ${pct(b.bet)} auf 7♥ 6♥ 5♣ (Flop-Modell).`,
      'Der Vorteil gilt für die Range. Mittlere Hände checken auch auf guten Boards oft.',
    ],
    limits: ({ a, b }) => [MODEL.flop(Math.max(a.expl, b.expl)), FLOP_LIMIT,
      'Equity und Anteil starker Hände gelten für die ganzen Ranges vor der ersten Aktion am Flop. Die C-Bet-Häufigkeit gilt, nachdem der BB gecheckt hat.'],
    practice: {
      text: 'Fünfmal A♠ 7♦ 2♣, fünfmal 7♥ 6♥ 5♣: Du bist der SB, der BB hat gecheckt. C-Bet oder Check? Nach der Größe fragen wir nicht, weil das Flop-Modell dafür zu grob ist. Für die C-Bet zählt der EV der besseren der beiden Größen ⅓ und ¾ Pot.',
      parts: [{ key: 'flop:f_ip', boards: ['As7d2c'], n: 5, oneBet: true }, { key: 'flop:f_ip', boards: ['7h6h5c'], n: 5, oneBet: true }],
    },
  },

  // ------------------------------------------------------------------ 2
  blocker: {
    needs: { flop: [], river: true },
    terms: terms('range', 'equity', 'river', 'bluff', 'overbet', 'sbbb'),
    facts(ctx) {
      const board = 'AhKdQs2h6h', V = nodeAt(ctx, 'river', board, 'r_vs150'), S = nodeAt(ctx, 'river', 'As7d2c9c5c', 'r_ip');
      const suit = flushSuit(board), k3 = labelId('K3o');
      const pick = n => i => classOfInts(...cardsOf(V.c[i])) === k3 && suitCount(V.c[i], suit) === n;
      const hand = n => ({ eq: mean(V.w.map((w, i) => pick(n)(i) ? w : 0), i => V.eq[i]), fold: freq(V, 'fold', pick(n)) });
      const sbScore = scores(V.B, 'sb');
      const flush = mean(V.oppW, j => category(sbScore[j]) >= 5 ? 1 : 0);
      const isPair = N => i => catAt(N, i) === 1;
      // alle River-Boards mit möglichem Flush, auf denen es genug Paare mit und ohne Karte dieser Farbe gibt
      const all = ctx.river.spots.filter(B => flushSuit(B.board) >= 0).map(B => {
        const N = nodeAt(ctx, 'river', B.board, 'r_vs75');
        return suitCompare(N, isPair(N), i => N.s(i, 0));
      }).filter(x => x && x.n >= 3);
      const bluff = act => suitCompare(S, weak(S), i => S.s(i, S.acts.indexOf(act)));
      return {
        k3: { with: hand(1), without: hand(0) }, flush, pairs: suitCompare(V, isPair(V), i => V.s(i, 0)),
        boards: all.length, holds: all.filter(x => x.with < x.without).length,
        bluff: { over: bluff('b150'), check: bluff('check'), suited: freq(S, 'b150', i => weak(S)(i) && isSuited(S.c[i]) && !suitCount(S.c[i], flushSuit(S.B.board))) }, flushFold: freq(nodeAt(ctx, 'river', 'As7d2c9c5c', 'r_vs150'), 'fold', i => catAt(nodeAt(ctx, 'river', 'As7d2c9c5c', 'r_vs150'), i) >= 5),
        expl: [V.B.expl, S.B.expl],
      };
    },
    text: f => [
      { h: 'Was du hältst, hat der Gegner nicht', p: [
        `Jede Karte gibt es nur einmal. Zählen kann man das in Kombos: Eine Kombo ist eine genaue Hand aus zwei Karten, etwa A♠ K♥. Zwei Asse gibt es in ${pairs(4)} Kombos. Hältst du selbst ein Ass, bleiben dem Gegner nur noch ${pairs(3)}. Ass-König sinkt von ${4 * 4} auf ${3 * 4} Kombos.`,
        `Bei Flushes ist es genauso. Liegen drei Herz auf dem Board, sind zehn Herz übrig und damit ${pairs(10)} mögliche Flush-Kombos. Hältst du eines davon, sind es noch ${pairs(9)}. Deine Karte blockt also einen Teil seiner Hände. Darum heißt sie Blocker.`,
      ] },
      { h: 'Callen oder folden?', p: [
        `Das Board ist A♥ K♦ Q♠ 2♥ 6♥. Der SB setzt ein Overbet von 1,5× Pot. Ein Call lohnt sich, wenn du mindestens ${pct1(bluffShare(1.5))} der Zeit gewinnst (warum, steht in der Lektion Mindestverteidigung). ${pct(f.flush)} der Hände, mit denen der SB so setzt, sind Flushes.`,
        `Nimm als BB die Hand K3o: König und Drei in verschiedenen Farben, also ein Paar Könige. Ist eine der beiden Karten ein Herz, gewinnt sie ${pct1(f.k3.with.eq)}. Ohne Herz sind es ${pct1(f.k3.without.eq)}. Das klingt nach wenig, aber die Grenze liegt genau dazwischen: Mit Herz foldet der Solver ${pct(f.k3.with.fold)}, ohne Herz ${pct(f.k3.without.fold)}.`,
        `Das gilt nicht nur für diese Hand. Vergleicht man alle Hände mit genau einem Paar, die es mit und ohne Herz gibt, foldet der BB hier ${pct(f.pairs.with)} mit Herz und ${pct(f.pairs.without)} ohne.`,
      ] },
      { h: 'Den richtigen Bluff aussuchen', p: [
        `Blocker helfen auch beim Setzen. Auf A♠ 7♦ 2♣ 9♣ 5♣ setzt der SB alle Hände mit weniger als 30 % Equity als Bluff. Welche Größe er nimmt, hängt aber am Kreuz: Mit genau einem Kreuz wählt er in ${pct(f.bluff.over.with)} der Fälle das Overbet, mit denselben Händen ohne Kreuz fast nie. Die bluffen dann kleiner. Der Vergleich geht nur mit Händen aus zwei verschiedenen Farben, denn gleichfarbige haben kein oder zwei Kreuz. Schwache gleichfarbige Hände ohne Kreuz wählen das Overbet in ${pct(f.bluff.suited)} der Fälle. Das Kreuz ist also nicht der einzige Grund für einen großen Bluff.`,
        'Passend dazu foldet der BB seine Flushes gegen das Overbet nie. Hält der SB selbst ein Kreuz, hat der BB seltener einen Flush.',
      ] },
      { h: 'Wie weit die Regel trägt', p: [
        `Ein Blocker verschiebt deine Chancen meist nur um wenige Prozentpunkte. Er entscheidet knappe Fälle, er macht aus einer schlechten Hand keine gute. Und die Flush-Farbe ist nicht immer das Wichtigste: Verglichen haben wir ${f.boards} River-Boards mit möglichem Flush. Auf ${f.holds} davon foldet der BB gegen eine ¾-Bet seine Paare mit einer Karte der Flush-Farbe seltener als ohne, auf ${f.boards - f.holds} nicht.`,
      ] },
    ],
    example: {
      text: '„Ein Herz“ zeigt nur Hände mit genau einer Karte der Flush-Farbe, „kein Herz“ nur Hände ganz ohne sie. Tippe K3o an und schalte um. Die beiden letzten Ansichten zeigen dasselbe für die Bluffs des SB auf A♠ 7♦ 2♣ 9♣ 5♣.',
      pick: 'K3o',
      views: [
        { label: 'BB gegen Overbet, ein Herz', kind: 'river', board: 'AhKdQs2h6h', node: 'r_vs150', suited: 1 },
        { label: 'BB gegen Overbet, kein Herz', kind: 'river', board: 'AhKdQs2h6h', node: 'r_vs150', suited: 0 },
        { label: 'SB nach Check, ein Kreuz', kind: 'river', board: 'As7d2c9c5c', node: 'r_ip', suited: 1 },
        { label: 'SB nach Check, kein Kreuz', kind: 'river', board: 'As7d2c9c5c', node: 'r_ip', suited: 0 },
      ],
    },
    questions: f => [
      { q: 'Du hältst ein Ass, auf dem Board liegt keines. Wie viele der sechs Kombos Ass-Ass kann dein Gegner noch haben?', right: 1,
        options: ['Fünf', 'Drei', 'Keine'],
        why: `Aus den drei übrigen Assen lassen sich ${pairs(3)} Paare bilden. Ein einziges Ass in deiner Hand halbiert seine Asse.` },
      { q: 'Board A♥ K♦ Q♠ 2♥ 6♥, der Gegner setzt 1,5× Pot. Mit welcher Hand callst du eher?', right: 0,
        options: ['K♣ 3♥', 'K♣ 3♠', 'Beide sind gleich gut, das Paar ist ja dasselbe.'],
        why: `Mit einem Herz gewinnt K3o ${pct1(f.k3.with.eq)}, ohne ${pct1(f.k3.without.eq)}. Nötig sind ${pct1(bluffShare(1.5))}. Das Herz nimmt dem Gegner Flush-Kombos weg.` },
      { q: 'Der Gegner setzt am River groß. Deine Hand liegt weit unter der nötigen Equity, enthält aber einen Blocker. Lohnt sich der Call?', right: 2,
        options: ['Ja, ein Blocker reicht als Grund.', 'Ja, denn mit Blocker foldet der Solver nie.', 'Nein, der Blocker verschiebt die Chancen meist nur um wenige Prozentpunkte.'],
        why: `Bei K3o macht das Herz ${((f.k3.with.eq - f.k3.without.eq) * 100).toFixed(1).replace('.', ',')} Prozentpunkte aus. Das entscheidet nur, wenn es ohnehin knapp ist.` },
    ],
    takeaways: () => [
      'Vor einem knappen Call: Nimmt deine Hand dem Gegner starke Hände weg?',
      'Vor einem großen Bluff: Hältst du eine Karte, die er zum Callen bräuchte?',
      'Ein Blocker entscheidet knappe Fälle, mehr nicht.',
    ],
    limits: f => riverLimit(...f.expl),
    practice: {
      text: 'River-Boards, auf denen ein Flush möglich ist. Erst Calls gegen ein Overbet mit und ohne Karte der Flush-Farbe, dazu Bluffs mit einer solchen Karte, bunt gemischt.',
      parts: [
        { key: 'river:r_vs150', boards: ['As7d2c9c5c', 'Kc8h3s2cAc', 'Qh9h4cAc2c', 'Qh9h4c6c2h', 'AhKdQs2h6h', 'Ad5s4h9h7h'], n: 4, when: h => h.cat === 1 && h.suited === 1 && h.raise < RAISE_OK },
        { key: 'river:r_vs150', boards: ['As7d2c9c5c', 'Kc8h3s2cAc', 'Qh9h4cAc2c', 'Qh9h4c6c2h', 'AhKdQs2h6h', 'Ad5s4h9h7h'], n: 3, when: h => h.cat === 1 && h.suited === 0 && h.raise < RAISE_OK },
        { key: 'river:r_ip', boards: ['As7d2c9c5c', 'Kc8h3s2cAc', 'Qh9h4c6c2h', 'AhKdQs2h6h', 'Ad5s4h9h7h'], n: 3, when: h => h.eq < .3 && h.suited === 1 },
      ],
    },
  },

  // ------------------------------------------------------------------ 3
  polarisierung: {
    needs: { flop: [], river: true },
    terms: terms('range', 'equity', 'river', 'value', 'bluff', 'overbet', 'ev'),
    facts(ctx) {
      const board = 'KhKs5dQh6s', N = nodeAt(ctx, 'river', board, 'r_ip'), V = nodeAt(ctx, 'river', board, 'r_vs150');
      const strong = eqIn(N, .9, 2), mid = eqIn(N, .3, .8), low = eqIn(N, 0, .1);
      const group = ok => ({ share: share(N, ok), over: freq(N, 'b150', ok), check: freq(N, 'check', ok), evCheck: avgEv(N, 'check', ok), evOver: avgEv(N, 'b150', ok) });
      // Anteil schwacher und mittlerer Hände unter allen Overbets, jedes der 24 Boards zählt gleich viel
      const pool = (lo, hi) => {
        let t = 0, a = 0;
        for (const B of ctx.river.spots) { const M = nodeAt(ctx, 'river', B.board, 'r_ip'), f = freq(M, 'b150'); if (f > 0) { t += f; a += f * inAction(M, 'b150', lo, hi); } }
        return a / t;
      };
      return {
        over: freq(N, 'b150'), other: freq(N, 'b33') + freq(N, 'b75'), strong: group(strong), mid: group(mid), low: group(low),
        fold: freq(V, 'fold'), midCalled: eqWhenCalled(ctx, board, 'b150', mid), bluffs: inAction(N, 'b150', 0, .3), pot: N.B.P,
        poolLow: pool(0, .3), poolMid: pool(.3, .7), expl: N.B.expl,
      };
    },
    text: f => [
      { h: 'Drei Arten von Händen', p: [
        'Am River kommt keine Karte mehr. Deine Hand ist jetzt stark, mittel oder schwach, und das bleibt so. Diese drei Gruppen wollen Verschiedenes: Starke Hände wollen bezahlt werden. Schwache gewinnen nur, wenn der Gegner foldet. Mittlere gewinnen oft, wenn niemand mehr setzt.',
      ] },
      { h: 'Was der Solver auf K♥ K♠ 5♦ Q♥ 6♠ macht', p: [
        `Der BB hat gecheckt, der SB ist dran. Zur Wahl stehen Check, ⅓ Pot, ¾ Pot und ein Overbet von 1,5× Pot. Der Solver nutzt nur zwei davon: Overbet in ${pct(f.over)} der Fälle, sonst Check. So teilt er seine Hände auf:`,
      ], table: { head: ['Gruppe', 'Anteil', 'Overbet', 'Check'], rows: [
        ['stark (ab 90 % Equity)', pct(f.strong.share), pct(f.strong.over), pct(f.strong.check)],
        ['mittel (30 bis 80 %)', pct(f.mid.share), pct(f.mid.over), pct(f.mid.check)],
        ['schwach (unter 10 %)', pct(f.low.share), pct(f.low.over), pct(f.low.check)],
      ] } },
      { p: ['Oben und unten setzen, in der Mitte checken: Eine solche Setz-Range heißt polarisiert, weil sie nur aus den beiden Polen besteht.'] },
      { h: 'Warum gerade so?', p: [
        `Starke Hände verdienen mit dem Overbet am meisten: im Schnitt ${bb(f.strong.evOver)} gegenüber ${bb(f.strong.evCheck)} beim Check. Auch die beiden kleineren Bets bringen weniger.`,
        `Schwache Hände verlieren beim Check alles, was sie schon eingezahlt haben (${bb(f.low.evCheck)}, das ist die Hälfte des Pots von ${f.pot.toFixed(1).replace('.', ',')} BB). Auf das Overbet foldet der BB aber ${pct(f.fold)}. Das hebt den Bluff auf ${bb(f.low.evOver)}. Auch das ist noch ein Minus, aber ein viel kleineres.`,
        `Mittlere Hände hätten vom Setzen nichts. Gegen die Hände, die das Overbet nicht folden, gewinnen sie nur noch ${pct(f.midCalled)}. Schlechtere Hände gehen, bessere bleiben. Der Check ist im Schnitt klar besser: ${bb(f.mid.evCheck)} gegenüber ${bb(f.mid.evOver)}.`,
      ] },
      { h: 'Wie viele Bluffs?', p: [
        `Wer ein Overbet von 1,5× Pot callt, zahlt 1,5 für einen Pot, der danach 1 + 1,5 + 1,5 = 4 groß ist. Er muss also in 1,5 ÷ 4 = ${pct1(bluffShare(1.5))} der Fälle gewinnen. Besteht die Setz-Range genau zu diesem Anteil aus Bluffs, ist es für eine Hand, die nur Bluffs schlägt, egal, ob sie callt oder foldet.`,
        `Der Solver bleibt in der Nähe: Auf diesem Board sind ${pct(f.bluffs)} seiner Overbets schwache Hände, über alle 24 River-Boards ${pct(f.poolLow)}. Mittlere Hände machen insgesamt nur ${pct(f.poolMid)} aller Overbets aus.`,
      ] },
    ],
    example: {
      text: 'Suche die beiden Pole: Tippe zuerst eine starke Hand wie AKo an, dann eine mittlere wie A5o und eine schwache wie 87o. Die zweite Ansicht zeigt, wie der BB auf das Overbet antwortet, die dritte ein anderes Board.',
      pick: 'AKo',
      views: [
        { label: 'K♥K♠5♦Q♥6♠ · SB nach Check', kind: 'river', board: 'KhKs5dQh6s', node: 'r_ip' },
        { label: 'K♥K♠5♦Q♥6♠ · BB gegen Overbet', kind: 'river', board: 'KhKs5dQh6s', node: 'r_vs150', pick: 'QTo' },
        { label: '7♥6♥5♣J♦2♣ · SB nach Check', kind: 'river', board: '7h6h5cJd2c', node: 'r_ip', pick: 'JTo' },
      ],
    },
    questions: f => [
      { q: 'Was bedeutet „polarisiert“?', right: 2,
        options: ['Man setzt nur mit den besten Händen.', 'Man setzt mit allen Händen gleich oft.', 'Man setzt mit sehr starken und mit schwachen Händen und checkt die mittleren.'],
        why: `Auf dem Beispiel-Board checkt der Solver ${pct(f.mid.check)} der mittleren Hände und setzt fast alle starken und schwachen.` },
      { q: 'Du bist SB auf K♥ K♠ 5♦ Q♥ 6♠, der BB checkt. Deine Hand hat etwa 55 % Equity. Was ist am besten?', right: 0,
        options: ['Check', 'Overbet, denn du liegst meist vorn', 'Overbet, aber nur als Bluff'],
        why: `Gegen Hände, die das Overbet nicht folden, gewinnen mittlere Hände nur ${pct(f.midCalled)}. Beim Check behältst du deine Chancen gegen die ganze Range.` },
      { q: 'Bei welchem Bluff-Anteil ist es für eine Hand, die nur Bluffs schlägt, egal, ob sie ein Overbet von 1,5× Pot callt?', right: 1,
        options: ['bei etwa 10 %', 'bei etwa 38 %', 'bei etwa 60 %'],
        why: `1,5 geteilt durch 4 ergibt ${pct1(bluffShare(1.5))}. Die übrigen Overbets brauchen starke Hände dahinter.` },
    ],
    takeaways: () => [
      'Frag dich am River: Will meine Hand bezahlt werden, einen Fold oder einfach den Showdown?',
      'Große Bets gehören zu sehr starken und zu schwachen Händen.',
      'Mittlere Hände checken: Auf eine große Bet bleiben vor allem bessere Hände übrig.',
    ],
    limits: f => riverLimit(f.expl),
    practice: {
      text: 'Du bist der SB am River, der BB hat gecheckt. Vier starke, vier mittlere und zwei schwache Hände auf Boards, auf denen der Solver oft das Overbet wählt.',
      parts: [
        { key: 'river:r_ip', boards: ['KhKs5dQh6s', '7h6h5cJd2c', '9s4d2h3cTd', '8d8s3cKsQd', 'Ad5s4h5cQc'], n: 4, when: h => h.eq >= .9 },
        { key: 'river:r_ip', boards: ['KhKs5dQh6s', '7h6h5cJd2c', '9s4d2h3cTd', '8d8s3cKsQd', 'Ad5s4h5cQc'], n: 4, when: h => h.eq >= .35 && h.eq < .75 },
        { key: 'river:r_ip', boards: ['KhKs5dQh6s', '7h6h5cJd2c', '9s4d2h3cTd'], n: 2, when: h => h.eq < .1 },
      ],
    },
  },

  // ------------------------------------------------------------------ 4
  mindestverteidigung: {
    needs: { flop: [], river: true },
    terms: terms('range', 'equity', 'river', 'bluff', 'sbbb', 'solver'),
    facts(ctx) {
      const at = board => {
        const S = nodeAt(ctx, 'river', board, 'r_ip'), out = { eq: avgEq(S), expl: S.B.expl };
        for (const [size, bet] of SIZES) {
          const V = nodeAt(ctx, 'river', board, 'r_vs' + size.slice(1));
          out[size] = { used: freq(S, size), fold: freq(V, 'fold'), able: share(V, i => V.eq[i] !== null && V.eq[i] >= bluffShare(bet)) };
        }
        return out;
      };
      return { near: at('Kc8h3sTd8c'), far: at('Ad5s4h9h7h') };
    },
    text: ({ near, far }) => [
      { h: 'Wenn du zu oft foldest', p: [
        `Stell dir vor, der Gegner setzt mit einer völlig wertlosen Hand ¾ des Pots. Er riskiert 0,75, um 1 zu gewinnen. Geht das in mehr als 0,75 ÷ 1,75 = ${pct(1 - mdf(.75))} der Fälle gut, macht er mit jeder beliebigen Hand Gewinn.`,
        `Du darfst also höchstens ${pct(1 - mdf(.75))} deiner Range folden und musst mit mindestens ${pct(mdf(.75))} weitermachen, durch Call oder Raise. Das ist die Mindestverteidigung (englisch: minimum defense frequency, MDF). Die Formel: 1 − Einsatz ÷ (Pot + Einsatz).`,
      ] },
      { h: 'Je größer der Einsatz, desto mehr darfst du folden', p: [
        'Die zweite Zahl in der Tabelle beantwortet eine andere Frage. Die Mindestverteidigung gilt für deine ganze Range. Die nötige Equity (Pot Odds) gilt für eine einzelne Hand: So oft muss sie gewinnen, damit sich ihr Call lohnt. Die Formel dafür: Einsatz ÷ (Pot + 2 × Einsatz).',
      ], table: { head: ['Einsatz', 'mindestens weitermachen', 'nötige Equity'], rows: [['⅓ Pot', 1 / 3], ['½ Pot', .5], ['¾ Pot', .75], ['1× Pot', 1], ['1,5× Pot', 1.5]].map(([l, b]) => [l, pct(mdf(b)), pct(bluffShare(b))]) } },
      { h: 'Hält sich der Solver daran?', p: [
        `Manchmal fast genau. Auf K♣ 8♥ 3♠ T♦ 8♣ foldet der BB gegen ⅓ Pot ${pct(near.b33.fold)} (Faustzahl: höchstens ${pct(1 - mdf(1 / 3))}) und gegen ¾ Pot ${pct(near.b75.fold)} (Faustzahl: ${pct(1 - mdf(.75))}).`,
        `Auf A♦ 5♠ 4♥ 9♥ 7♥ sieht es ganz anders aus: Dort foldet er ${pct(far.b33.fold)} gegen ⅓ Pot und ${pct(far.b75.fold)} gegen ¾ Pot, weit mehr als die Faustzahl erlaubt.`,
      ] },
      { h: 'Warum weniger Verteidigung richtig sein kann', p: [
        `Die Range des SB ist auf dem zweiten Board viel stärker: im Schnitt ${pct(far.eq)} Equity statt ${pct(near.eq)}. Gegen seine ⅓-Bet haben dort nur ${pct(far.b33.able)} der BB-Hände die nötigen ${pct(bluffShare(1 / 3))} Equity, auf dem ersten Board ${pct(near.b33.able)}. Mit den übrigen Händen verliert ein Call im Schnitt mehr als ein Fold, auch wenn die Faustzahl ihn verlangt.`,
        'Das ist kein Einzelfall. Auf den 24 River-Boards der Pokerschule foldet der BB kaum irgendwo weniger, als die Faustzahl erlaubt, und tendenziell umso mehr, je stärker die Range des SB ist. Nimm die Mindestverteidigung als Startpunkt und frag dann, wie viele deiner Hände überhaupt noch gewinnen können.',
      ] },
    ],
    example: {
      text: 'Du siehst, welche Hände der BB gegen eine Bet foldet, callt oder erhöht. Vergleiche die beiden Größen und die beiden Boards. Q4s liegt in allen vier Ansichten nahe an der nötigen Equity.',
      pick: 'Q4s',
      views: [
        { label: 'K♣8♥3♠T♦8♣ · gegen ⅓ Pot', kind: 'river', board: 'Kc8h3sTd8c', node: 'r_vs33' },
        { label: 'K♣8♥3♠T♦8♣ · gegen ¾ Pot', kind: 'river', board: 'Kc8h3sTd8c', node: 'r_vs75' },
        { label: 'A♦5♠4♥9♥7♥ · gegen ⅓ Pot', kind: 'river', board: 'Ad5s4h9h7h', node: 'r_vs33' },
        { label: 'A♦5♠4♥9♥7♥ · gegen ¾ Pot', kind: 'river', board: 'Ad5s4h9h7h', node: 'r_vs75' },
      ],
    },
    questions: ({ far }) => [
      { q: 'Der Gegner setzt genau den Pot. Wie viel deiner Range muss nach der Faustzahl mindestens weitermachen?', right: 1,
        options: ['33 %', '50 %', '75 %'],
        why: `1 − 1 ÷ (1 + 1) = ${pct(mdf(1))}. Die 33 % sind die nötige Equity einer einzelnen Hand, nicht die Mindestverteidigung.` },
      { q: 'Der Gegner setzt ⅓ Pot statt ¾ Pot. Was ändert sich?', right: 0,
        options: ['Du musst mit mehr Händen weitermachen.', 'Du darfst mehr Hände folden.', 'Nichts, es zählt nur deine Hand.'],
        why: `Gegen ⅓ Pot sind es mindestens ${pct(mdf(1 / 3))}, gegen ¾ Pot ${pct(mdf(.75))}. Kleine Bets riskieren wenig, darum lohnt sich der Bluff schon bei wenigen Folds.` },
      { q: 'Auf A♦ 5♠ 4♥ 9♥ 7♥ foldet der BB gegen ⅓ Pot viel mehr, als die Faustzahl erlaubt. Warum ist das kein Fehler?', right: 2,
        options: ['Weil kleine Bets nie Bluffs sind.', 'Weil die Mindestverteidigung nur am Flop gilt.', 'Weil zu wenige seiner Hände die nötige Equity haben.'],
        why: `Nur ${pct(far.b33.able)} seiner Hände gewinnen oft genug gegen die Hände, mit denen der SB hier setzt. Mit den übrigen verliert ein Call im Schnitt mehr als ein Fold.` },
    ],
    takeaways: () => [
      `Faustzahlen: gegen ⅓ Pot ${pct(mdf(1 / 3))} verteidigen, gegen ¾ Pot ${pct(mdf(.75))}, gegen 1,5× Pot ${pct(mdf(1.5))}.`,
      'Für die einzelne Hand zählt die nötige Equity, nicht die Faustzahl.',
      'Ist die Range des Gegners viel stärker, ist mehr folden richtig.',
    ],
    limits: ({ near, far }) => riverLimit(near.expl, far.expl),
    practice: {
      text: 'Du bist der BB am River. Fünfmal setzt der Gegner ⅓ Pot, fünfmal ¾ Pot. Deine Hände sind weder ganz stark noch ganz hoffnungslos: Callst du?',
      parts: [
        { key: 'river:r_vs33', boards: ['Kc8h3sTd8c', 'Ad5s4h9h7h', 'As7d2c9c5c', 'Js7s3d9c6d', 'AhKdQs2h6h', 'Qh9h4c6c2h', '8d8s3cJhJd'], n: 5, when: h => h.eq >= .05 && h.eq < .7 && h.raise < RAISE_OK },
        { key: 'river:r_vs75', boards: ['Kc8h3sTd8c', 'Ad5s4h9h7h', 'As7d2c9sAc', 'Qh9h4cAc2c', 'Kc8h3s2cAc', 'Jd9c8dAsQd', '7h6h5cTs8h'], n: 5, when: h => h.eq >= .05 && h.eq < .7 && h.raise < RAISE_OK },
      ],
    },
  },

  // ------------------------------------------------------------------ 5
  einsatzgroessen: {
    needs: { flop: ['As7d2c'], river: true },
    terms: terms('range', 'equity', 'river', 'value', 'bluff', 'overbet', 'ev'),
    facts(ctx) {
      const at = board => {
        const N = nodeAt(ctx, 'river', board, 'r_ip');
        const o = { eq: avgEq(N), expl: N.B.expl, check: freq(N, 'check'), nuts: share(N, eqIn(N, .97, 2)) };
        for (const [size] of SIZES) { o[size] = freq(N, size); o['fold' + size.slice(1)] = freq(nodeAt(ctx, 'river', board, 'r_vs' + size.slice(1)), 'fold'); }
        // BB-Hände, die fast nie verlieren, unter denen, mit denen er checkt
        const eqB = cached(N.B, 'bbCheck', () => equities(N.B, 'bb', N.w));
        o.nutsBB = mean(N.oppW, i => eqB[i] !== null && eqB[i] >= .9 ? 1 : 0);
        const groups = { good: eqIn(N, .8, .9), top: eqIn(N, .97, 2), mid: eqIn(N, .5, .8) };
        for (const [k, ok] of Object.entries(groups)) o[k] = { check: freq(N, 'check', ok), ...Object.fromEntries(SIZES.map(([s]) => [s, { freq: freq(N, s, ok), called: eqWhenCalled(ctx, board, s, ok) }])) };
        return o;
      };
      // über alle 24 Boards: Strategie nach Equity, jedes Board zählt gleich viel
      const rows = [[0, .3], [.3, .7], [.7, .8], [.8, .9], [.9, 2]].map(([lo, hi]) => {
        const t = [0, 0, 0, 0]; let w = 0;
        for (const B of ctx.river.spots) {
          const N = nodeAt(ctx, 'river', B.board, 'r_ip'), ok = eqIn(N, lo, hi), p = share(N, ok);
          if (!p) continue;
          w += p; N.acts.forEach((a, k) => { t[k] += p * freq(N, a, ok); });
        }
        return t.map(x => x / w);
      });
      const F = nodeAt(ctx, 'flop', 'As7d2c', 'f_ip');
      return { a: at('As7d2c9c5c'), b: at('7h6h5cJd2c'), rows, flop: { big: freq(F, 'b75'), small: freq(F, 'b33'), expl: F.B.expl } };
    },
    text: f => [
      { h: 'Zwei Fragen vor jeder Bet', p: [
        'Eine Value-Bet soll von schlechteren Händen bezahlt werden. Darum lautet die erste Frage: Gewinne ich noch, wenn der Gegner nicht foldet? Die Faustregel am River: Du solltest gegen die Hände, die weitermachen, mehr als die Hälfte der Zeit vorn liegen.',
        `Die zweite Frage: Wie viele Bluffs passen dazu? Je größer der Einsatz, desto mehr. Bei ⅓ Pot sind es rechnerisch höchstens ${pct(bluffShare(1 / 3))} Bluffs, bei ¾ Pot ${pct(bluffShare(.75))}, bei 1,5× Pot ${pct1(bluffShare(1.5))}. Woher diese Zahlen kommen, zeigt die Lektion Polarisierung.`,
      ] },
      { h: 'Eine gute, aber nicht perfekte Hand', p: [
        `Board A♠ 7♦ 2♣ 9♣ 5♣, der BB hat gecheckt. Der BB foldet umso mehr, je größer du setzt: ${pct(f.a.fold33)} gegen ⅓ Pot, ${pct(f.a.fold75)} gegen ¾ Pot, ${pct(f.a.fold150)} gegen 1,5× Pot. Übrig bleiben immer stärkere Hände.`,
        `Hände mit 80 bis 90 % Equity gewinnen nach einem ⅓-Einsatz noch ${pct(f.a.good.b33.called)}, nach einem Overbet nur noch ${pct(f.a.good.b150.called)}. Der Solver setzt mit ihnen meist klein (${pct(f.a.good.b33.freq)}) und praktisch nie groß.`,
        `Hände ab 97 % Equity gewinnen gegen jede Größe fast immer. Sie wählen zu ${pct(f.a.top.b150.freq)} das Overbet. Und mittlere Hände mit 50 bis 80 % gewinnen schon nach der kleinen Bet nur noch ${pct(f.a.mid.b33.called)}. Sie checken fast immer.`,
      ] },
      { h: 'Das Muster über alle 24 River-Boards', p: ['So oft wählt der SB nach einem Check des BB jede Größe, geordnet nach der Equity seiner Hand:'],
        table: { head: ['Equity', 'Check', '⅓', '¾', '1,5×'], rows: f.rows.map((r, i) => [['unter 30 %', '30 bis 70 %', '70 bis 80 %', '80 bis 90 %', 'ab 90 %'][i], ...r.map(pct)]) } },
      { p: ['Von oben nach unten gelesen: Mittlere Hände checken, gute setzen eher klein bis mittel, sehr starke meist groß. Die Bluffs aus der ersten Zeile verteilen sich auf alle Größen. So stehen hinter keiner nur starke Hände.'] },
      { h: 'Das Board entscheidet mit', p: [
        `Auf 7♥ 6♥ 5♣ J♦ 2♣ hat der SB im Schnitt genauso viel Equity wie auf A♠ 7♦ 2♣ 9♣ 5♣ (beide Male rund ${pct(f.b.eq)}). Wenn er dort setzt, dann aber fast immer als Overbet (${pct(f.b.b150)} aller Hände). Auf dem anderen Board ist ⅓ Pot die häufigste Größe.`,
        `Der Unterschied liegt an der Spitze: Auf 7♥ 6♥ 5♣ J♦ 2♣ hält der BB nach seinem Check praktisch keine Hand, die mindestens 90 % gewinnt. Auf A♠ 7♦ 2♣ 9♣ 5♣ sind es ${pct1(f.a.nutsBB)}. Groß setzt der Solver vor allem dort, wo der Gegner kaum eine Spitzenhand haben kann.`,
      ] },
      { h: 'Und am Flop?', p: [
        `Oft hört man die Regel „klein setzen bei Range-Vorteil“. Mit unserem Flop-Modell lässt sie sich nicht belegen: Auf A♠ 7♦ 2♣ setzt es trotz Vorteil meist ¾ Pot (${pct(f.flop.big)}) statt ⅓ (${pct(f.flop.small)}). Das Modell spielt aber Turn und River nicht aus und bevorzugt deshalb große Bets. Nimm die Aussagen zur Größe darum aus dem River, nicht aus dem Flop-Training.`,
      ] },
    ],
    example: {
      text: 'Gleiche durchschnittliche Equity, ganz andere Größen: Vergleiche die ersten beiden Boards. Die dritte Ansicht zeigt den Flop aus dem gröberen Modell.',
      pick: 'QQ',
      views: [
        { label: 'River A♠7♦2♣9♣5♣ · SB nach Check', kind: 'river', board: 'As7d2c9c5c', node: 'r_ip' },
        { label: 'River 7♥6♥5♣J♦2♣ · SB nach Check', kind: 'river', board: '7h6h5cJd2c', node: 'r_ip' },
        { label: 'Flop A♠7♦2♣ · SB nach Check', kind: 'flop', board: 'As7d2c', node: 'f_ip', note: FLOP_LIMIT },
      ],
    },
    questions: f => [
      { q: 'Du hast am River eine gute, aber nicht perfekte Hand mit rund 85 % Equity. Welche Größe wählt der Solver damit am seltensten?', right: 2,
        options: ['⅓ Pot', '¾ Pot', '1,5× Pot'],
        why: `Über alle 24 Boards setzt er mit 80 bis 90 % Equity nur ${pct(f.rows[3][3])} das Overbet, aber ${pct(f.rows[3][1])} ein Drittel und ${pct(f.rows[3][2])} drei Viertel. Auf große Bets folden zu viele schlechtere Hände.` },
      { q: 'Wie ändert sich der Anteil an Bluffs, der zu einer Bet passt, wenn du größer setzt?', right: 0,
        options: ['Er steigt.', 'Er sinkt.', 'Er bleibt gleich.'],
        why: `Von ${pct(bluffShare(1 / 3))} bei ⅓ Pot auf ${pct1(bluffShare(1.5))} bei 1,5× Pot. Der Gegner bekommt bei großen Bets schlechtere Pot Odds und foldet mehr.` },
      { q: 'Im Flop-Training setzt der Solver auf A♠ 7♦ 2♣ meistens ¾ Pot. Was lernst du daraus über Einsatzgrößen?', right: 1,
        options: ['Am Flop ist groß immer besser.', 'Wenig, denn das Modell spielt Turn und River nicht aus und bevorzugt große Bets.', 'Dass Range-Vorteil nichts bringt.'],
        why: 'Das Flop-Modell ist bei der Einsatzgröße weniger verlässlich als bei Fold oder Call. Am River ist der Spielbaum exakt gelöst.' },
    ],
    takeaways: () => [
      'Wähle die Größe danach, welche schlechteren Hände noch callen.',
      'Gute Hände setzen eher klein bis mittel, sehr starke und ein Teil der Bluffs groß.',
      'Groß setzt es sich am besten, wenn der Gegner kaum Spitzenhände haben kann.',
    ],
    limits: f => [...riverLimit(f.a.expl, f.b.expl), 'Flop (nur zum Vergleich): ' + MODEL.flop(f.flop.expl) + ' ' + FLOP_LIMIT],
    practice: {
      text: 'Du bist der SB am River, der BB hat gecheckt. Welche Größe passt zu deiner Hand? Alle Spots stammen vom exakt gelösten River, weil das Flop-Modell bei Größen wenig verlässlich ist.',
      parts: [
        { key: 'river:r_ip', boards: ['As7d2c9c5c', 'Qh9h4c6c2h', 'Ad5s4h9h7h', '9s4d2h6c5c', 'Js7s3dJh9d'], n: 4, when: h => h.eq >= .75 && h.eq < .95 },
        { key: 'river:r_ip', boards: ['As7d2c9c5c', 'Qh9h4c6c2h', 'Ad5s4h9h7h', 'AhKdQs2h6h', '7h6h5cJd2c'], n: 4, when: h => h.eq >= .95 },
        { key: 'river:r_ip', boards: ['As7d2c9c5c', 'Qh9h4c6c2h', 'AhKdQs2h6h', '7h6h5cJd2c'], n: 2, when: h => h.eq < .3 },
      ],
    },
  },
};

export const lessonNeeds = id => LESSONS[id].needs;

/** Fertige Lektion mit eingesetzten Zahlen. */
export function buildLesson(ctx, id) {
  const L = LESSONS[id], f = L.facts(ctx);
  return {
    ...LESSON_LIST.find(l => l.id === id), facts: f, terms: L.terms, sections: L.text(f), example: L.example,
    questions: L.questions(f), takeaways: L.takeaways(f), limits: L.limits(f), practiceText: L.practice.text,
  };
}

// ---------- Range-Matrix ----------

const EQ_VS = { f_root: 'gegen die ganze Range des SB', f_ip: 'gegen die ganze Range des BB', r_ip: 'gegen die Hände, mit denen der BB checkt' };
/** Einsatz in Pot, dem man an diesem Knoten gegenübersteht (für die nötige Equity eines Calls). */
const FACING = { r_vs33: 1 / 3, r_vs75: .75, r_vs150: 1.5 };
/**
 * Daten für die Matrix 13×13 einer Ansicht: je Starthand-Klasse Strategie, Equity und EV, gemittelt über ihre Kombos und
 * gewichtet mit der Reichweite; null, wenn die Hand hier (fast) nie vorkommt. suited: 0 oder 1 = nur Kombos
 * mit so vielen Karten der Flush-Farbe.
 */
export function matrixView(ctx, v) {
  const N = nodeAt(ctx, v.kind, v.board, v.node), A = N.acts.length, suit = v.suited === undefined ? -1 : flushSuit(v.board);
  const acc = Array.from({ length: 169 }, () => ({ w: 0, n: 0, e: 0, mix: new Array(A).fill(0), ev: new Array(A).fill(0) }));
  const total = new Array(A).fill(0); let tw = 0;
  N.c.forEach((c, i) => {
    const w = N.w[i];
    if (w < 10 || N.eq[i] === null || (suit >= 0 && suitCount(c, suit) !== v.suited)) return; // Gewichte sind Promille: unter 1 % zählt als „kommt nicht vor“
    const g = acc[classOfInts(...cardsOf(c))]; g.w += w; g.n++; g.e += w * N.eq[i]; tw += w;
    for (let k = 0; k < A; k++) { g.mix[k] += w * N.s(i, k); g.ev[k] += w * N.ev(i, k); total[k] += w * N.s(i, k); }
  });
  const norm = m => { const t = sum(m) || 1; return m.map(x => x / t); };
  return {
    pos: N.pos, acts: N.acts, total: tw ? norm(total) : total, need: v.node in FACING ? bluffShare(FACING[v.node]) : null,
    eqVs: EQ_VS[v.node] || 'gegen die Hände, mit denen der SB so setzt',
    cells: acc.map((g, id) => g.w ? { id, label: idLabel(id), n: g.n, eq: g.e / g.w, mix: norm(g.mix), ev: g.ev.map(x => x / g.w) } : null),
  };
}

// ---------- Übung ----------

/** So viele BB liegen mindestens zwischen der passiven Option (Check, Fold) und der besten anderen, sonst lehrt der Spot wenig. */
const MIN_GAP = .15;
const gapOf = s => Math.abs(Math.max(...s.ev.slice(1)) - s.ev[0]);
/** Was die Bedingung eines Übungsteils über die Hand des Spielers wissen darf. */
function handFacts(ctx, spot) {
  const [board, i] = spot.ref, N = nodeAt(ctx, spot.kind, board, spot.node), suit = spot.kind === 'river' ? flushSuit(board) : -1;
  const r = spot.acts.indexOf('raise'), raise = r < 0 ? -Infinity : spot.ev[r] - Math.max(...spot.ev.filter((_, k) => k !== r));
  return { eq: N.eq[i], cat: catAt(N, i), suited: suit >= 0 ? suitCount(N.c[i], suit) : 0, raise };
}
/** Fasst alle Einsatzgrößen zu einer Option „C-Bet“ zusammen; ihr EV ist der der besten Größe. Option 0 ist der Check. */
function oneBet(s) {
  return { ...s, acts: ['check', 'bet'], options: [s.options[0], 'C-Bet'], ev: [s.ev[0], Math.max(...s.ev.slice(1))], mix: [s.mix[0], sum(s.mix.slice(1))] };
}
/** Genau zehn verschiedene Spots, die zur Lektion passen (jede Starthand je Board und Situation höchstens einmal), gemischt. */
export function practiceSpots(ctx, id, rand = Math.random) {
  const out = [], seen = new Set();
  for (const part of LESSONS[id].practice.parts) {
    const kind = part.key.split(':')[0], has = b => part.boards.includes(b.board);
    const sub = kind === 'flop' ? { flop: { ...ctx.flop, boards: ctx.flop.boards.filter(has) } } : { river: { spots: ctx.river.spots.filter(has) } };
    for (let n = 0, tries = 0; n < part.n; tries++) {
      if (tries > 5000) throw new Error('Zu wenige passende Spots für ' + id);
      const raw = makeSpot(sub, part.key, rand), s = raw && part.oneBet ? oneBet(raw) : raw;
      if (!s || gapOf(s) < MIN_GAP) continue;
      const key = [s.key, s.ref[0], classOfInts(...s.hero)].join('|');
      if (seen.has(key) || (part.when && !part.when(handFacts(ctx, s)))) continue;
      seen.add(key); out.push(s); n++;
    }
  }
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  if (out.length !== PRACTICE_N) throw new Error('Übung ohne genau zehn Spots: ' + id);
  return out;
}
