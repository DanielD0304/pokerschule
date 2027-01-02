// Tagesziel und Wochenübersicht. Rein, ohne DOM; „jetzt“ ist immer ein Parameter.
// Tage sind lokale Kalendertage 'YYYY-MM-DD' wie in dash.days. Wochen beginnen am Montag und werden mit Kalendertagen
// gerechnet, nicht mit 24-Stunden-Schritten, damit die Zeitumstellung keinen Tag verschiebt oder doppelt zählt.
import { addDays, dayOf, daysBetween } from './schedule.js';

/** Wählbare Ziele je Art: Entscheidungen am Tag oder aktive Minuten am Tag. */
export const GOAL_CHOICES = { dec: [10, 20, 50, 100], min: [5, 10, 20, 30] };
export const DEFAULT_GOAL = { kind: 'dec', n: 20, at: 0 };
/** Aktive Zeit je Entscheidung: der Abstand zur vorigen, höchstens MAX_GAP; ohne vorige (neue Sitzung) FIRST_GAP. */
export const MAX_GAP = 120, FIRST_GAP = 30;

const MONDAY = '1970-01-05';
const num = v => (Number.isFinite(v) && v > 0 ? v : 0);

/** Prüft ein gespeichertes Ziel; Unbrauchbares wird zum Standardziel. */
export function cleanGoal(g) {
  if (!g || typeof g !== 'object' || !GOAL_CHOICES[g.kind] || !Number.isInteger(g.n) || g.n < 1 || g.n > 1000) return { ...DEFAULT_GOAL };
  return { kind: g.kind, n: g.n, at: num(g.at) };
}
/** Das zuletzt gewählte Ziel gewinnt; bei Gleichstand das lokale. */
export const mergeGoal = (a, b) => (num(b?.at) > num(a?.at) ? cleanGoal(b) : cleanGoal(a));

/** Sekunden, die eine Entscheidung zur aktiven Zeit beiträgt. prev und now in Millisekunden, prev null in einer neuen Sitzung. */
export function activeSeconds(prev, now) {
  const gap = (now - prev) / 1000;
  if (prev == null || !Number.isFinite(gap) || gap < 0) return FIRST_GAP;
  return Math.round(Math.min(gap, MAX_GAP));
}

/** Stand eines Tages gemessen am Ziel: Entscheidungen oder volle Minuten. */
export function dayValue(d, goal) {
  return goal.kind === 'min' ? Math.floor(num(d?.s) / 60) : num(d?.n);
}

/** Wochentag eines Kalendertags, 0 = Montag bis 6 = Sonntag. */
export const weekday = day => ((daysBetween(MONDAY, day) % 7) + 7) % 7;
/** Montag der Woche, in der der Tag liegt. */
export const weekStart = day => addDays(day, -weekday(day));

/**
 * Die letzten `weeks` Wochen bis einschließlich der laufenden, älteste zuerst. Je Tag Stand, Ziel erreicht,
 * heute und Zukunft; je Woche die Zahl der erreichten Tage.
 */
export function weekView(days, goal, now, weeks = 4) {
  const g = cleanGoal(goal), t = dayOf(now), mon = weekStart(t), out = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const start = addDays(mon, -7 * w), list = [];
    for (let i = 0; i < 7; i++) {
      const day = addDays(start, i), value = dayValue(days?.[day], g);
      list.push({ day, value, reached: value >= g.n, today: day === t, future: day > t });
    }
    out.push({ start, end: addDays(start, 6), reached: list.filter(d => d.reached).length, days: list });
  }
  return out;
}

/** Fortschritt heute: Stand, Ziel, erreicht. */
export function todayGoal(days, goal, now) {
  const g = cleanGoal(goal), value = dayValue(days?.[dayOf(now)], g);
  return { kind: g.kind, value, target: g.n, reached: value >= g.n };
}
