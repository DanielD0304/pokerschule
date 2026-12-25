// Kennzahlen für die Release-Notes: liest docs/BASELINE.md und gibt Lösungsgüte je Stufe und den neuesten
// Startdownload als Markdown aus. Bricht ab, wenn die Zahlen nicht lesbar sind oder nicht zu den aktuellen
// Solver-Daten passen. Ablauf: CLAUDE.md, „Milestone abschließen“.
//
//   node scripts/release-notes.js                     Notes ausgeben
//   node scripts/release-notes.js v0.1.0              dazu Version prüfen (Format, package.json)
//   node scripts/release-notes.js v0.1.0 notes.md     statt der Ausgabe in eine Datei schreiben (UTF-8)
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { solverQuality, dataHash, startBundle } from './measure.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const STAGES = { flop: 'Flop', turn: 'Turn', river: 'River' };
const VALUES = { max: 'Maximum', median: 'Median', weighted: 'Mittel' };

const de = (x, digits) => x.toFixed(digits).replace('.', ',');
const pct = x => `${de(x, 4)} %`;
const kb = x => `${de(x, 1)} KB`;
const fail = msg => { throw new Error(`docs/BASELINE.md: ${msg}`); };

/** Erste Tabelle im Abschnitt „## title“: Text davor und Zeilen als { Spalte: Zelle }. */
function firstTable(md, title) {
  const lines = md.split(/\r?\n/);
  const start = lines.findIndex(l => l.startsWith(`## ${title}`));
  if (start < 0) fail(`Abschnitt „${title}“ fehlt.`);
  const next = lines.findIndex((l, i) => i > start && l.startsWith('## '));
  const part = lines.slice(start + 1, next < 0 ? undefined : next);
  const head = part.findIndex((l, i) => l.startsWith('|') && /^\|[\s:|-]+\|\s*$/.test(part[i + 1] ?? ''));
  if (head < 0) fail(`Tabelle im Abschnitt „${title}“ fehlt.`);
  const cells = l => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim());
  const names = cells(part[head]), rows = [];
  for (let i = head + 2; part[i]?.startsWith('|'); i++) rows.push(Object.fromEntries(cells(part[i]).map((c, k) => [names[k], c])));
  if (!rows.length) fail(`Tabelle im Abschnitt „${title}“ hat keine Zeilen.`);
  return { before: part.slice(0, head).join(' '), names, rows };
}

function number(cell, unit, where) {
  const m = new RegExp(`^(\\d+(?:,\\d+)?)\\s*${unit}`).exec(cell ?? '');
  if (!m) fail(`${where} nicht lesbar („${cell ?? 'Spalte fehlt'}“).`);
  return Number(m[1].replace(',', '.'));
}

/** Lösungsgüte je Stufe mit Datum, Commit und Stand der Solver-Daten. Neue Zeilen stehen oben, die erste je Stufe zählt. */
export function parseQuality(md) {
  const { before, rows } = firstTable(md, 'Lösungsgüte');
  const find = (re, what) => re.exec(before)?.[1] ?? fail(`${what} zur Lösungsgüte fehlt („Stand: …, Commit …, Solver-Daten …“).`);
  const out = {
    date: find(/Stand:\s*(\d{1,2}\.\d{1,2}\.\d{4})/, 'Datum'),
    commit: find(/Commit\s+`([0-9a-f]{7,40})`/, 'Commit'),
    daten: find(/Solver-Daten\s+`([0-9a-f]{12})`/, 'Stand der Solver-Daten'),
    stages: {},
  };
  for (const [key, name] of Object.entries(STAGES)) {
    const row = rows.find(r => r.Stufe === name) ?? fail(`Zeile „${name}“ in der Tabelle „Lösungsgüte“ fehlt.`);
    out.stages[key] = { n: number(row.Spots, '$', `${name}, Spots`) };
    for (const [k, col] of Object.entries(VALUES)) out.stages[key][k] = number(row[col], '%', `${name}, ${col}`);
  }
  return out;
}

/** Neuester Startdownload: oberste Zeile der Tabelle. */
export function parseStart(md) {
  const { names, rows } = firstTable(md, 'Startdownload');
  const stand = rows[0].Stand || fail('Stand in der obersten Zeile von „Startdownload“ fehlt.');
  return { stand, kb: number(rows[0][names.find(n => n.includes('gzip'))], 'KB', 'Startdownload, oberste Zeile') };
}

