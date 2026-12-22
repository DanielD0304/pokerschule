// Wiederholungsplan für das Fehler-Training: Abstände 1, 3, 7 und 21 Tage. Rein, ohne DOM; „jetzt“ ist immer ein Parameter.
// Fälligkeiten sind lokale Kalendertage 'YYYY-MM-DD' (wie dash.days). Gerechnet wird mit Kalendertagen, nicht mit
// 24-Stunden-Schritten, damit die Sommerzeit nichts verschiebt.

/** Abstand in Tagen je Stufe; der Speicherstand nennt die Stufe box (0 bis 3). */
export const INTERVALS = [1, 3, 7, 21];
export const MAX_ITEMS = 200;  // offene Fehler
export const MAX_DONE = 500;   // gemerkte gemeisterte Fehler, siehe trimDone()
/** Fälligkeit für Einträge ohne brauchbaren Zeitpunkt: sofort. Fester Wert, damit die Migration kein „jetzt“ braucht. */
export const ASAP = '1970-01-01';

const LAST = INTERVALS.length - 1;
const pad = (n, w = 2) => String(n).padStart(w, '0');

// ---------- Kalendertage ----------
/** Kalendertag in der Zeitzone des Geräts. */
export function dayOf(t) {
  const d = new Date(t);
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
// UTC dient nur als Kalender ohne Zeitumstellung
const utc = day => { const [y, m, d] = day.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const addDays = (day, n) => new Date(utc(day) + n * 86400000).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((utc(to) - utc(from)) / 86400000);
const isDay = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(utc(s)) && addDays(s, 0) === s;
/** Termin zum Anzeigen: „heute“, „morgen, am 23.12.“, „in 3 Tagen, am 25.12.“ */
export function dueText(day, now) {
  const n = daysBetween(dayOf(now), day), [, m, d] = day.split('-').map(Number);
  return n <= 0 ? 'heute' : `${n === 1 ? 'morgen' : `in ${n} Tagen`}, am ${d}.${m}.`;
}

// ---------- Einträge ----------
/** Schlüssel einer Situation, auf allen Geräten gleich (ids vergibt jedes Gerät selbst). */
export const itemKey = it => `${it.made ?? ''}|${it.spot ?? ''}|${it.orig ?? ''}`;

const usable = t => Number.isFinite(t) && t > 0 && t < 253370000000000; // bis Jahr 9998, darüber ist die Uhr kaputt
/**
 * Ergänzt box und due bei Einträgen ohne Fälligkeit (Stände vor dem 22.12.2026). Deterministisch und idempotent.
 * Ältere, noch offene Tabs ändern box und last, lassen due aber stehen: Passt due nicht zum letzten Üben, wird es neu
 * berechnet. Ein Tag Spielraum gleicht Geräte in verschiedenen Zeitzonen aus.
 */
export function migrateItem(it) {
  const box = Math.min(LAST, Math.max(0, Math.trunc(Number(it.box)) || 0));
  const base = usable(it.last) ? it.last : usable(it.made) ? it.made : null;
  let due = isDay(it.due) ? it.due : null;
  if (base === null) due ??= ASAP;
  else {
    const want = addDays(dayOf(base), INTERVALS[box]);
    if (!due || Math.abs(daysBetween(want, due)) > 1) due = want;
  }
  return { ...it, box, due };
}
/** Ein neuer Fehler: Stufe 1, morgen fällig. */
export const newItem = (m, id, now) => ({ ...m, id, box: 0, seen: 0, last: 0, made: +new Date(now), due: addDays(dayOf(now), INTERVALS[0]) });

// ---------- Auswahl ----------
const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const byMade = (a, b) => (a.made || 0) - (b.made || 0) || cmp(itemKey(a), itemKey(b));
const byDue = (a, b) => cmp(a.due, b.due) || a.box - b.box || byMade(a, b);
/** Zeitpunkt des letzten Übens zum Vergleichen; 0, wenn er so weit in der Zukunft liegt, dass nur die Uhr falsch gestellt gewesen sein kann. */
export const lastSeen = (it, now) => usable(it.last) && dayOf(it.last) <= addDays(dayOf(now), INTERVALS[LAST] + 1) ? it.last : 0;
/** Fällig heute oder früher. Weiter weg als der längste Abstand kann nur eine falsch gestellte Uhr: dann auch fällig. */
export const isDue = (it, now) => { const day = dayOf(now); return it.due <= day || it.due > addDays(day, INTERVALS[LAST] + 1); };
/** Fällige Fehler, älteste Fälligkeit zuerst. */
export const dueItems = (items, now) => items.filter(it => isDue(it, now)).sort(byDue);
/** Noch nicht fällige Fehler, nächster Termin zuerst (zum vorzeitigen Üben). */
export const laterItems = (items, now) => items.filter(it => !isDue(it, now)).sort(byDue);
/** Nächster Termin nach heute oder null. */
export const nextDue = (items, now) => laterItems(items, now)[0]?.due ?? null;
/** Anzahl der Fehler je Stufe. */
export const stageCounts = items => INTERVALS.map((_, b) => items.filter(it => it.box === b).length);

/**
 * Plant nach einer Antwort neu. Fällig und richtig: nächste Stufe, auf der letzten gemeistert. Falsch: Stufe 1, morgen.
 * Vorzeitig und richtig: Stufe, Termin und last bleiben; so überstimmt es beim Sync kein „falsch“ vom anderen Gerät.
 */
export function answer(it, ok, now) {
  const early = !isDue(it, now), seen = (it.seen || 0) + 1, today = dayOf(now), last = +new Date(now);
  if (!ok) return { item: { ...it, box: 0, seen, last, due: addDays(today, INTERVALS[0]) }, mastered: false, early };
  if (early) return { item: { ...it, seen }, mastered: false, early };
  if (it.box >= LAST) return { item: null, mastered: true, early };
  const box = it.box + 1;
  return { item: { ...it, box, seen, last, due: addDays(today, INTERVALS[box]) }, mastered: false, early };
}

// ---------- Begrenzen ----------
/** Höchstens max offene Fehler: Die am weitesten fortgeschrittenen fallen zuerst weg, darunter die ältesten. Nach Entstehung sortiert. */
export function trimItems(items, max = MAX_ITEMS) {
  const over = items.length - max;
  return (over > 0 ? [...items].sort((a, b) => b.box - a.box || byMade(a, b)).slice(over) : [...items]).sort(byMade);
}
/**
 * Gemeisterte Fehler { k: itemKey, at: Zeitpunkt }: Ohne diese Liste brächte jede Synchronisierung sie vom Konto zurück.
 * Jeder Schlüssel einmal, die zuletzt gemeisterten bleiben. Zurückkehren kann ein Fehler also nur, wenn ein Gerät
 * MAX_DONE gemeisterte Fehler lang nicht synchronisiert hat.
 */
export function trimDone(done) {
  const at = new Map();
  for (const d of Array.isArray(done) ? done : []) if (typeof d?.k === 'string') at.set(d.k, Math.max(at.get(d.k) ?? 0, Number(d.at) || 0));
  return [...at].map(([k, t]) => ({ k, at: t })).sort((a, b) => b.at - a.at || cmp(a.k, b.k)).slice(0, MAX_DONE);
}
