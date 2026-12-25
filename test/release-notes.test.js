import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkVersion, parseQuality, parseStart, qualityDiffs, releaseNotes } from '../scripts/release-notes.js';
import { solverQuality, dataHash } from '../scripts/measure.js';

const HASH = '0123456789ab';
const QUALITY = {
  flop: { n: 60, max: .007, median: .002, weighted: .00224 },
  turn: { n: 60, max: .272, median: .1765, weighted: .1727 },
  river: { n: 24, max: .074, median: .0285, weighted: .0308 },
};
const MD = `# Baseline

## Lösungsgüte (Kennzahl)

Befehl: \`npm run measure\` · Stand: 24.12.2026, Commit \`abc1234\` (main),
Solver-Daten \`${HASH}\`

| Stufe | Spots | Maximum | Median | Mittel | Grenze im Test |
|---|---|---|---|---|---|
| Flop | 60 | 0,0070 % | 0,0020 % | 0,0022 % | < 0,05 % |
| Turn | 60 | 0,2720 % | 0,1765 % | 0,1727 % | ≤ 0,3 % |
| River | 24 | 0,0740 % | 0,0285 % | 0,0308 % | ≤ 0,1 % |

## Startdownload

| Stand | Einstieg JS + CSS, gzip | Anlass |
|---|---|---|
| 24.12.2026, Commit \`abc1234\` (main) | 160,2 KB | neu |
| 12.12.2026, Commit \`89a9c27\` | 126,6 KB | alt |

## Tests

| Größe | Wert |
|---|---|
| Tests | 1 |
`;
const run = (over = {}) => releaseNotes({ md: MD, quality: QUALITY, daten: HASH, ...over });
const without = (from, to) => MD.slice(0, MD.indexOf(from)) + MD.slice(MD.indexOf(to));