/** Abweichungen der Lösungsgüte von den aktuellen Daten. Erlaubt ist nur die Rundung von `npm run measure` (4 Stellen). */
export function qualityDiffs(base, quality, daten) {
  const out = [];
  if (base.daten !== daten) out.push(`Solver-Daten: Doku ${base.daten}, aktuell ${daten}`);
  for (const [key, name] of Object.entries(STAGES)) {
    const doc = base.stages[key], now = quality[key];
    if (doc.n !== now.n) out.push(`${name}, Spots: Doku ${doc.n}, aktuell ${now.n}`);
    for (const [k, col] of Object.entries(VALUES)) {
      if (Math.abs(doc[k] - now[k]) > .00005 + 1e-9) out.push(`${name}, ${col}: Doku ${pct(doc[k])}, aktuell ${pct(now[k])}`);
    }
  }
  return out;
}

/** Tag-Name prüfen: Format vX.Y.Z und gleiche Version in package.json. */
export function checkVersion(tag, pkgVersion) {
  if (!/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag)) throw new Error(`Version „${tag}“ hat nicht das Format vX.Y.Z, zum Beispiel v0.1.0.`);
  const version = tag.slice(1);
  if (pkgVersion !== version) {
    throw new Error(`package.json steht auf ${pkgVersion}, das Release auf ${version}. Im Abschluss-PR angleichen:\n  npm version ${version} --no-git-tag-version`);
  }
}

// Absätze stehen bewusst in einer Zeile: GitHub macht in Releases aus jedem Umbruch einen Zeilenwechsel.
export function formatNotes(q, start) {
  return [
    '## Kennzahlen',
    '',
    'Lösungsgüte: so viel Prozent des Pots gewinnt ein perfekter Gegner im Schnitt gegen die Strategie, im Rahmen des jeweiligen Modells. Kleiner ist besser. „Mittel“ ist nach der Häufigkeit der Boards gewichtet.',
    '',
    `| Stufe | Spots | ${Object.values(VALUES).join(' | ')} |`,
    '|---|---|---|---|---|',
    ...Object.entries(STAGES).map(([key, name]) => `| ${name} | ${q.stages[key].n} | ${Object.keys(VALUES).map(k => pct(q.stages[key][k])).join(' | ')} |`),
    '',
    `Stand: ${q.date}, Commit \`${q.commit}\`, Solver-Daten \`${q.daten}\`, Befehl \`npm run measure\`.`,
    '',
    `Startdownload (JS und CSS des Einstiegs, gzip): ${kb(start.kb)}, Grenze 500 KB. Stand: ${start.stand}, Befehle \`npm run build\` und \`npm run measure\`.`,
    '',
    'Frühere Werte und Messverfahren: `docs/BASELINE.md`, `docs/EXPERIMENTS.md`.',
    '',
  ].join('\n');
}

/** Alles zusammen: { text, warnings }, bei jedem Problem ein Fehler. bundle ist null, wenn kein Build in dist/ liegt. */
export function releaseNotes({ md, quality, daten, bundle = null }) {
  const q = parseQuality(md), start = parseStart(md), diffs = qualityDiffs(q, quality, daten);
  if (diffs.length) fail(`Lösungsgüte passt nicht zu den aktuellen Daten, erst neu messen (npm run measure) und eintragen.\n  ${diffs.join('\n  ')}`);
  const warnings = [];
  if (bundle && Math.abs(bundle.gzipKB - start.kb) > .05 + 1e-9) {
    warnings.push(`Startdownload in docs/BASELINE.md ${kb(start.kb)}, Build in dist/ ${kb(bundle.gzipKB)}. Ist der Build aktuell, neue Zeile eintragen.`);
  }
  return { text: formatNotes(q, start), warnings };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const [tag, file, ...rest] = process.argv.slice(2);
    if (rest.length) throw new Error('Aufruf: npm run release:notes -- [vX.Y.Z] [Datei]');
    if (tag !== undefined) checkVersion(tag, JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version);
    const { text, warnings } = releaseNotes({
      md: readFileSync(join(root, 'docs/BASELINE.md'), 'utf8'), quality: solverQuality(), daten: dataHash(), bundle: startBundle(),
    });
    for (const w of warnings) console.error(`Warnung: ${w}`);
    if (file) { writeFileSync(file, text); console.log(`Kennzahlen für ${tag} in ${file} geschrieben.`); }
    else process.stdout.write(text);
  } catch (e) {
    console.error(`Keine Release-Notes: ${e.message}`);
    process.exitCode = 1;
  }
}
