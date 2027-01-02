// Zusammenführen zweier Speicherstände (Gerät und Konto). Rein, ohne Netz und DOM.
// Regeln: Pro Bereich gewinnt der Stand mit mehr Entscheidungen, Fehlerlisten (ohne gemeisterte) und Lektionen werden vereinigt.
// Hat ein Stand eine neuere Epoche (zurückgesetzt oder importiert), gewinnt er ganz.
import { normalize } from './storage.js';
import { itemKey, lastSeen, trimItems, trimDone } from './schedule.js';
import { mergeLessons } from './lessonlist.js';
import { mergeGoal } from './goal.js';

const MODES = ['arena', 'duel', 'flop', 'turn', 'river'];
const clone = o => JSON.parse(JSON.stringify(o));
const quizN = q => q.show.t + q.pre.t + q.odds.t;

/** Kennzahlen für die Rückfrage beim ersten Verbinden. */
export function summary(state) {
  const s = normalize(state), lessons = Object.keys(s.lessons).length;
  return {
    decisions: MODES.reduce((a, k) => a + s[k].accN, 0) + quizN(s.quiz),
    hands: MODES.reduce((a, k) => a + (s[k].hands || 0), 0),
    mistakes: s.review.items.length,
    ...(lessons ? { lessons } : {}), // begonnene Lektionen, nur wenn es welche gibt
  };
}
/** true, wenn ein Stand nichts enthält, was beim Zusammenführen zählt. */
export const isEmpty = state => { const s = summary(state); return !s.decisions && !s.hands && !s.mistakes && !s.lessons; };

/** Dieselbe Situation auf beiden Geräten: Der zuletzt geübte Stand zählt, sonst ginge ein späteres „falsch“ verloren. */
const pickItem = (x, y, now) => {
  const d = lastSeen(y, now) - lastSeen(x, now) || y.box - x.box || (y.due < x.due ? 1 : y.due > x.due ? -1 : 0) || (y.seen || 0) - (x.seen || 0);
  return d > 0 ? y : x;
};
/** Übungen am neueren Tag, am selben Tag die größere Zahl. */
function mergeToday(a, b) {
  const day = t => String(t?.d ?? t ?? ''), n = t => t?.n || 0;
  return day(b) > day(a) || (day(b) === day(a) && n(b) > n(a)) ? b : a;
}
function mergeReview(a, b, now) {
  // gemeistert bleibt gemeistert, auch wenn das andere Gerät die Situation noch offen hat
  const done = trimDone([...a.done, ...b.done]), gone = new Set(done.map(d => d.k)), byKey = new Map();
  for (const it of [...a.items, ...b.items]) {
    const k = itemKey(it), old = byKey.get(k);
    if (!gone.has(k)) byKey.set(k, old ? pickItem(old, it, now) : it);
  }
  // ids neu vergeben, weil zwei Geräte unabhängig hochgezählt haben
  const items = trimItems([...byKey.values()]).map((it, i) => ({ ...it, id: i + 1 }));
  return { ...a, items, mastered: Math.max(a.mastered, b.mastered, done.length), seq: items.length, today: mergeToday(a.today, b.today), done };
}

function mergeDash(a, b) {
  const spots = { ...a.spots };
  for (const [k, s] of Object.entries(b.spots)) if (!spots[k] || s.n > spots[k].n) spots[k] = s;
  const days = { ...a.days };
  for (const [k, d] of Object.entries(b.days)) {
    const o = days[k];
    if (!o || d.n > o.n) days[k] = d;
    // aktive Sekunden (Tagesziel in Minuten): das Maximum, denn ältere Apps schreiben Tage ohne s
    const s = Math.max(Number.isFinite(o?.s) ? o.s : 0, Number.isFinite(d.s) ? d.s : 0);
    if (s > 0 && days[k].s !== s) days[k] = { ...days[k], s };
  }
  return { spots, days };
}

/**
 * Führt zwei Stände zusammen. `local` ist der Stand dieses Geräts; bei Gleichstand gewinnt er.
 * Das Ergebnis ist ein neues Objekt; die Eingaben bleiben unverändert. now erkennt Zeitpunkte einer falsch gestellten Uhr.
 */
export function merge(local, remote, now = Date.now()) {
  const a = normalize(clone(local)), b = normalize(clone(remote));
  if (a.sync.epoch !== b.sync.epoch) return a.sync.epoch > b.sync.epoch ? a : b;
  const out = { ...a };
  for (const k of MODES) out[k] = b[k].accN > a[k].accN ? b[k] : a[k];
  // ein laufendes Arena-Match gehört zum Arena-Stand, der gewonnen hat
  out.match = out.arena === b.arena ? b.match : a.match;
  out.quiz = quizN(b.quiz) > quizN(a.quiz) ? b.quiz : a.quiz;
  out.dash = mergeDash(a.dash, b.dash);
  out.review = mergeReview(a.review, b.review, now);
  out.lessons = mergeLessons(a.lessons, b.lessons);
  out.goal = mergeGoal(a.goal, b.goal);
  out.ui = { ...a.ui, ageOk: a.ui.ageOk || b.ui.ageOk };
  return out;
}

/** JSON mit sortierten Objektschlüsseln; Listen behalten ihre Reihenfolge. */
const canonical = v => JSON.stringify(v, (_, o) => o && typeof o === 'object' && !Array.isArray(o)
  ? Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]])) : o);
/** true, wenn zwei JSON-Werte gleich sind, egal in welcher Reihenfolge die Schlüssel stehen (Postgres ordnet sie in jsonb um). */
export const sameJson = (x, y) => canonical(x) === canonical(y);
/** true, wenn zwei Stände inhaltlich gleich sind (für „nichts zu tun“). */
export const same = (x, y) => sameJson(normalize(x), normalize(y));

/** Öffentliche Kennzahlen für das Profil: Ratings und Entscheidungen je Modus (für die Ranglisten), Gesamt-Rating. */
export function publicStats(state) {
  const s = normalize(state), ratings = {}, counts = {};
  let w = 0, sum = 0;
  for (const k of MODES) {
    if (s[k].n) { ratings[k] = Math.round(s[k].rating); sum += s[k].rating * s[k].n; w += s[k].n; }
    if (s[k].accN) counts[k] = s[k].accN;
  }
  return { ratings, counts, overall: w ? Math.round(sum / w) : null, decisions: summary(s).decisions };
}

/** Prüft einen Anzeigenamen; liefert eine Fehlermeldung oder null. */
export function nameError(name) {
  const n = (name || '').trim();
  if (n.length < 3) return 'Der Anzeigename braucht mindestens 3 Zeichen.';
  if (n.length > 24) return 'Der Anzeigename darf höchstens 24 Zeichen haben.';
  // dieselbe Regel steht als Constraint in supabase/migrations (display_name_format)
  if (!/^[A-Za-z0-9ÄÖÜäöüß_.-]+$/.test(n)) return 'Erlaubt sind Buchstaben (auch Umlaute), Ziffern, Punkt, Bindestrich und Unterstrich, keine Leerzeichen.';
  return null;
}

/** Hält Entscheidungen für den Upload fest, begrenzt auf `max` Einträge (älteste fallen weg). */
export function enqueue(outbox, row, max = 2000) {
  const next = [...outbox, row];
  return next.length > max ? next.slice(next.length - max) : next;
}
