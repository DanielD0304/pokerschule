// Spot per Link teilen (Roadmap 05, C-06): Situation, Karten und eigene Wahl kompakt im Fragment der Adresse.
// Rein, ohne Netz und DOM. Das Fragment (#…) geht nicht an den Server; es enthält keine Angaben zur Person.
//
// Format: 1.<Art>.<Knoten>.<Board>.<Hand>.<Wahl>, z. B. 1.f.f_vsB33.As7d2c.KhQh.1 oder 1.d.vs3b..AhKd.2
//   Art: d (Preflop-Duell), f (Flop), r (River); Knoten wie in SPOT_KEYS; Board und Hand als Karten (Rang, Farbe shdc);
//   Wahl: Index der gewählten Option. Die Linie bis zum Knoten ergibt sich aus dem Spielbaum.
import { RANKS, SUITS, cardStr } from './cards.js';
import { isSpotKey, spotFromShare } from './spots.js';

const VERSION = '1';
const KIND = { d: 'duel', f: 'flop', r: 'river' };
const CODE = { duel: 'd', flop: 'f', river: 'r' };
const BOARD_LEN = { duel: 0, flop: 3, river: 5 };
/** Obergrenze für die Länge: Längere Fragmente sind sicher kein Link von hier. */
const MAX_LEN = 64;

const cardsToStr = cs => cs.map(cardStr).join('');
function parseCards(s) {
  if (!/^(?:[2-9TJQKA][shdc])*$/.test(s)) return null;
  const out = [];
  for (let i = 0; i < s.length; i += 2) out.push(RANKS.indexOf(s[i]) * 4 + SUITS.indexOf(s[i + 1]));
  return out;
}

/** Code für einen Spot: key wie 'flop:f_ip', board und hero als Karten 0–51, choice als Index. */
export function encodeShare({ key, board, hero, choice }) {
  const [kind, node] = key.split(':');
  if (!isSpotKey(key)) throw new Error('Unbekannte Situation ' + key);
  if (board.length !== BOARD_LEN[kind] || hero.length !== 2 || !Number.isInteger(choice) || choice < 0) throw new Error('Ungültiger Spot');
  return [VERSION, CODE[kind], node, cardsToStr(board), cardsToStr(hero), choice].join('.');
}

/**
 * Liest einen Code aus der Adresse (mit oder ohne führendes #). Ergebnis { ok: true, key, kind, node, board, hero, choice }
 * oder { ok: false, error } mit einer Meldung für die Oberfläche. Wirft nie.
 * Ob die Wahl zu den Optionen passt und Board und Hand in den Solver-Daten vorkommen, prüft erst spotFromShare.
 */
export function parseShare(input) {
  const bad = error => ({ ok: false, error });
  let s = typeof input === 'string' ? input.replace(/^#/, '') : '';
  try { s = decodeURIComponent(s); } catch { return bad('Der Link ist beschädigt.'); }
  if (!s) return bad('Der Link enthält keinen Spot.');
  if (s.length > MAX_LEN) return bad('Der Link ist zu lang und stammt nicht von hier.');
  const parts = s.split('.');
  if (parts[0] !== VERSION) return bad('Dieses Link-Format kennt die App nicht.');
  if (parts.length !== 6) return bad('Der Link ist unvollständig.');
  const [, code, node, boardStr, heroStr, choiceStr] = parts;
  const kind = KIND[code], key = kind + ':' + node;
  if (!kind || !isSpotKey(key)) return bad('Diese Situation gibt es nicht.');
  const board = parseCards(boardStr), hero = parseCards(heroStr);
  if (!board || !hero || board.length !== BOARD_LEN[kind] || hero.length !== 2) return bad('Die Karten im Link sind ungültig.');
  if (new Set([...board, ...hero]).size !== board.length + 2) return bad('Im Link kommt eine Karte doppelt vor.');
  if (!/^\d{1,2}$/.test(choiceStr)) return bad('Die Wahl im Link ist ungültig.');
  return { ok: true, key, kind, node, board, hero, choice: +choiceStr };
}

/**
 * Spot zu einem gelesenen Link aus den geladenen Solver-Daten (ctx wie bei makeSpot).
 * Ergebnis { ok: true, spot, choice } oder { ok: false, error }. Wirft nie.
 */
export function openShare(ctx, parsed) {
  if (!parsed?.ok) return { ok: false, error: parsed?.error || 'Der Link enthält keinen Spot.' };
  let spot;
  try { spot = spotFromShare(ctx, parsed); } catch (e) { return { ok: false, error: e.message }; }
  if (parsed.choice >= spot.options.length) return { ok: false, error: 'Die Wahl im Link passt nicht zu dieser Situation.' };
  return { ok: true, spot, choice: parsed.choice };
}
