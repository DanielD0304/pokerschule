import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  INTERVALS, ASAP, MAX_DONE, dayOf, addDays, daysBetween, dueText, itemKey, migrateItem, newItem,
  isDue, dueItems, laterItems, nextDue, stageCounts, answer, trimItems, trimDone,
} from '../src/core/schedule.js';

/** Führt fn mit einer anderen Zeitzone des Geräts aus (Node übernimmt process.env.TZ zur Laufzeit, auch unter Windows). */
function inZone(tz, fn) {
  const old = process.env.TZ;
  process.env.TZ = tz;
  try {
    assert.equal(new Intl.DateTimeFormat().resolvedOptions().timeZone, tz, 'Zeitzone ist aktiv');
    return fn();
  } finally { if (old === undefined) delete process.env.TZ; else process.env.TZ = old; }
}
const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min); // Ortszeit
const mistake = (made, box = 0, extra = {}) => ({ id: 1, spot: 'flop:f_ip', orig: 1, made: +made, last: 0, seen: 0, box, ...extra });

test('ein Fehler durchläuft 1, 3, 7 und 21 Tage und ist dann gemeistert', () => {
  assert.deepEqual(INTERVALS, [1, 3, 7, 21]);
  let it = newItem({ spot: 'flop:f_ip', orig: 1 }, 4, at(2026, 12, 22)), day = '2026-12-22';
  assert.equal(it.id, 4); assert.equal(it.made, +at(2026, 12, 22));
  for (const [box, gap] of INTERVALS.entries()) {
    assert.equal(it.box, box); assert.equal(it.due, addDays(day, gap));
    const before = new Date(`${addDays(it.due, -1)}T23:59:00`), now = new Date(`${it.due}T00:01:00`);
    assert.equal(isDue(it, before), false); assert.equal(isDue(it, now), true);
    const r = answer(it, true, now);
    assert.equal(r.early, false); assert.equal(r.mastered, box === 3);
    if (r.mastered) { assert.equal(r.item, null); return; }
    assert.equal(r.item.last, +now); assert.equal(r.item.seen, box + 1);
    day = it.due; it = r.item;
  }
  assert.fail('nicht gemeistert');
});

test('überfällig: Der nächste Abstand zählt ab dem Tag der Antwort', () => {
  const it = { ...mistake(at(2026, 11, 1), 1), due: '2026-11-04' };
  assert.equal(answer(it, true, at(2026, 12, 22)).item.due, '2026-12-29');
});

test('falsch: zurück auf Stufe 1, morgen fällig, auch vorzeitig und auf der letzten Stufe', () => {
  const now = at(2026, 12, 22);
  for (const due of ['2026-12-20', '2026-12-22', '2027-01-05']) {
    const r = answer({ ...mistake(at(2026, 12, 1), 3), due }, false, now);
    assert.equal(r.item.box, 0); assert.equal(r.item.due, '2026-12-23'); assert.equal(r.item.last, +now);
    assert.equal(r.mastered, false); assert.equal(r.early, due > '2026-12-22');
  }
});

test('vorzeitig und richtig: Stufe und Termin bleiben', () => {
  for (const box of [0, 1, 2, 3]) {
    const it = { ...mistake(at(2026, 12, 20), box, { last: 5 }), due: '2026-12-23' }, r = answer(it, true, at(2026, 12, 22, 23, 59));
    assert.deepEqual(r, { item: { ...it, seen: 1 }, mastered: false, early: true });
    assert.equal(it.seen, 0, 'Eingabe bleibt unverändert');
  }
});

test('Monats- und Jahreswechsel, Schaltjahr', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-12-22', 21), '2027-01-12');
  assert.equal(addDays('2026-04-30', 3), '2026-05-03');
  assert.equal(addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2028-02-22', 7), '2028-02-29');
  assert.equal(addDays('2028-02-29', 21), '2028-03-21');
  assert.equal(daysBetween('2026-12-30', '2027-01-02'), 3);
  assert.equal(daysBetween('2027-01-02', '2026-12-30'), -3);
});

