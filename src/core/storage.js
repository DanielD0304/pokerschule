// Versionierter Speicherstand: ein Schlüssel, ein Objekt, Migration der alten v1-Schlüssel, Export und Import.
import { START_RATING } from './rating.js';
import { cleanLessons } from './lessonlist.js';
import { migrateItem, trimDone } from './schedule.js';
import { DEFAULT_GOAL, cleanGoal } from './goal.js';

export const VERSION = 2;
export const KEY = 'pokerschule';
export const V1_KEYS = {
  quiz: 'pokerschule.stats.v1', arena: 'pokerschule.arena.v1', match: 'pokerschule.arena.match',
  duel: 'pokerschule.duel.v1', flop: 'pokerschule.flop.v1', river: 'pokerschule.river.v1',
  dash: 'pokerschule.dash.v1', review: 'pokerschule.review.v1', tab: 'pokerschule.tab',
};

export const modeState = () => ({ rating: START_RATING, n: 0, hist: [START_RATING], accSum: 0, accN: 0, cls: {}, ev: 0, hands: 0, log: [] });
export function defaults() {
  return {
    version: VERSION,
    quiz: { show: { c: 0, t: 0 }, pre: { c: 0, t: 0 }, odds: { c: 0, t: 0 }, streak: 0, best: 0 },
    arena: { ...modeState(), real: 0, m: 0, mw: 0 },
    match: null,
    duel: modeState(), flop: modeState(), turn: modeState(), river: modeState(),
    dash: { spots: {}, days: {} },
    // done: Schlüssel gemeisterter Fehler, damit sie beim Zusammenführen nicht zurückkommen (schedule.js)
    review: { items: [], mastered: 0, seq: 0, today: null, done: [] },
    lessons: {}, // je Lektion { read, quiz, best }, siehe lessonlist.js
    // Tagesziel (goal.js): kind 'dec' (Entscheidungen) oder 'min' (aktive Minuten), n je Tag, at = Zeitpunkt der Wahl
    goal: { ...DEFAULT_GOAL },
    ui: { tab: null, ageOk: false, focus: {} }, // focus: „Gezielt üben“ je Modus, z. B. { flop: true }
    // epoch: Zeitpunkt des letzten Zurücksetzens oder Imports; beim Zusammenführen gewinnt der neuere Stand ganz
    sync: { epoch: 0 },
  };
}

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
/** Passt ein Wert zur Art des Standardwerts? Ein leeres Feld brächte die Oberfläche zum Absturz, ein Text statt einer Zahl ergäbe NaN. */
const fits = (d, v) => d === null || (v !== null && typeof d === typeof v && Array.isArray(d) === Array.isArray(v));
const fill = (d, v) => { const o = { ...d, ...v }; for (const f of Object.keys(d)) if (!fits(d[f], o[f])) o[f] = d[f]; return o; };
/** Füllt fehlende und beschädigte Felder aus den Standardwerten auf (eine Ebene tief je Abschnitt). */
export function normalize(raw) {
  const d = defaults(), out = { ...d };
  for (const k of Object.keys(d)) {
    if (k === 'version') continue;
    const v = raw?.[k];
    if (k === 'match') { out.match = isObj(v) && v.me > 0 && v.bot > 0 ? v : null; continue; }
    if (k === 'lessons') { out.lessons = cleanLessons(v); continue; }
    if (k === 'goal') { out.goal = cleanGoal(v); continue; }
    if (isObj(v)) out[k] = fill(d[k], v);
  }
  // Fälligkeiten nachtragen. Bewusst ohne neue Version: Offene ältere Tabs schreiben weiter Stände ohne due ins Konto.
  const items = Array.isArray(out.review.items) ? out.review.items : [];
  out.review = { ...out.review, items: items.filter(isObj).map(migrateItem), done: trimDone(out.review.done) };
  out.version = VERSION;
  return out;
}

/** Liest die v1-Schlüssel. get(key) liefert einen String oder null. Ergebnis null, wenn nichts da ist. */
export function migrateV1(get) {
  const read = key => { try { const s = get(key); return s == null ? undefined : JSON.parse(s); } catch { return undefined; } };
  const found = {};
  for (const [k, key] of Object.entries(V1_KEYS)) {
    if (k === 'tab') { const t = get(key); if (t) found.ui = { tab: t }; continue; }
    const v = read(key); if (v !== undefined) found[k] = v;
  }
  if (!Object.keys(found).length) return null;
  return normalize(found);
}

/** Migrationen ab v2: migrations[n] macht aus Version n die Version n+1. */
const migrations = {};
function upgrade(obj) {
  let o = obj, v = o.version;
  while (v < VERSION) { const m = migrations[v]; if (!m) throw new Error(`Keine Migration von Version ${v}`); o = m(o); v = o.version; }
  return o;
}

/** Lädt den Stand aus einem Storage-Objekt (localStorage-ähnlich). Migriert v1 einmalig. */
export function load(storage) {
  let raw = null;
  try { raw = storage.getItem(KEY); } catch { /* Speicher nicht verfügbar */ }
  if (raw) {
    try { const o = JSON.parse(raw); if (isObj(o) && typeof o.version === 'number') return normalize(upgrade(o)); } catch { /* kaputt → neu */ }
  }
  let migrated = null;
  try { migrated = migrateV1(k => storage.getItem(k)); } catch { /* ignorieren */ }
  const state = migrated || defaults();
  if (migrated && save(storage, state)) {
    for (const key of Object.values(V1_KEYS)) { try { storage.removeItem(key); } catch { /* egal */ } }
  }
  return state;
}
export function save(storage, state) {
  try { storage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; }
}

export function exportState(state, now = new Date()) {
  return JSON.stringify({ app: 'pokerschule', version: VERSION, exported: now.toISOString(), data: state }, null, 1);
}
/** Prüft eine Exportdatei und liefert den Stand. Wirft Error mit verständlicher Meldung. */
export function importState(text) {
  let o;
  try { o = JSON.parse(text); } catch { throw new Error('Die Datei ist kein gültiges JSON.'); }
  if (!isObj(o) || o.app !== 'pokerschule' || !isObj(o.data)) throw new Error('Das ist keine Fortschrittsdatei der Pokerschule.');
  if (typeof o.version !== 'number' || o.version > VERSION) throw new Error('Die Datei stammt aus einer neueren Version der Pokerschule.');
  const data = { ...o.data, version: o.data.version ?? o.version };
  return normalize(upgrade(data));
}
export const exportFileName = (now = new Date()) =>
  `pokerschule-fortschritt-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}.json`;
