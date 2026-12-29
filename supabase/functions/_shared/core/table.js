// Automatisch kopiert aus src/core/table.js (npm run functions:sync). Nicht hier ändern.
// Tisch mit Bots: zwei Menschen und ein bis vier Bots in derselben Hand, je 100 BB. Am Preflop-Tisch wird nur vor dem Flop
// gesetzt, danach entscheidet das Board; bei ganzen Händen (FORMATS[…].full) auch auf Flop, Turn und River. Es zählen nur
// die Chips: Für mehr als zwei Spieler gibt es keine Solver-Daten, deshalb keine Einstufung, keine Analyse und kein Rating
// (docs/ROADMAP.md, 27.12. und 29.12.2026). Rein, ohne Netz und DOM; der Server benutzt das Modul wie online.js.
// Spieler 0 und 1 sind die Menschen (wie die Plätze in match_seats), ab 2 kommen die Bots.
import { eval7, handName } from './evaluator.js';
import { FORMATS, THINK_MS, BANK_MS, GRACE_MS, RECONNECT_MS, commitText, needsHand } from './online.js';
import { STYLES, postflopMove, preflopMove } from './tablebots.js';
export { STYLES };

export const BOT_MS = 900;            // so lange „überlegt“ ein Bot; so sind seine Züge am Tisch einzeln zu sehen
export const STREET_MS = 1200;        // so lange dauert es, bis Flop, Turn oder River liegen
export const TABLE_PAUSE_MS = 4500;   // Pause zwischen zwei Händen (bis zu sechs Hände ansehen)
/** Einsatz je Stufe: Big Blind, Raise, 3-Bet, 4-Bet, All-in. Dieselben Größen wie im Preflop-Duell, kein Limp. */
const LEVEL = [1, 2.5, 10, 22, 100];
const RAISE = ['raise', '3bet', '4bet', 'jam'];
const RAISE_LABEL = ['Raise auf 2,5', '3-Bet auf 10', '4-Bet auf 22', 'All-in (100)'];
/** Positionen in der Reihenfolge, in der sie handeln. */
const POSITIONS = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
/** Straßen nach Zahl der ausgeteilten Karten, und wie viele Gemeinschaftskarten dann liegen. */
export const STREETS = ['Preflop', 'Flop', 'Turn', 'River'];
export const SHOWN = [0, 3, 4, 5];
/** Einsätze nach dem Flop als Anteil am Pot, wie in den Trainings; ein Raise geht auf das Dreifache. */
const SIZES = { b33: [1 / 3, '⅓ Pot'], b75: [3 / 4, '¾ Pot'] };
const RAISE_X = 3, NEAR_ALLIN = .75;  // ab diesem Teil des Stacks bleibt nur All-in

const cents = x => Math.round(x * 100), r1 = x => Math.round(x * 10) / 10, r2 = x => cents(x) / 100;
const de = x => String(r2(x)).replace('.', ',');
const isFull = S => !!FORMATS[S.format].full;
const isBot = (S, p) => !!S.players[p].bot;
/** Position des Spielers an Stelle i von n in der Reihenfolge. */
export const posName = (i, n) => POSITIONS[POSITIONS.length - n + i];
/** Hände je Match: mindestens zehn, und jeder sitzt gleich oft auf jeder Position. */
export const tableHands = n => Math.ceil(10 / n) * n;

/**
 * Stand der Hand nach allen Aktionen bis zum Zeitpunkt until: Straße, Einsätze auf dieser Straße (bets) und davor (put),
 * Folds, Zahl der Erhöhungen (level), Pot. Der Browser zeigt damit die Züge der Bots nacheinander, der Server rechnet mit
 * demselben Stand. h.deals: Zeitpunkte von Flop, Turn und River, nur bei ganzen Händen.
 */
export function replay(h, until = Infinity) {
  const n = h.seats.length, bets = Array(n).fill(0), put = Array(n).fill(0), folded = Array(n).fill(false);
  bets[h.seats[n - 2]] = .5; bets[h.seats[n - 1]] = LEVEL[0];
  let level = 0, street = 0, allin = false;
  const log = h.log.filter(x => x.at <= until), dealt = (h.deals ?? []).filter(t => t <= until).length;
  const deal = to => { for (; street < to; street++) { level = 0; bets.forEach((b, p) => { put[p] = r2(put[p] + b); bets[p] = 0; }); } };
  for (const x of log) {
    deal(x.s ?? 0);
    if (x.a === 'fold') { folded[x.seat] = true; continue; }
    if (x.a === 'check') continue;
    if (x.a !== 'call') level = street ? level + 1 : RAISE.indexOf(x.a) + 1;
    if (x.a === 'jam') allin = true;
    bets[x.seat] = x.to ?? LEVEL[level]; // vor dem Flop folgt der Einsatz aus der Stufe
  }
  deal(dealt);
  return { bets, put, folded, level, street, allin, log, pot: r2([...bets, ...put].reduce((a, b) => a + b, 0)) };
}

