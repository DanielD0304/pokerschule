// Kennzahlen messen, ohne etwas neu zu lösen: Lösungsgüte je Stufe aus public/data und, falls ein Build
// in dist/ liegt, die Größe des Startdownloads (gzip). Verfahren und Annahmeregel: docs/EXPERIMENTS.md.
//
//   node scripts/measure.js            Tabelle
//   node scripts/measure.js --json     JSON
//   node scripts/measure.js --csv      Spalten daten bis start_kb von docs/experiments/log.csv
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = p => JSON.parse(readFileSync(join(root, p), 'utf8'));

// Lösungsgüte: so viel Prozent des Pots gewinnt ein perfekter Gegenspieler im Schnitt gegen die Strategie.
export function stats(rows) {
  const v = rows.map(r => r.expl).sort((a, b) => a - b);
  const n = v.length, mid = n >> 1;
  const median = n % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
  const wSum = rows.reduce((s, r) => s + (r.w ?? 1), 0);
  const weighted = rows.reduce((s, r) => s + r.expl * (r.w ?? 1), 0) / wSum;
  return { n, max: v[n - 1], median, weighted };
}

export function solverQuality() {
  return {
    flop: stats(read('public/data/flop/index.json').boards),
    turn: stats(read('public/data/turn/index.json').spots),
    river: stats(read('public/data/river-data.json').spots),
  };
}

// Stand der Solver-Daten: SHA-256 über alle Dateien in public/data (Pfad und Inhalt, sortiert), die ersten 12 Zeichen.
// Unabhängig vom Git-Commit; gleiche Daten ergeben denselben Wert.
export function dataHash(dir = join(root, 'public/data')) {
  const files = [];
  const walk = (d, rel) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(d, e.name), rel + e.name + '/');
      else files.push(rel + e.name);
    }
  };
  walk(dir, '');
  const h = createHash('sha256');
  for (const f of files.sort()) h.update(f + '\0').update(readFileSync(join(dir, f)).toString('utf8').replace(/\r\n/g, '\n'));
  return h.digest('hex').slice(0, 12);
}

// Startdownload: alles, was index.html direkt einbindet (JS und CSS), gzip-komprimiert.
export function startBundle() {
  const html = join(root, 'dist/index.html');
  if (!existsSync(html)) return null;
  const files = [...readFileSync(html, 'utf8').matchAll(/(?:src|href)="\/?(assets\/[^"]+\.(?:js|css))"/g)].map(m => m[1]);
  const kb = files.reduce((s, f) => s + gzipSync(readFileSync(join(root, 'dist', f)), { level: 9 }).length, 0) / 1024;
  return { files, gzipKB: +kb.toFixed(1) };
}

const r4 = x => +x.toFixed(4);

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const q = solverQuality(), b = startBundle(), daten = dataHash();
  const arg = process.argv[2];
  if (arg === '--json') {
    console.log(JSON.stringify({ daten, quality: q, startBundle: b }, null, 2));
  } else if (arg === '--csv') {
    console.log([daten].concat([q.flop.max, q.flop.median, q.turn.max, q.turn.median, q.turn.weighted, q.river.max, q.river.median]
      .map(r4)).concat(b ? b.gzipKB : '').join(','));
  } else {
    console.log(`Solver-Daten: ${daten}`);
    console.log('Lösungsgüte (% des Pots, den ein perfekter Gegner gewinnt; kleiner ist besser)');
    console.log('Stufe  | Spots | Maximum | Median | Mittel (nach Häufigkeit)');
    for (const [k, s] of Object.entries(q)) {
      console.log(`${k.padEnd(6)} | ${String(s.n).padStart(5)} | ${r4(s.max).toFixed(4).padStart(7)} | ${r4(s.median).toFixed(4).padStart(6)} | ${r4(s.weighted).toFixed(4)}`);
    }
    console.log(b ? `Startdownload: ${b.gzipKB} KB gzip (${b.files.join(', ')})` : 'Startdownload: kein Build in dist/, erst npm run build');
  }
}
