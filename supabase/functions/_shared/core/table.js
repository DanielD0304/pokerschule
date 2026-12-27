// Automatisch kopiert aus src/core/table.js (npm run functions:sync). Nicht hier ändern.
// Preflop-Tisch: zwei Menschen und ein bis vier Bots in derselben Hand, je 100 BB. Es zählen nur die Chips: Für mehr
// als zwei Spieler gibt es keine Solver-Daten, deshalb keine Einstufung, keine Analyse und kein Rating (docs/ROADMAP.md,
// 27.12.2026). Rein, ohne Netz und DOM; der Server benutzt das Modul wie online.js.
// Spieler 0 und 1 sind die Menschen (wie die Plätze in match_seats), ab 2 kommen die Bots.
import { classOfInts } from './cards.js';
import { eval7, handName } from './evaluator.js';
import { FORMATS, THINK_MS, BANK_MS, GRACE_MS, RECONNECT_MS, commitText, needsHand } from './online.js';

export const BOT_MS = 900;            // so lange „überlegt“ ein Bot; so sind seine Züge am Tisch einzeln zu sehen
export const TABLE_PAUSE_MS = 4500;   // Pause zwischen zwei Händen (bis zu sechs Hände ansehen)
/** Einsatz je Stufe: Big Blind, Raise, 3-Bet, 4-Bet, All-in. Dieselben Größen wie im Preflop-Duell, kein Limp. */
const LEVEL = [1, 2.5, 10, 22, 100];
const RAISE = ['raise', '3bet', '4bet', 'jam'];
const RAISE_LABEL = ['Raise auf 2,5', '3-Bet auf 10', '4-Bet auf 22', 'All-in (100)'];
/** Positionen in der Reihenfolge, in der sie handeln. */
const POSITIONS = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
/** Bot-Stile: Faktor auf alle Anteile in OPEN und REACT. Je Bot und Match frei ausgelost, sichtbar erst nach dem Match. */
export const STYLES = {
  tight: { name: 'vorsichtig', f: .7 },
  normal: { name: 'ausgewogen', f: 1 },
  loose: { name: 'locker', f: 1.5 },
};
// Feste Regeln der Bots, frei gewählt und nicht gelöst. Anteil der stärksten Starthände (Equity gegen eine zufällige
// Hand), mit denen sie eröffnen, und je Stufe des Gegners erhöhen (raise) oder mindestens mitgehen (play).
const OPEN = { UTG: .16, HJ: .2, CO: .27, BTN: .42, SB: .38 };
const REACT = [null, { raise: .06, play: .22 }, { raise: .03, play: .1 }, { raise: .02, play: .045 }, { raise: 0, play: .03 }];
const BB_DISCOUNT = 1.6;              // der Big Blind verteidigt gegen einen Raise breiter, er hat schon 1 BB im Pot

const cents = x => Math.round(x * 100);
const isBot = (S, p) => !!S.players[p].bot;
/** Position des Spielers an Stelle i von n in der Reihenfolge. */
export const posName = (i, n) => POSITIONS[POSITIONS.length - n + i];
/** Hände je Match: mindestens zehn, und jeder sitzt gleich oft auf jeder Position. */
export const tableHands = n => Math.ceil(10 / n) * n;

/**
 * Stand der Hand nach allen Aktionen bis zum Zeitpunkt until: Einsätze und Folds je Spieler, Stufe, Pot.
 * Der Browser zeigt damit die Züge der Bots nacheinander, der Server rechnet mit demselben Stand.
 */
export function replay(h, until = Infinity) {
  const n = h.seats.length, bets = Array(n).fill(0), folded = Array(n).fill(false);
  bets[h.seats[n - 2]] = .5; bets[h.seats[n - 1]] = LEVEL[0];
  let level = 0;
  const log = h.log.filter(x => x.at <= until);
  for (const x of log) {
    if (x.a === 'fold') { folded[x.seat] = true; continue; }
    if (x.a !== 'call') level = RAISE.indexOf(x.a) + 1;
    bets[x.seat] = LEVEL[level];
  }
  return { bets, folded, level, log, pot: bets.reduce((a, b) => a + b, 0) };
}