/**
 * Mögliche Züge von p: a (so kommt der Zug vom Browser), label, nach dem Flop auch log (Name in der Hand) und to (Einsatz auf
 * dieser Straße danach). Alle zahlen immer gleich viel, wer noch dabei ist, hat also denselben Reststack: Es gibt keine Side-Pots.
 */
function optionsFor(cur, p, stack) {
  const { bets, level, street } = cur;
  if (!street) {
    return [{ a: 'fold', label: 'Fold' }, ...(level > 0 ? [{ a: 'call', label: `Call ${de(LEVEL[level] - bets[p])}` }] : []),
      ...(level < RAISE.length ? [{ a: RAISE[level], label: RAISE_LABEL[level] }] : [])];
  }
  const all = r2(stack - cur.put[p]), bet = Math.max(...bets), jam = { a: 'jam', label: `All-in (${de(all)})`, log: 'jam', to: all };
  if (!bet) {
    const sizes = Object.entries(SIZES).map(([a, [f, name]]) => { const to = Math.max(1, r1(cur.pot * f)); return { a, label: `Bet ${de(to)} (${name})`, log: 'bet', to }; });
    return [{ a: 'check', label: 'Check', log: 'check' }, ...sizes.filter(o => o.to < all * NEAR_ALLIN), jam];
  }
  const to = r1(bet * RAISE_X), call = { a: 'call', label: `Call ${de(bet - bets[p])}${cur.allin ? ' (All-in)' : ''}`, log: 'call', to: bet };
  return [{ a: 'fold', label: 'Fold', log: 'fold' }, call, ...(level === 1 && !cur.allin && to < all * NEAR_ALLIN ? [{ a: 'raise', label: `Raise auf ${de(to)}`, log: 'raise', to }] : []), ...(cur.allin ? [] : [jam])];
}
const optionsNow = (S, p) => optionsFor(replay(S.hand), p, S.start);

/** Gemeinschaftskarten, die schon liegen; null am Preflop-Tisch und vor dem Flop. */
const boardOf = h => (h.deals?.length ? h.board.slice(0, SHOWN[h.deals.length]) : null);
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
  S.hand = { no: S.handNo, seats, cards, board, commit, start, at: start, log: [], queue: seats.slice(), done: false, turn: null, ...(isFull(S) && { deals: [] }) };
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
  const h = S.hand, n = h.seats.length, s = h.deals?.length, o = optionsNow(S, p).find(x => x.a === a);
  h.turn = null; h.at = at;
  h.log.push({ seat: p, a: o.log ?? a, at, timeout, ...(s && { s }), ...(o.to && { to: o.to }) });
  const { folded } = replay(h), alive = h.seats.filter(x => !folded[x]);
  if (!['fold', 'check', 'call'].includes(a)) {
    const i = h.seats.indexOf(p); // nach einer Erhöhung sind alle anderen, die noch dabei sind, wieder dran
    h.queue = Array.from({ length: n - 1 }, (_, k) => h.seats[(i + 1 + k) % n]).filter(x => !folded[x]);
  } else h.queue.shift();
  if (alive.length === 1) endHand(S, alive);
  else if (!h.queue.length) nextStreet(S, alive);
}

/** Die Setzrunde ist vorbei: nächste Straße austeilen oder abrechnen. Nach einem All-in liegen alle Karten nacheinander auf. */
function nextStreet(S, alive) {
  const h = S.hand, n = h.seats.length, { allin } = replay(h);
  while (h.deals && h.deals.length < 3) {
    h.at += STREET_MS; h.deals.push(h.at);
    if (allin) continue;
    h.queue = [...h.seats.slice(n - 2), ...h.seats.slice(0, n - 2)].filter(p => alive.includes(p)); // nach dem Flop beginnt der Small Blind
    return;
  }
  endHand(S, alive);
}

function endHand(S, alive) {
  const h = S.hand, { bets, put, street, pot } = replay(h), showdown = alive.length > 1, paid = bets.map((b, p) => cents(b + put[p]));
  let winners = alive, names = null;
  if (showdown) {
    const score = alive.map(p => eval7([...h.cards[p], ...h.board])), best = Math.max(...score);
    winners = alive.filter((_, i) => score[i] === best);
    names = S.players.map((_, p) => (alive.includes(p) ? handName(score[alive.indexOf(p)]) : null));
  }
  // In Hundertstel BB teilen; den unteilbaren Rest bekommt, wer von den Gewinnern zuerst handelt
  const share = Math.floor(cents(pot) / winners.length), rest = cents(pot) - share * winners.length;
  const net = paid.map((b, p) => (winners.includes(p) ? share + (p === winners[0] ? rest : 0) : 0) - b);
  // Folden nach dem Flop alle, geht der Teil des letzten Einsatzes zurück, den niemand bezahlt hat: Er zählt nicht zum Pot
  const [top, second] = bets.toSorted((a, b) => b - a), back = street && !showdown ? top - second : 0;
  S.net = S.net.map((x, p) => (cents(x) + net[p]) / 100);
  h.done = true; h.turn = null; h.end = h.at;
  h.result = { net: net.map(x => x / 100), pot: r2(pot - back), winners, showdown, names };
  S.hands.push(publicHand(h));
  if (S.handNo >= tableHands(S.players.length)) finish(S, 'hands', null, h.end);
}