test('Release-Notes: Kennzahlen je Stufe mit Stand und Commit, neuester Startdownload', () => {
  const { text, warnings } = run();
  assert.match(text, /^## Kennzahlen\n/);
  assert.ok(text.includes('| Stufe | Spots | Maximum | Median | Mittel |\n|---|---|---|---|---|\n| Flop | 60 | 0,0070 % | 0,0020 % | 0,0022 % |\n| Turn | 60 | 0,2720 % | 0,1765 % | 0,1727 % |\n| River | 24 | 0,0740 % | 0,0285 % | 0,0308 % |\n'));
  assert.ok(text.includes(`Stand: 24.12.2026, Commit \`abc1234\`, Solver-Daten \`${HASH}\``));
  assert.ok(text.includes('160,2 KB') && !text.includes('126,6'), 'nur die oberste Zeile');
  assert.deepEqual(warnings, []);
  assert.equal(run({ md: MD.replace(/\n/g, '\r\n') }).text, text, 'auch mit Windows-Zeilenenden');
});

// Nur Lesbarkeit, keine festen Werte und kein Abgleich mit den Daten: Bei einem Solver-Experiment müssen die Tests
// grün sein, bevor BASELINE.md nachgezogen wird (docs/EXPERIMENTS.md). Den Abgleich macht das Skript beim Release.
test('Release-Notes: docs/BASELINE.md ist lesbar', () => {
  const md = readFileSync(new URL('../docs/BASELINE.md', import.meta.url), 'utf8');
  const q = parseQuality(md), start = parseStart(md);
  for (const s of Object.values(q.stages)) assert.ok(s.n > 0 && s.median > 0 && s.max >= s.median && s.max >= s.weighted);
  assert.match(start.stand, /\d{1,2}\.\d{1,2}\.\d{4}/);
  assert.ok(start.kb > 0);
});

test('Release-Notes: fehlende oder unlesbare Tabellen brechen ab', () => {
  assert.throws(() => run({ md: '' }), /Abschnitt „Lösungsgüte“ fehlt/);
  assert.throws(() => run({ md: without('| Stufe', '## Startdownload') }), /Tabelle im Abschnitt „Lösungsgüte“ fehlt/);
  assert.throws(() => run({ md: without('## Startdownload', '## Tests') }), /Abschnitt „Startdownload“ fehlt/);
  assert.throws(() => run({ md: without('| Stand', '## Tests') }), /Tabelle im Abschnitt „Startdownload“ fehlt/, 'nicht die Tabelle des nächsten Abschnitts');
  assert.throws(() => run({ md: without('| 24.12.2026', '\n## Tests') }), /„Startdownload“ hat keine Zeilen/);
  assert.throws(() => run({ md: without('| River', '\n## Startdownload') }), /Zeile „River“/);
  assert.throws(() => run({ md: MD.replace('0,1765 %', 'folgt') }), /Turn, Median nicht lesbar \(„folgt“\)/);
  assert.throws(() => run({ md: MD.replace('| Median |', '| Mitte |') }), /Flop, Median nicht lesbar \(„Spalte fehlt“\)/);
  assert.throws(() => run({ md: MD.replace('160,2 KB', '?') }), /Startdownload, oberste Zeile nicht lesbar/);
  assert.throws(() => run({ md: MD.replace('Commit `abc1234` (main),\n', '') }), /Commit zur Lösungsgüte fehlt/);
});

test('Release-Notes: veraltete Lösungsgüte bricht ab und nennt jede Abweichung', () => {
  const quality = { ...QUALITY, turn: { ...QUALITY.turn, max: .2731 }, river: { ...QUALITY.river, n: 25 } };
  assert.throws(() => run({ quality }), e => /Turn, Maximum: Doku 0,2720 %, aktuell 0,2731 %/.test(e.message)
    && /River, Spots: Doku 24, aktuell 25/.test(e.message) && !/Flop/.test(e.message));
  assert.throws(() => run({ daten: 'ffffffffffff' }), /Solver-Daten: Doku 0123456789ab, aktuell ffffffffffff/);
});

test('Release-Notes: Rundung von npm run measure ist keine Abweichung, zwei Einheiten der letzten Stelle schon', () => {
  const now = solverQuality(), daten = dataHash(), round = x => +x.toFixed(4);
  const base = { daten, stages: Object.fromEntries(Object.entries(now).map(([k, s]) => [k, { n: s.n, max: round(s.max), median: round(s.median), weighted: round(s.weighted) }])) };
  assert.deepEqual(qualityDiffs(base, now, daten), []);
  for (const k of Object.keys(now)) for (const v of ['max', 'median', 'weighted']) {
    const off = structuredClone(base);
    off.stages[k][v] += .0002;
    assert.equal(qualityDiffs(off, now, daten).length, 1, `${k}, ${v}`);
  }
});

test('Release-Notes: abweichender Startdownload im Build warnt nur', () => {
  assert.deepEqual(run({ bundle: { gzipKB: 160.2 } }).warnings, []);
  const { text, warnings } = run({ bundle: { gzipKB: 160.3 } });
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /160,2 KB, Build in dist\/ 160,3 KB/);
  assert.equal(text, run().text);
});

test('Release-Notes: Version im Format vX.Y.Z und gleich package.json', () => {
  assert.doesNotThrow(() => checkVersion('v0.1.0', '0.1.0'));
  for (const bad of ['0.1.0', 'v0.1', 'v0.1.0-rc1', 'v00.1.0', 'V0.1.0', 'v0.1.0 ', '']) assert.throws(() => checkVersion(bad, '0.1.0'), /Format vX\.Y\.Z/, bad);
  assert.throws(() => checkVersion('v0.1.0', '1.0.0'), /package\.json steht auf 1\.0\.0[\s\S]*npm version 0\.1\.0 --no-git-tag-version/);
});

test('Release-Notes: Aufruf mit falscher Version endet mit Fehlercode und ohne Ausgabe', () => {
  const cli = tag => spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/release-notes.js', import.meta.url)), tag], { encoding: 'utf8' });
  for (const [tag, msg] of [['0.1.0', /Format vX\.Y\.Z/], ['v999.0.0', /npm version 999\.0\.0/]]) {
    const r = cli(tag);
    assert.equal(r.status, 1); assert.equal(r.stdout, ''); assert.match(r.stderr, msg);
  }
});