const optionsAt = level => ['fold', ...(level > 0 ? ['call'] : []), ...(level < RAISE.length ? [RAISE[level]] : [])];
function labelOf(a, { bets, level }, p) {
  if (a === 'fold') return 'Fold';
  return a === 'call' ? `Call ${String(LEVEL[level] - bets[p]).replace('.', ',')}` : RAISE_LABEL[level];
}

/** Karten je Stelle in der Reihenfolge (0–1, 2–3, …), danach das Board. */
const dealTable = (deck, n) => ({ hole: Array.from({ length: n }, (_, i) => deck.slice(2 * i, 2 * i + 2)), board: deck.slice(2 * n, 2 * n + 5) });

// ---------- Match ----------

/** players: die zwei Menschen [{ id, name }]. randInt(n) liefert gleichverteilt 0..n-1 und lost Sitzordnung und Bot-Stile aus. */
export function createMatch({ id, format, players, now, randInt }) {
  const F = FORMATS[format];
  if (F?.kind !== 'table') throw new Error('Unbekanntes Format');
  if (players.length !== 2 || players[0].id === players[1].id) throw new Error('Ein Match braucht zwei verschiedene Spieler');
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = randInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const styles = Object.keys(STYLES), bots = Array.from({ length: F.players - 2 }, (_, i) => ({ bot: true, name: `Bot ${i + 1}`, style: styles[randInt(styles.length)] }));
  return {
    v: 1, id, format, kind: F.kind, start: F.stack, created: now,
    players: [...players.map(p => ({ id: p.id, name: p.name })), ...bots],
    order: shuffle(Array.from({ length: F.players }, (_, i) => i)),
    net: Array(F.players).fill(0), banks: [BANK_MS, BANK_MS],
    handNo: 0, hand: null, hands: [], status: 'active', result: null, rematch: [false, false], next: null,
  };
}

/** Teilt die nächste Hand aus und lässt die Bots bis zum ersten Menschen handeln. deal wie in online.js. */
export function startHand(ctx, S, { deck, salt, commit }, now) {
  if (!needsHand(S)) throw new Error('Die laufende Hand ist noch nicht beendet');
  if (!Array.isArray(deck) || deck.length !== 52 || new Set(deck).size !== 52) throw new Error('Ungültiges Deck');
  const n = S.players.length, first = S.handNo++ % n, { hole, board } = dealTable(deck, n);
  const seats = S.order.map((_, i) => S.order[(first + i) % n]), cards = [];
  seats.forEach((p, i) => { cards[p] = hole[i]; });
  (S.decks ??= {})[S.handNo] = { cards, board, deck: deck.slice(), salt };
  const start = S.hand ? Math.max(now, S.hand.end + TABLE_PAUSE_MS) : now;
  S.hand = { no: S.handNo, seats, cards, board, commit, start, at: start, log: [], queue: seats.slice(), done: false, turn: null };
  proceed(ctx, S);
}

/** Lässt die Bots handeln, bis ein Mensch dran ist oder die Hand endet. */
function proceed(ctx, S) {
  const h = S.hand;
  while (!h.done) {
    const p = h.queue[0];
    if (!isBot(S, p)) {
      h.node = 'z' + h.log.length; // Stelle in der Hand, für die ein Zug gilt (der Server lehnt veraltete ab)
      h.turn = { seat: p, since: h.at, deadline: h.at + THINK_MS + S.banks[p] };
      return;
    }
    apply(S, p, botAction(ctx, S, p), h.at + BOT_MS);
  }
}

/** Verbucht eine Aktion und bestimmt, wer danach noch handeln muss. */
function apply(S, p, a, at, timeout = false) {
  const h = S.hand, n = h.seats.length;
  h.turn = null; h.at = at;
  h.log.push({ seat: p, a, at, timeout });
  const { folded } = replay(h), alive = h.seats.filter(x => !folded[x]);
  if (RAISE.includes(a)) {
    const i = h.seats.indexOf(p); // nach einer Erhöhung sind alle anderen, die noch dabei sind, wieder dran
    h.queue = Array.from({ length: n - 1 }, (_, k) => h.seats[(i + 1 + k) % n]).filter(x => !folded[x]);
  } else h.queue.shift();
  if (alive.length === 1 || !h.queue.length) endHand(S, alive);
}

