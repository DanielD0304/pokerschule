// Automatisch kopiert aus src/core/tablebots.js (npm run functions:sync). Nicht hier ändern.
// Bots am Tisch: feste, frei gewählte Regeln, nicht gelöst. Rein, ohne Netz und DOM. Ein Bot bekommt nur, was er am Tisch
// sehen kann: seine Karten, das Board, die Einsätze und die Zahl der Gegner. Fremde Karten kommen hier nie an.
import { classOfInts } from './cards.js';
import { eval7 } from './evaluator.js';

/** Bot-Stile: Faktor auf Anteile und Häufigkeiten. Je Bot und Match frei ausgelost, sichtbar erst nach dem Match. */
export const STYLES = {
  tight: { name: 'vorsichtig', f: .7 },
  normal: { name: 'ausgewogen', f: 1 },
  loose: { name: 'locker', f: 1.5 },
};

// ---------- Vor dem Flop ----------

// Anteil der stärksten Starthände (Equity gegen eine zufällige Hand), mit denen ein Bot eröffnet, und je Stufe des Gegners
// erhöht (raise) oder mindestens mitgeht (play).
const OPEN = { UTG: .16, HJ: .2, CO: .27, BTN: .42, SB: .38 };
const REACT = [null, { raise: .06, play: .22 }, { raise: .03, play: .1 }, { raise: .02, play: .045 }, { raise: 0, play: .03 }];
const BB_DISCOUNT = 1.6; // der Big Blind verteidigt gegen einen Raise breiter, er hat schon 1 BB im Pot

/** 'fold', 'call' oder 'raise' (die nächste Stufe). level: 0 = noch nicht erhöht, 1 = Raise, 2 = 3-Bet, 3 = 4-Bet, 4 = All-in. */
export function preflopMove(ctx, { cards, pos, level, style }) {
  // Kleine Schwankung, damit Hände an der Grenze mal so, mal so gespielt werden
  const x = ctx.T.PCTL[classOfInts(cards[0], cards[1])] * (.85 + .3 * ctx.rand()) / STYLES[style].f;
  if (level === 0) return x <= OPEN[pos] ? 'raise' : 'fold';
  const R = REACT[level];
  if (x <= R.raise) return 'raise';
  return x <= R.play * (level === 1 && pos === 'BB' ? BB_DISCOUNT : 1) ? 'call' : 'fold';
}

// ---------- Nach dem Flop ----------

const SAMPLES = 240;       // zufällige Verläufe je Entscheidung
const RIVAL_RANGE = .4;    // so breit schätzt ein Bot die Starthände seiner Gegner
const TRIES = 6;           // so oft sucht er je Gegner nach einer Hand aus dieser Auswahl

/** Anteil am Pot, den die Hand gegen rivals Gegner mit plausiblen Starthänden im Schnitt gewinnt (Monte Carlo). */
export function strength(ctx, cards, board, rivals) {
  const seen = new Set([...cards, ...board]), rest = Array.from({ length: 52 }, (_, k) => k).filter(k => !seen.has(k)), open = 5 - board.length;
  const draw = i => { const j = i + Math.floor(ctx.rand() * (rest.length - i)); [rest[i], rest[j]] = [rest[j], rest[i]]; };
  let sum = 0;
  for (let s = 0; s < SAMPLES; s++) {
    for (let k = 0; k < rivals; k++) for (let t = 0; t < TRIES; t++) {
      draw(2 * k); draw(2 * k + 1);
      if (ctx.T.PCTL[classOfInts(rest[2 * k], rest[2 * k + 1])] <= RIVAL_RANGE) break;
    }
    for (let i = 0; i < open; i++) draw(2 * rivals + i);
    const full = [...board, ...rest.slice(2 * rivals, 2 * rivals + open)], me = eval7([...cards, ...full]);
    let ties = 1;
    for (let k = 0; k < rivals && ties; k++) { const x = eval7([rest[2 * k], rest[2 * k + 1], ...full]); if (x > me) ties = 0; else if (x === me) ties++; }
    if (ties) sum += 1 / ties;
  }
  return sum / SAMPLES;
}

/**
 * Zug nach dem Flop. options: mögliche Züge (a), pot samt aller Einsätze, toCall: was zum Mitgehen fehlt, left: eigener
 * Reststack, raises: Einsätze und Erhöhungen auf dieser Straße, lead: Der Bot hat zuletzt vor dem Flop erhöht.
 */
export function postflopMove(ctx, { cards, board, options, pot, toCall, left, raises, rivals, lead, style }) {
  const { f } = STYLES[style], has = a => options.includes(a), eq = strength(ctx, cards, board, rivals), fair = 1 / (rivals + 1);
  const edge = (eq - fair) / (1 - fair); // 0 = Anteil wie alle anderen, 1 = gewinnt immer
  const river = board.length === 5, short = left <= pot; // short: weniger als ein Pot dahinter
  if (!toCall) {
    if (edge >= .3 && ctx.rand() > .15) return short && edge >= .4 ? 'jam' : edge >= .55 && has('b75') ? 'b75' : has('b33') ? 'b33' : 'check';
    // Bluff: öfter als letzter Erhöher, seltener gegen mehrere; am River nicht mit Händen, die auch so gewinnen können
    const bluff = (lead ? .35 : .12) * f * (rivals > 1 ? .4 : 1) * (river && eq > .3 ? .2 : 1);
    return ctx.rand() < bluff && has('b33') ? (ctx.rand() < .4 && has('b75') ? 'b75' : 'b33') : 'check';
  }
  const strong = .62 + .1 * (raises - 1);
  if (edge >= strong && (has('raise') || has('jam'))) {
    if (has('jam') && (short || edge >= strong + .2)) return 'jam';
    if (has('raise') && ctx.rand() < .7) return 'raise';
    return 'call';
  }
  // Wer setzt, hat im Schnitt mehr als eine beliebige Hand: je größer der Einsatz und je mehr Erhöhungen, desto mehr Abzug
  const doubt = .05 + .1 * Math.min(2, toCall / (pot - toCall)) + .08 * (raises - 1) - .06 * (f - 1) + .06 * (ctx.rand() - .5);
  if (eq - doubt >= toCall / (pot + toCall)) return 'call';
  return has('raise') && rivals === 1 && ctx.rand() < .04 * f ? 'raise' : 'fold';
}