test('Sommerzeit in Berlin: Fälligkeit wechselt um Mitternacht Ortszeit, kein Tag fehlt oder doppelt', () => {
  inZone('Europe/Berlin', () => {
    assert.equal((at(2026, 3, 30, 0) - at(2026, 3, 29, 0)) / 3600000, 23, '29. März hat 23 Stunden');
    assert.equal((at(2026, 10, 26, 0) - at(2026, 10, 25, 0)) / 3600000, 25, '25. Oktober hat 25 Stunden');
    // 24 Stunden nach 23:30 am Tag vor der Umstellung wäre schon der übernächste Tag
    assert.equal(dayOf(+at(2026, 3, 28, 23, 30) + 86400000), '2026-03-30');
    assert.equal(newItem({}, 1, at(2026, 3, 28, 23, 30)).due, '2026-03-29');
    // 24 Stunden nach 0:15 am Tag der Rückstellung wäre noch derselbe Tag
    assert.equal(dayOf(+at(2026, 10, 25, 0, 15) + 86400000), '2026-10-25');
    assert.equal(newItem({}, 1, at(2026, 10, 25, 0, 15)).due, '2026-10-26');
    for (const [y, m, d] of [[2026, 3, 28], [2026, 3, 29], [2026, 10, 24], [2026, 10, 25]]) for (const h of [0, 1, 2, 3, 12, 23]) {
      for (const [box, gap] of INTERVALS.entries()) {
        const it = migrateItem(mistake(at(y, m, d, h, 59), box));
        assert.equal(it.due, dayOf(at(y, m, d + gap)), `${y}-${m}-${d} ${h}:59 Stufe ${box + 1}`);
        assert.equal(isDue(it, at(y, m, d + gap - 1, 23, 59)), false);
        assert.equal(isDue(it, at(y, m, d + gap, 0, 0)), true);
      }
    }
  });
});

test('Zeitzonen westlich und östlich von UTC rechnen mit dem Ortstag', () => {
  const t = Date.UTC(2026, 11, 23, 3, 30); // 22.12. abends in Los Angeles, 23.12. in Berlin und Auckland
  for (const [tz, day] of [['America/Los_Angeles', '2026-12-22'], ['Europe/Berlin', '2026-12-23'], ['Pacific/Auckland', '2026-12-23']]) {
    inZone(tz, () => {
      assert.equal(dayOf(t), day);
      const it = newItem({}, 1, t);
      assert.equal(it.due, addDays(day, 1));
      assert.equal(dueText(it.due, t), `morgen, am ${tz.startsWith('America') ? 23 : 24}.12.`);
      assert.equal(answer({ ...it, due: day }, true, t).item.due, addDays(day, 3));
    });
  }
  // Ein in Los Angeles vergebener Termin bleibt in Berlin stehen
  const west = inZone('America/Los_Angeles', () => newItem({}, 1, t));
  inZone('Europe/Berlin', () => assert.equal(migrateItem(west).due, west.due));
});

test('Migration: Stufe bleibt, Termin aus last, sonst made; idempotent', () => {
  const made = at(2026, 12, 1), last = +at(2026, 12, 10, 23, 50);
  assert.equal(migrateItem(mistake(made)).due, '2026-12-02');
  assert.equal(migrateItem(mistake(made, 1, { last })).due, '2026-12-13');
  assert.equal(migrateItem(mistake(made, 2, { last })).due, '2026-12-17');
  for (const it of [mistake(made, 2, { last }), { id: 1, spot: 'x', box: 1 }, mistake(1e20), mistake(NaN, 'x', { last: 'gestern' }), mistake(-5, -1), mistake(made, 9), {}]) {
    const a = migrateItem(it);
    assert.deepEqual(migrateItem(a), a);
    assert.ok(a.box >= 0 && a.box <= 3); assert.match(a.due, /^\d{4}-\d\d-\d\d$/);
  }
});

