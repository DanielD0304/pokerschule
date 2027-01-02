// Schalter „Gezielt üben“ in Flop, Turn und River (Regeln in src/core/focus.js).
import { state, persist } from './store.js';
import { SPOTNAME } from './progress.js';
import { MIX, weakNodes, masteredNodes, pickFocus } from '../core/focus.js';
import { $ } from './dom.js';

/** So viele Boards werden probiert, bis die Situation vorkommt (die seltenste gibt es auf gut der Hälfte der Boards). */
export const TRIES = 10;
export const NORMAL = { kind: 'normal', node: null };
const pc = x => Math.round(x * 100) + ' %';

// ?. weil ui nach dem Abmelden mit Löschen ohne focus gesetzt wird (account.js)
const focusOn = mode => state.ui.focus?.[mode] === true;
export function setFocus(mode, on) { state.ui.focus = { ...state.ui.focus, [mode]: on }; persist(); }

const pools = (mode, tree) => ({ weak: weakNodes(state.dash.spots, mode, tree), mastered: masteredNodes(state.review.done, mode, tree) });
/** Was als Nächstes geübt wird; ohne Schalter immer eine normale Hand. */
export const nextFocus = (mode, tree) => focusOn(mode) ? pickFocus(pools(mode, tree), Math.random) : NORMAL;

/** Zeile neben dem Schalter: warum diese Hand kommt. */
export function focusInfo(prefix, mode, tree, { kind, node }) {
  const name = node && SPOTNAME[`${mode}:${node}`]?.[1], root = Object.keys(tree)[0];
  const given = node && node !== root ? ' Die Züge davor sind vorgegeben.' : '';
  $(prefix + '-focusinfo').textContent = !focusOn(mode) ? ''
    : kind === 'weak' ? `Schwäche: ${name}.${given}`
      : kind === 'mastered' ? `Schon gemeistert, zur Wiederholung: ${name}.${given}`
        : pools(mode, tree).weak.length ? 'Normale Hand.'
          : 'Noch keine Schwäche erkannt. Dafür braucht es mindestens drei Entscheidungen in derselben Situation.';
}
/** Verbindet den Schalter. canRestart: Die laufende Hand ist noch unberührt und darf ersetzt werden. */
export function focusUI(prefix, mode, canRestart, restart) {
  const box = $(prefix + '-focus');
  box.checked = focusOn(mode);
  box.onchange = () => {
    setFocus(mode, box.checked);
    if (canRestart()) restart();
    else $(prefix + '-focusinfo').textContent = 'Gilt ab der nächsten Hand.';
  };
}
/** Hinweis in der Analyse einer gezielt ausgeteilten Hand. */
export const focusNote = ({ node }) => node ? '<p class="muted">Gezielt ausgeteilte Hand: Deine Entscheidungen zählen für Rating und Statistik, das Ergebnis der Hand aber nicht für die Bilanz, weil die Situation ausgesucht war.</p>' : '';
export const MIX_TEXT = `${pc(MIX.weak)} der Hände beginnen in Situationen, in denen du am meisten EV verlierst, ${pc(MIX.normal)} sind normal, und ${pc(MIX.mastered)} wiederholen Situationen, in denen du Fehler schon gemeistert hast.`;
