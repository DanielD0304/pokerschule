// Spielmodi und Import-Vorschau: Werte aus dem Speicherstand dürfen nie als HTML auf der Seite landen (Import einer fremden Datei).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { esc, logHTML } from '../src/modes/dom.js';
import { defaults, exportState, importState } from '../src/core/storage.js';
import { state, replaceState } from '../src/modes/store.js';
import { loadData, NEEDS } from '../src/modes/data.js';
import { mountArena } from '../src/modes/arena.js';
import { mountDuel } from '../src/modes/duel.js';
import { mountFlop } from '../src/modes/flop.js';
import { mountTurn } from '../src/modes/turn.js';
import { mountRiver } from '../src/modes/river.js';
import { mountBackup } from '../src/modes/backup.js';

const MODES = { arena: ['ar', mountArena], duel: ['du', mountDuel], flop: ['fl', mountFlop], turn: ['tu', mountTurn], river: ['rv', mountRiver] };
const evil = f => `<img src=x onerror=${f}>"'`, shown = f => `&lt;img src=x onerror=${f}&gt;&quot;&#39;`;

/** Genug DOM für die Modi: Jede id liefert ein Element, das alles mitschreibt, was über innerHTML gesetzt wird. */
let html = [], els = new Map();
function element() {
  let inner = '';
  return { value: '', textContent: '', hidden: false, focus() {}, querySelectorAll: () => [], get innerHTML() { return inner; }, set innerHTML(v) { inner = String(v); html.push(inner); } };
}
const $ = id => { if (!els.has(id)) els.set(id, element()); return els.get(id); };
const old = { document: globalThis.document, fetch: globalThis.fetch };
before(async () => {
  globalThis.document = { getElementById: $, querySelectorAll: () => [] };
  globalThis.fetch = async url => ({ ok: true, json: async () => JSON.parse(await readFile(new URL('../public' + url, import.meta.url), 'utf8')) });
  await loadData(Object.values(NEEDS).flat());
});
after(() => { Object.assign(globalThis, old); });

/** Exportdatei, in der jedes angezeigte Feld der Spielmodi HTML enthält. */
function evilFile() {
  const s = defaults();
  for (const m of Object.keys(MODES)) {
    Object.assign(s[m], { n: evil('n'), hands: evil('hands'), rating: evil('rating'), hist: [evil('hist'), evil('hist')], accSum: evil('acc'), accN: evil('acc'), ev: evil('ev'), cls: { best: evil('cls') },
      log: [{ pos: evil('pos'), S: evil('S'), lab: evil('lab'), seq: evil('seq'), q: null, note: evil('note') }, { pos: 'SB', lab: 'AKs', act: evil('act'), q: 'best' }] });
  }
  Object.assign(s.arena, { m: evil('m'), mw: evil('mw'), real: evil('real') });
  s.match = { start: evil('start'), style: 'nash', me: 10, bot: 10, n: evil('mn'), sbMe: false };
  return exportState(s);
}

test('esc maskiert alle Zeichen, die HTML oder ein Attribut öffnen können', () => {
  assert.equal(esc(`<img src=x onerror="a('b')">&`), '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
  assert.deepEqual([esc('Raise auf 2,5 · A♠'), esc(null), esc(undefined), esc(0)], ['Raise auf 2,5 · A♠', '', '', '0']);
});

test('Verlauf: normale Einträge sehen aus wie bisher', () => {
  const out = logHTML([{ pos: 'SB', S: '10', lab: 'A♠ K♥', act: 'All-in', q: 'best' }, { pos: 'BB', lab: '72o', act: '–', q: null, note: 'Bot foldet' }]);
  for (const part of ['<span class="m">SB 10</span><b>A♠ K♥</b>', '>All-in</span>', 'class="badge"', '<span class="muted">Bot foldet</span>']) assert.ok(out.includes(part), part);
});

for (const [mode, [id, mount]] of Object.entries(MODES)) {
  test(`Import mit eingeschleustem HTML: ${mode} zeigt es als Text`, async () => {
    html = []; els = new Map();
    // normalize() verwirft Texte in Zahlenfeldern schon beim Import. Die Anzeige muss auch ohne diese erste Sicherung dicht sein.
    const raw = JSON.parse(evilFile()).data;
    replaceState({ ...importState(evilFile()), [mode]: raw[mode] });
    mount();
    for (let i = 0; i < 200 && /^($|<p role="status">Lade)/.test($(id + '-table').innerHTML); i++) await new Promise(r => setTimeout(r, 10)); // Flop und Turn laden erst ein Board
    assert.ok(state[mode].log.length >= 2); // foldet der Bot sofort, steht schon eine dritte Hand darin
    const all = html.join('\n');
    for (const f of ['pos', 'S', 'lab', 'seq', 'note', 'act', 'n', 'hands', 'cls', ...(mode === 'arena' ? ['mw', 'start'] : [])]) assert.ok(all.includes(shown(f)), f + ' kommt vor und ist maskiert');
    assert.doesNotMatch(all, /<img/);
  });
}

test('Import-Vorschau zeigt schon vor der Bestätigung kein HTML aus der Datei', () => {
  html = []; els = new Map(); mountBackup();
  $('bk-area').value = evilFile(); $('bk-load').onclick();
  assert.match($('bk-msg').innerHTML, /Die Datei enthält 0 gespielte Hände/);
  assert.doesNotMatch(html.join('\n'), /<img/);
  const good = defaults(); good.arena.hands = 2; good.flop.hands = 3; good.lessons = { 'range-vorteil': { read: true } };
  $('bk-area').value = exportState(good); $('bk-load').onclick();
  assert.match($('bk-msg').innerHTML, /Die Datei enthält 5 gespielte Hände und 0 offene Fehler, dazu Fortschritt in einer Lektion/);
});
