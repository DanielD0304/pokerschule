// Nach Fehlern weitermachen: Neuladen nach einem Deploy, aber nie im Kreis.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isLoadError, failedUrl, mayReload, RELOAD_KEY } from '../src/core/recover.js';

const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test('isLoadError erkennt fehlende nachgeladene Dateien in Chrome, Firefox und Safari', () => {
  for (const m of ['Failed to fetch dynamically imported module: https://x/assets/Lesson-a.js', 'error loading dynamically imported module: https://x/a.js', 'Importing a module script failed.', 'Unable to preload CSS for /assets/a.css'])
    assert.ok(isLoadError(new TypeError(m)), m);
  for (const e of [new TypeError("Cannot read properties of null (reading 'toFixed')"), new Error('Failed to fetch'), null, undefined]) assert.equal(isLoadError(e), false);
});

test('failedUrl liest die Adresse der fehlenden Datei aus der Meldung', () => {
  assert.equal(failedUrl(new TypeError('Failed to fetch dynamically imported module: https://x.app/assets/Lesson-a.js')), 'https://x.app/assets/Lesson-a.js');
  assert.deepEqual([failedUrl(new TypeError('Importing a module script failed.')), failedUrl(null)], [null, null]);
});

test('mayReload erlaubt einmal je Minute und nie ohne Speicher', () => {
  const s = memory(), t = 1_800_000_000_000;
  assert.deepEqual([mayReload(s, t), mayReload(s, t + 1000), mayReload(s, t + 59_999), mayReload(s, t + 60_000)], [true, false, false, true]);
  assert.equal(mayReload(null, t), false);
  assert.equal(mayReload({ getItem: () => null, setItem() { throw new Error('voll'); } }, t), false);
});

test('Das Startskript in index.html benutzt denselben Schlüssel', async () => {
  assert.ok((await readFile(new URL('../index.html', import.meta.url), 'utf8')).includes(`'${RELOAD_KEY}'`));
});

test('vercel.json: Browser merken sich fehlende Dateien unter /assets/ nicht', async () => {
  // Vercel schickt die Kopfzeile auch mit einem 404. Mit „immutable“ blieb die Seite nach einem Deploy am 22.12.2026 dauerhaft schwarz.
  const { headers } = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  const cc = headers.find(h => h.source.startsWith('/assets/')).headers.find(h => h.key === 'Cache-Control').value;
  assert.equal(cc, 'public, max-age=0, must-revalidate');
});
