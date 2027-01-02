// Tagesziel und Wochenübersicht. Die Zeitzone ist fest, damit die Zeitumstellung in jedem Lauf dieselbe ist.
process.env.TZ = 'Europe/Berlin';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { GOAL_CHOICES, DEFAULT_GOAL, MAX_GAP, FIRST_GAP, cleanGoal, mergeGoal, activeSeconds, dayValue, weekday, weekStart, weekView, todayGoal } = await import('../src/core/goal.js');
const { defaults, normalize, importState, exportState } = await import('../src/core/storage.js');
const { merge } = await import('../src/core/sync.js');

test('Zeitzone ist gesetzt (Sommerzeit in Berlin)', () => {
  assert.equal(new Date(2027, 6, 1).getTimezoneOffset(), -120);
  assert.equal(new Date(2027, 0, 1).getTimezoneOffset(), -60);
});

test('cleanGoal nimmt gültige Ziele und ersetzt alles andere durch das Standardziel', () => {
  assert.deepEqual(cleanGoal({ kind: 'min', n: 10, at: 5 }), { kind: 'min', n: 10, at: 5 });
  assert.deepEqual(cleanGoal({ kind: 'dec', n: 50 }), { kind: 'dec', n: 50, at: 0 });
  for (const bad of [null, undefined, 'x', [], {}, { kind: 'stunden', n: 2 }, { kind: 'dec', n: 0 }, { kind: 'dec', n: 2.5 }, { kind: 'dec', n: '20' }, { kind: 'min', n: 5000 }]) {
    assert.deepEqual(cleanGoal(bad), DEFAULT_GOAL, JSON.stringify(bad));
  }
  assert.equal(cleanGoal({ kind: 'dec', n: 20, at: -3 }).at, 0);
  assert.equal(cleanGoal({ kind: 'dec', n: 20, at: 'x' }).at, 0);
  assert.ok(GOAL_CHOICES.dec.includes(DEFAULT_GOAL.n));
});

test('mergeGoal: das zuletzt gewählte Ziel gewinnt, bei Gleichstand das lokale', () => {
  const a = { kind: 'dec', n: 50, at: 100 }, b = { kind: 'min', n: 10, at: 200 };
  assert.deepEqual(mergeGoal(a, b), b);
  assert.deepEqual(mergeGoal(b, a), b);
  assert.deepEqual(mergeGoal({ ...a, at: 200 }, b), { ...a, at: 200 });
  assert.deepEqual(mergeGoal(undefined, undefined), DEFAULT_GOAL);
});

test('activeSeconds: Abstand zur vorigen Entscheidung, höchstens MAX_GAP, neue Sitzung FIRST_GAP', () => {
  assert.equal(activeSeconds(null, 1000), FIRST_GAP);
  assert.equal(activeSeconds(0, 12_400), 12);
  assert.equal(activeSeconds(0, 3_600_000), MAX_GAP);
  assert.equal(activeSeconds(5000, 1000), FIRST_GAP, 'zurückgestellte Uhr');
});

test('dayValue zählt Entscheidungen oder volle Minuten; kaputte Werte zählen 0', () => {
  const dec = { kind: 'dec', n: 20 }, min = { kind: 'min', n: 10 };
  assert.equal(dayValue({ n: 7, ok: 3, s: 119 }, dec), 7);
  assert.equal(dayValue({ n: 7, ok: 3, s: 119 }, min), 1);
  assert.equal(dayValue({ n: 7 }, min), 0, 'Tage vor dem Tagesziel haben keine Sekunden');
  assert.equal(dayValue(undefined, dec), 0);
  assert.equal(dayValue({ n: 'viel', s: -60 }, dec), 0);
  assert.equal(dayValue({ n: 'viel', s: -60 }, min), 0);
});

test('Wochen beginnen am Montag, auch über Jahres- und Monatsgrenzen', () => {
  assert.equal(weekday('1970-01-05'), 0);
  assert.equal(weekday('1970-01-01'), 3, 'Donnerstag vor dem Bezugsmontag');
  assert.equal(weekday('2027-01-03'), 6, 'Sonntag');
  assert.equal(weekStart('2027-01-03'), '2026-12-28');
  assert.equal(weekStart('2027-01-04'), '2027-01-04');
  assert.equal(weekStart('2028-03-01'), '2028-02-28', 'Schaltjahr');
});