test('Migration: unbrauchbare Zeiten sind sofort fällig, gültige Termine bleiben', () => {
  for (const made of [0, -1, NaN, 1e20, undefined, null, '5']) assert.equal(migrateItem({ made, last: 0 }).due, ASAP);
  assert.equal(isDue(migrateItem({}), at(2026, 12, 22)), true);
  assert.equal(migrateItem({ due: '2026-12-24' }).due, '2026-12-24');
  for (const due of ['2026-02-30', 'morgen', 5, null]) assert.equal(migrateItem({ due }).due, ASAP);
});

test('ein älterer Tab ändert Stufe und last ohne due: Der Termin wird neu berechnet', () => {
  const last = +at(2026, 12, 22), made = at(2026, 11, 1);
  assert.equal(migrateItem(mistake(made, 0, { last, due: '2027-01-08' })).due, '2026-12-23', 'dort falsch gelöst');
  assert.equal(migrateItem(mistake(made, 2, { last, due: '2026-12-20' })).due, '2026-12-29', 'dort überfällig richtig gelöst');
  for (const [box, due] of [[1, '2026-12-25'], [2, '2026-12-29'], [3, '2027-01-12']]) assert.equal(migrateItem(mistake(made, box, { last, due: '2026-12-22' })).due, due, 'dort genau am Fälligkeitstag richtig gelöst');
  for (const due of ['2026-12-28', '2026-12-29', '2026-12-30']) assert.equal(migrateItem(mistake(made, 2, { last, due })).due, due, 'ein Tag Spielraum für Zeitzonen');
});

test('Auswahl: älteste Fälligkeit zuerst, danach die nächsten Termine', () => {
  const now = at(2026, 12, 22), due = (id, day, box = 0) => ({ ...mistake(id, box), id, due: day });
  const items = [due(1, '2026-12-25'), due(2, '2026-12-22', 1), due(3, '2026-12-20', 2), due(4, '2026-12-23'), due(5, '2026-12-22')];
  assert.deepEqual(dueItems(items, now).map(i => i.id), [3, 5, 2]);
  assert.deepEqual(laterItems(items, now).map(i => i.id), [4, 1]);
  assert.equal(nextDue(items, now), '2026-12-23');
  assert.equal(nextDue([], now), null); assert.equal(nextDue([items[2]], now), null);
  assert.deepEqual(stageCounts(items), [3, 1, 1, 0]);
  assert.equal(isDue(due(6, '2027-01-12'), now), false, 'längster Abstand: noch nicht fällig');
  assert.equal(isDue(due(7, '2031-01-01'), now), true, 'Termin von einer falsch gestellten Uhr');
});

test('Termin als Text', () => {
  const now = at(2026, 12, 22, 23, 59);
  assert.equal(dueText('2026-12-20', now), 'heute'); assert.equal(dueText('2026-12-22', now), 'heute');
  assert.equal(dueText('2026-12-23', now), 'morgen, am 23.12.');
  assert.equal(dueText('2026-12-25', now), 'in 3 Tagen, am 25.12.');
  assert.equal(dueText('2027-01-02', now), 'in 11 Tagen, am 2.1.');
});

test('Grenzen: fortgeschrittene Fehler und älteste Gemeisterte fallen zuerst weg, unabhängig von der Reihenfolge', () => {
  const items = [mistake(1), mistake(2, 3), mistake(3, 1), mistake(4, 3), mistake(5)];
  assert.deepEqual(trimItems(items, 3).map(i => i.made), [1, 3, 5]);
  assert.deepEqual(trimItems(items, 4), trimItems([...items].reverse(), 4));
  assert.deepEqual(trimItems(items, 4).map(i => i.made), [1, 3, 4, 5]);
  const done = Array.from({ length: MAX_DONE + 5 }, (_, i) => ({ k: 'k' + i, at: i }));
  const t = trimDone([...done, { k: 'k9', at: 9999 }, null, 'x', { at: 3 }]);
  assert.equal(t.length, MAX_DONE); assert.deepEqual(t[0], { k: 'k9', at: 9999 });
  assert.equal(t.at(-1).at, 5, 'die ältesten sind weg');
  assert.deepEqual(trimDone(t), t); assert.deepEqual(trimDone(undefined), []);
  assert.equal(itemKey(mistake(7)), '7|flop:f_ip|1'); assert.equal(itemKey({}), '||');
});