function endHand(S, alive) {
  const h = S.hand, { bets, pot } = replay(h), showdown = alive.length > 1;
  let winners = alive, names = null;
  if (showdown) {
    const score = alive.map(p => eval7([...h.cards[p], ...h.board])), best = Math.max(...score);
    winners = alive.filter((_, i) => score[i] === best);
    names = S.players.map((_, p) => (alive.includes(p) ? handName(score[alive.indexOf(p)]) : null));
  }
  // In Hundertstel BB teilen; den unteilbaren Rest bekommt, wer von den Gewinnern zuerst handelt
  const share = Math.floor(cents(pot) / winners.length), rest = cents(pot) - share * winners.length;
  const net = bets.map((b, p) => (winners.includes(p) ? share + (p === winners[0] ? rest : 0) : 0) - cents(b));
  S.net = S.net.map((x, p) => (cents(x) + net[p]) / 100);
  h.done = true; h.turn = null; h.end = h.at;
  h.result = { net: net.map(x => x / 100), pot, winners, showdown, names };
  S.hands.push(publicHand(h));
  if (S.handNo >= tableHands(S.players.length)) finish(S, 'hands', null, h.end);
}

/** Zusammenfassung einer Hand für alle am Tisch. Karten nur nach einem Showdown und nur von denen, die ihn erreicht haben. */
function publicHand(h) {
  const names = h.result?.names;
  return {
    no: h.no, seats: h.seats, start: h.start, end: h.end, log: h.log.map(x => ({ ...x })), commit: h.commit, result: h.result,
    cards: names ? h.cards.map((c, p) => (names[p] ? c.slice() : null)) : null, board: names ? h.board.slice() : null,
  };
}

// ---------- Aktionen, Zeit und Verbindung ----------

/** Zug von seat (0 oder 1), danach handeln die Bots. Ergebnis wie act in online.js. */
export function act(ctx, S, seat, action, now) {
  const h = S.hand;
  if (S.status !== 'active' || !h?.turn) return { ok: false, error: 'Gerade ist niemand am Zug.' };
  if (h.turn.seat !== seat) return { ok: false, error: 'Du bist nicht am Zug.' };
  if (!optionsAt(replay(h).level).includes(action)) return { ok: false, error: 'Diese Aktion ist hier nicht möglich.' };
  if (now > h.turn.deadline + GRACE_MS) { timeoutFold(ctx, S, now); return { ok: false, changed: true, error: 'Die Bedenkzeit war abgelaufen, die Hand zählt als Fold.' }; }
  S.banks[seat] = Math.max(0, S.banks[seat] - Math.max(0, now - h.turn.since - THINK_MS));
  apply(S, seat, action, Math.max(now, h.at));
  proceed(ctx, S);
  return { ok: true };
}

function timeoutFold(ctx, S, now) {
  const seat = S.hand.turn.seat;
  S.banks[seat] = 0;
  apply(S, seat, 'fold', now, true);
  proceed(ctx, S);
}

/** Abgelaufene Bedenkzeit und abgerissene Verbindungen, wie checkTimeouts in online.js. Geht ein Mensch, endet der Tisch. */
export function checkTimeouts(ctx, S, now, lastSeen) {
  if (S.status !== 'active') return null;
  const gone = lastSeen.map(t => now - t > RECONNECT_MS);
  if (gone[0] || gone[1]) return finish(S, gone[0] && gone[1] ? 'abandoned' : 'forfeit', gone[0] && gone[1] ? null : gone.indexOf(true), now);
  if (S.hand?.turn && now >= S.hand.turn.deadline) { timeoutFold(ctx, S, now); return 'timeout'; }
  return null;
}

export function resign(S, seat, now) {
  if (S.status !== 'active') return { ok: false, error: 'Das Match ist schon beendet.' };
  finish(S, 'resign', seat, now);
  return { ok: true };
}