/** Zusammenfassung einer Hand für alle am Tisch. Karten nur nach einem Showdown und nur von denen, die ihn erreicht haben, vom Board nur, was lag. */
function publicHand(h) {
  const names = h.result?.names;
  return {
    no: h.no, seats: h.seats, start: h.start, end: h.end, log: h.log.map(x => ({ ...x })), commit: h.commit, result: h.result,
    cards: names ? h.cards.map((c, p) => (names[p] ? c.slice() : null)) : null, board: names ? h.board.slice() : boardOf(h), ...(h.deals && { deals: h.deals.slice() }),
  };
}

// ---------- Aktionen, Zeit und Verbindung ----------

/** Zug von seat (0 oder 1), danach handeln die Bots. Ergebnis wie act in online.js. */
export function act(ctx, S, seat, action, now) {
  const h = S.hand;
  if (S.status !== 'active' || !h?.turn) return { ok: false, error: 'Gerade ist niemand am Zug.' };
  if (h.turn.seat !== seat) return { ok: false, error: 'Du bist nicht am Zug.' };
  if (!optionsNow(S, seat).some(o => o.a === action)) return { ok: false, error: 'Diese Aktion ist hier nicht möglich.' };
  if (now > h.turn.deadline + GRACE_MS) return { ok: false, changed: true, error: `Die Bedenkzeit war abgelaufen, ${timeUp(ctx, S, now) === 'check' ? 'du hast gecheckt' : 'die Hand zählt als Fold'}.` };
  S.banks[seat] = Math.max(0, S.banks[seat] - Math.max(0, now - h.turn.since - THINK_MS));
  apply(S, seat, action, Math.max(now, h.at));
  proceed(ctx, S);
  return { ok: true };
}

/** Bedenkzeit abgelaufen: Check, wo das nichts kostet, sonst Fold. */
function timeUp(ctx, S, now) {
  const seat = S.hand.turn.seat, a = optionsNow(S, seat)[0].a;
  S.banks[seat] = 0;
  apply(S, seat, a, now, true);
  proceed(ctx, S);
  return a;
}

/** Abgelaufene Bedenkzeit und abgerissene Verbindungen, wie checkTimeouts in online.js. Geht ein Mensch, endet der Tisch. */
export function checkTimeouts(ctx, S, now, lastSeen) {
  if (S.status !== 'active') return null;
  const gone = lastSeen.map(t => now - t > RECONNECT_MS);
  if (gone[0] || gone[1]) return finish(S, gone[0] && gone[1] ? 'abandoned' : 'forfeit', gone[0] && gone[1] ? null : gone.indexOf(true), now);
  if (S.hand?.turn && now >= S.hand.turn.deadline) { timeUp(ctx, S, now); return 'timeout'; }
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

/** Zug eines Bots. Die Regeln stehen in tablebots.js und bekommen nur, was der Bot am Tisch sieht. */
function botAction(ctx, S, p) {
  const h = S.hand, cards = h.cards[p], { style } = S.players[p], cur = replay(h), { bets, level, street, folded, pot } = cur;
  if (!street) { const a = preflopMove(ctx, { cards, pos: posName(h.seats.indexOf(p), h.seats.length), level, style }); return a === 'raise' ? RAISE[level] : a; }
  return postflopMove(ctx, {
    cards, style, board: boardOf(h), options: optionsFor(cur, p, S.start).map(o => o.a), pot, raises: level,
    toCall: r2(Math.max(...bets) - bets[p]), left: r2(S.start - cur.put[p] - bets[p]), rivals: folded.filter(x => !x).length - 1,
    lead: h.log.findLast(l => !l.s && RAISE.includes(l.a))?.seat === p,
  });
}

// ---------- Sicht und Analyse ----------

/** Was der Browser von seat sehen darf: eigene Karten, alle Aktionen, aufgedecktes Board, fremde Karten nur nach einem Showdown. */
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
    const mine = h.turn.seat === seat;
    v.hand = {
      no: h.no, seats: h.seats, start: h.start, log: h.log, commit: h.commit, cards: h.cards[seat].slice(), node: h.node,
      turn: { who: mine ? 'me' : 'opp', seat: h.turn.seat, since: h.turn.since, deadline: h.turn.deadline },
      options: mine ? optionsNow(S, seat).map(({ a, label }) => ({ a, label })) : [],
      ...(h.deals && { deals: h.deals, board: boardOf(h) }), // nur die Karten, die schon liegen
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
