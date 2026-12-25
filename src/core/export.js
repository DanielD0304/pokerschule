// Datenexport des Kontos (/konto): sammelt alles, was auf dem Server zu einer Person gespeichert ist, für eine JSON-Datei.
// Felder heißen wie die Tabellen (profile = profiles). Was bewusst fehlt, steht mit Grund in OMITTED und damit in der Datei.
// Verzeichnis je Tabelle: docs/DETAILS.md, Abschnitt „Datenschutz“; geprüft in test/datenschutz.test.js.

/** Steht unter `omitted` in jeder Datei, unabhängig davon, ob es im Einzelfall solche Daten gibt. */
export const OMITTED = [
  'Der Spielzustand laufender Matches (match_secrets): Er enthält die Karten des Gegners und das Deck. Nach dem Match steht beides in der Analyse.',
  'Meldungen anderer Spieler über dich (reports): Schon ihre Zahl könnte verraten, wer gemeldet hat.',
  'Interne Notizen des Betreibers zu einer Fair-Play-Prüfung (fair_play).',
  'Technische Daten deiner Anmeldungen bei Supabase, zum Beispiel IP-Adresse und Browserkennung.',
  'Nutzer-ids von Gegnern, Freunden und Gruppenmitgliedern.',
];

const check = ({ data, error }) => { if (error) throw error; return data; };
/** Alle Zeilen einer Abfrage, seitenweise. query() muss eindeutig sortieren, sonst fehlen Zeilen an den Seitengrenzen. */
async function all(query, size = 1000) {
  const rows = [];
  for (let from = 0; ; from += size) {
    const page = check(await query().range(from, from + size - 1));
    rows.push(...page); if (page.length < size) return rows;
  }
}

/** Inhalt der Exportdatei. sb: angemeldeter Supabase-Client, user: { id, email }. */
export async function accountExport(sb, user, now = new Date()) {
  const profile = check(await sb.from('profiles').select('*').eq('id', user.id).maybeSingle());
  const progress = check(await sb.from('progress').select('*').eq('user_id', user.id).maybeSingle());
  const decisions = await all(() => sb.from('decisions').select('id, mode, spot, grade, ev_loss, made_at, created_at').eq('user_id', user.id).order('made_at').order('id'));
  // Matches mit Analyse sind groß, deshalb kleine Seiten
  const matches = await all(() => sb.from('matches').select('id, format, players, names, status, record, created_at, finished_at').contains('players', [user.id]).order('created_at').order('id'), 50);
  const seats = await all(() => sb.from('match_seats').select('match_id, seat, done, last_seen').eq('user_id', user.id).order('match_id'));
  // Die Sicht nur bei laufenden Matches; danach steckt alles daraus in der Analyse (record)
  const views = new Map(check(await sb.from('match_seats').select('match_id, view').eq('user_id', user.id).eq('done', false)).map(v => [v.match_id, v.view]));
  const rest = check(await sb.rpc('export_account'));
  return {
    app: 'pokerschule', kind: 'konto', exported: now.toISOString(), email: user.email,
    omitted: OMITTED,
    profile, progress, decisions,
    // players enthält die id des Gegners; der eigene Platz (0 oder 1) steht in match_seats
    matches: matches.map(({ players: _, ...m }) => m),
    match_seats: seats.map(s => (views.has(s.match_id) ? { ...s, view: views.get(s.match_id) } : s)),
    ...Object.fromEntries(Object.entries(rest).map(([k, rows]) => [k, rows ?? []])),
  };
}