/** Beendet das Match. rank: Platz jedes Spielers nach Chips (gleich viele Chips, gleicher Platz). */
function finish(S, reason, loser, now) {
  const h = S.hand;
  if (h && !h.done) { h.done = true; h.turn = null; h.end = now; h.result = null; S.hands.push(publicHand(h)); }
  S.status = 'finished'; S.ended = now;
  S.result = { reason, loser, net: S.net.slice(), rank: S.net.map(x => 1 + S.net.filter(y => y > x).length) };
  return reason;
}

// ---------- Bots ----------

/** Zug eines Bots nach festen Regeln. Er kennt nur seine Karten, seine Position und die Einsätze. */
function botAction(ctx, S, p) {
  const h = S.hand, n = h.seats.length, pos = posName(h.seats.indexOf(p), n), { level } = replay(h), { f } = STYLES[S.players[p].style];
  // Kleine Schwankung, damit Hände an der Grenze mal so, mal so gespielt werden
  const x = ctx.T.PCTL[classOfInts(h.cards[p][0], h.cards[p][1])] * (.85 + .3 * ctx.rand()) / f;
  if (level === 0) return x <= OPEN[pos] ? 'raise' : 'fold';
  const R = REACT[level];
  if (x <= R.raise) return RAISE[level];
  return x <= R.play * (level === 1 && pos === 'BB' ? BB_DISCOUNT : 1) ? 'call' : 'fold';
}

// ---------- Sicht und Analyse ----------

/** Was der Browser von seat sehen darf: eigene Karten, alle Aktionen, fremde Karten nur nach einem Showdown. */
export function viewFor(_ctx, S, seat, now) {
  const opp = 1 - seat, h = S.hand;
  const v = {
    id: S.id, format: S.format, kind: S.kind, status: S.status, seat, now, me: { name: S.players[seat].name }, opp: { name: S.players[opp].name },
    // Namen der Menschen stehen nur in me, opp und nach dem Match in record: Dort ersetzt sie delete_account()
    // Der Stil der Bots bleibt bis zum Ende geheim, auch in den Daten; danach steht er in record
    players: S.players.map(p => (p.bot ? { bot: true, name: p.name } : {})),
    start: S.start, handNo: S.handNo, totalHands: tableHands(S.players.length), net: S.net.slice(), banks: S.banks.slice(),
    hands: S.hands.slice(-12).map(x => ({ ...x, own: S.decks[x.no].cards[seat] })), hand: null, rematch: [S.rematch[seat], S.rematch[opp]], next: S.next,
  };
  if (h && !h.done) {
    const cur = replay(h), mine = h.turn.seat === seat;
    v.hand = {
      no: h.no, seats: h.seats, start: h.start, log: h.log, commit: h.commit, cards: h.cards[seat].slice(), node: h.node,
      turn: { who: mine ? 'me' : 'opp', seat: h.turn.seat, since: h.turn.since, deadline: h.turn.deadline },
      options: mine ? optionsAt(cur.level).map(a => ({ a, label: labelOf(a, cur, seat) })) : [],
    };
  }
  if (S.status === 'finished') v.record = matchRecord(S);
  return v;
}

/** Was nach dem Match veröffentlicht wird: Endstand, alle Karten, Decks mit Salt. Keine Bewertung. */
export function matchRecord(S) {
  if (S.status !== 'finished') throw new Error('Das Match läuft noch');
  return {
    id: S.id, format: S.format, kind: S.kind, start: S.start, created: S.created, ended: S.ended,
    players: S.players.map(p => (p.bot ? { bot: true, name: p.name, style: p.style } : { name: p.name })),
    result: S.result, hands: S.hands.map(x => ({ ...x, ...S.decks[x.no] })),
  };
}

/** Nachprüfen nach dem Match, wie verifyRecord in online.js: Hand-Nummern mit Abweichung. */
export async function verifyTable(record, sha256) {
  const bad = [];
  for (const h of record.hands) {
    const n = h.seats.length, { hole, board } = dealTable(h.deck, n), same = (a, b) => a.join() === b.join();
    if ((await sha256(commitText(h.deck, h.salt))) !== h.commit || !same(h.board, board) || !h.seats.every((p, i) => same(h.cards[p], hole[i]))) bad.push(h.no);
  }
  return bad;
}
