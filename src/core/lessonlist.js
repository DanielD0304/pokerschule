// Konzept-Lektionen: Übersicht und Fortschritt (Roadmap 05, C-01). Klein gehalten, weil Startseite und Speicherstand
// diese Datei brauchen; Inhalte und Rechnungen stehen in lessons.js und werden erst mit der Lektion geladen.

/** Spots je Übung. */
export const PRACTICE_N = 10;
export const LESSON_LIST = [
  { id: 'range-vorteil', title: 'Range-Vorteil', text: 'Warum ein Ass auf dem Flop dem Erhöher hilft und 7-6-5 viel weniger.' },
  { id: 'blocker', title: 'Blocker', text: 'Wie eine einzige Karte in deiner Hand über Call oder Fold entscheidet.' },
  { id: 'polarisierung', title: 'Polarisierung', text: 'Groß setzen mit sehr starken und sehr schwachen Händen, mittlere checken.' },
  { id: 'mindestverteidigung', title: 'Mindestverteidigung', text: 'Wie oft du gegen eine Bet weitermachen solltest und wann weniger richtig ist.' },
  { id: 'einsatzgroessen', title: 'Einsatzgrößen', text: 'Ein Drittel, drei Viertel oder mehr als der Pot: Welche Hand will welche Größe?' },
];
export const isLesson = id => LESSON_LIST.some(l => l.id === id);

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
/**
 * Bereinigt den Abschnitt „lessons“ des Speicherstands: { [id]: { read, quiz, best } }.
 * read: Erklärung gelesen, quiz: alle Kontrollfragen richtig, best: beste Übung (0 bis 10) oder null.
 * Ungültiges fällt weg; unbekannte ids bleiben (Lektionen einer neueren Version). Feste Reihenfolge, damit zwei
 * inhaltlich gleiche Stände auch als gleich gelten.
 */
export function cleanLessons(raw) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const id of Object.keys(raw).sort()) {
    const l = raw[id];
    if (!/^[a-z][a-z0-9-]{0,39}$/.test(id) || !isObj(l)) continue;
    const c = { read: l.read === true, quiz: l.quiz === true, best: Number.isInteger(l.best) && l.best >= 0 && l.best <= PRACTICE_N ? l.best : null };
    if (c.read || c.quiz || c.best !== null) out[id] = c;
  }
  return out;
}
/** Vereinigt zwei Stände: je Lektion und Feld zählt der weitere Fortschritt. Auch ein einzelner Schritt wird so verbucht. */
export function mergeLessons(a, b) {
  const x = cleanLessons(a), y = cleanLessons(b), out = {};
  for (const id of new Set([...Object.keys(x), ...Object.keys(y)])) {
    const p = x[id], q = y[id];
    out[id] = !p || !q ? p || q : { read: p.read || q.read, quiz: p.quiz || q.quiz, best: p.best === null ? q.best : q.best === null ? p.best : Math.max(p.best, q.best) };
  }
  return cleanLessons(out);
}
/** Abgeschlossen: Kontrollfragen bestanden und eine Übung zu Ende gespielt. */
export const lessonDone = l => Boolean(l?.quiz && l.best !== null);
/** Fortschritt in Worten, z. B. für die Kachel. */
export function lessonStatus(l) {
  if (!l) return ['Neu'];
  return [lessonDone(l) ? 'Abgeschlossen' : 'Begonnen', l.quiz ? 'Fragen bestanden' : null, l.best !== null ? `Übung ${l.best}/${PRACTICE_N}` : null].filter(Boolean);
}