test('weekView über den Jahreswechsel: vier Wochen, Montag bis Sonntag, heute und Zukunft markiert', () => {
  const days = { '2026-12-31': { n: 25, ok: 20 }, '2027-01-01': { n: 19, ok: 19 }, '2026-12-07': { n: 30, ok: 1 }, '2026-12-06': { n: 99, ok: 1 } };
  const v = weekView(days, { kind: 'dec', n: 20 }, new Date(2027, 0, 1, 23, 59));
  assert.equal(v.length, 4);
  assert.deepEqual(v.map(w => w.start), ['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28']);
  assert.equal(v[3].end, '2027-01-03');
  const last = v[3].days;
  assert.deepEqual(last.map(d => d.day), ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  assert.deepEqual(last.map(d => d.reached), [false, false, false, true, false, false, false]);
  assert.deepEqual(last.map(d => d.today), [false, false, false, false, true, false, false]);
  assert.deepEqual(last.map(d => d.future), [false, false, false, false, false, true, true]);
  assert.equal(v[3].reached, 1);
  assert.equal(v[0].reached, 1, 'der 6.12. gehört nicht mehr dazu');
  assert.equal(v[3].days[4].value, 19);
});

test('weekView über die Sommerzeit: kein Tag fehlt oder kommt doppelt', () => {
  // In Berlin hat Sonntag, 28.3.2027, nur 23 Stunden.
  const days = { '2027-03-28': { n: 5, s: 600 }, '2027-03-29': { n: 1, s: 1200 } };
  for (const now of [new Date(2027, 2, 28, 0, 30), new Date(2027, 2, 28, 3, 30), new Date(2027, 2, 28, 23, 59)]) {
    const [w] = weekView(days, { kind: 'min', n: 10 }, now, 1);
    assert.deepEqual(w.days.map(d => d.day), ['2027-03-22', '2027-03-23', '2027-03-24', '2027-03-25', '2027-03-26', '2027-03-27', '2027-03-28']);
    assert.equal(w.days[6].today, true);
    assert.equal(w.reached, 1);
  }
  const [next] = weekView(days, { kind: 'min', n: 10 }, new Date(2027, 2, 29, 0, 10), 1);
  assert.equal(next.start, '2027-03-29', 'kurz nach Mitternacht am Montag beginnt die neue Woche');
  assert.equal(next.days[0].value, 20);
});

test('weekView über die Winterzeit: Sonntag mit 25 Stunden bleibt ein Tag', () => {
  const days = { '2027-10-31': { n: 20 }, '2027-11-01': { n: 20 } };
  const v = weekView(days, { kind: 'dec', n: 20 }, new Date(2027, 10, 1, 0, 5), 2);
  assert.deepEqual(v.map(w => w.start), ['2027-10-25', '2027-11-01']);
  assert.equal(v[0].days[6].day, '2027-10-31');
  assert.deepEqual(v.map(w => w.reached), [1, 1]);
  const late = weekView(days, { kind: 'dec', n: 20 }, new Date(2027, 9, 31, 23, 30), 1)[0];
  assert.equal(late.start, '2027-10-25');
  assert.equal(late.days[6].today, true);
});

test('weekView nimmt ein kaputtes Ziel als Standardziel', () => {
  const [w] = weekView({ '2027-01-01': { n: 20 } }, 'kaputt', new Date(2027, 0, 1, 12), 1);
  assert.equal(w.reached, 1);
  assert.equal(weekView(undefined, DEFAULT_GOAL, new Date(2027, 0, 1))[0].reached, 0);
});

test('todayGoal: Stand, Ziel und erreicht für heute', () => {
  const days = { '2027-01-02': { n: 3, s: 330 } };
  assert.deepEqual(todayGoal(days, { kind: 'min', n: 5 }, new Date(2027, 0, 2, 9)), { kind: 'min', value: 5, target: 5, reached: true });
  assert.deepEqual(todayGoal(days, { kind: 'dec', n: 10 }, new Date(2027, 0, 2, 9)), { kind: 'dec', value: 3, target: 10, reached: false });
  assert.equal(todayGoal(days, { kind: 'dec', n: 10 }, new Date(2027, 0, 3, 0, 1)).value, 0, 'neuer Tag');
});

test('Speicherstand: Tagesziel hat einen Standard, alte Stände ohne Feld bekommen ihn, kaputte werden ersetzt', () => {
  assert.deepEqual(defaults().goal, DEFAULT_GOAL);
  const old = defaults(); delete old.goal;
  assert.deepEqual(normalize(old).goal, DEFAULT_GOAL);
  assert.deepEqual(normalize({ ...defaults(), goal: { kind: 'min', n: 'x' } }).goal, DEFAULT_GOAL);
  const s = defaults(); s.goal = { kind: 'min', n: 20, at: 7 };
  assert.deepEqual(normalize(s).goal, s.goal);
  assert.deepEqual(importState(exportState(s)).goal, s.goal, 'Export und Import behalten das Ziel');
});

test('Zusammenführen: das neuere Tagesziel gewinnt, Sekunden gehen mit dem Tag', () => {
  const a = defaults(), b = defaults();
  a.goal = { kind: 'dec', n: 50, at: 100 }; b.goal = { kind: 'min', n: 10, at: 200 };
  a.dash.days['2027-01-01'] = { n: 3, ok: 1, s: 90 }; b.dash.days['2027-01-01'] = { n: 8, ok: 5, s: 400 };
  const m = merge(a, b);
  assert.deepEqual(m.goal, b.goal);
  assert.deepEqual(m.dash.days['2027-01-01'], { n: 8, ok: 5, s: 400 });
  const old = defaults(); delete old.goal;
  assert.deepEqual(merge(a, old).goal, a.goal, 'ein Stand ohne Ziel (ältere App) nimmt das gewählte nicht weg');
});

test('Zusammenführen: ein Tag ohne Sekunden (ältere App) nimmt die aktive Zeit des anderen Geräts nicht weg', () => {
  const a = defaults(), b = defaults();
  a.dash.days['2027-01-01'] = { n: 3, ok: 1, s: 400 }; b.dash.days['2027-01-01'] = { n: 8, ok: 5 };
  assert.deepEqual(merge(a, b).dash.days['2027-01-01'], { n: 8, ok: 5, s: 400 });
  assert.deepEqual(merge(b, a).dash.days['2027-01-01'], { n: 8, ok: 5, s: 400 });
  b.dash.days['2027-01-02'] = { n: 2, ok: 2 };
  assert.deepEqual(merge(a, b).dash.days['2027-01-02'], { n: 2, ok: 2 }, 'ohne Sekunden auf beiden Seiten kein s');
});
