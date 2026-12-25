// Datenexport des Kontos (/konto): sammelt alles, was auf dem Server zu einer Person gespeichert ist, für eine JSON-Datei.
// Felder heißen wie die Tabellen (profile = profiles). Was bewusst fehlt, steht mit Grund in OMITTED und damit in der Datei.
// Verzeichnis je Tabelle: docs/DETAILS.md, Abschnitt „Datenschutz“; geprüft in test/datenschutz.test.js.

/** Steht unter `omitted` in jeder Datei, unabhängig davon, ob es im Einzelfall solche Daten gibt. */
export const OMITTED = [
  'Der Spielzustand laufender Matches (match_secrets): Er enthält die Karten des Gegners und das Deck. Nach dem Match steht beides unter matches.',
  'Restliche Zeitbank und Revanche-Angebote beendeter Matches (match_seats): nach dem Match ohne Bedeutung. Karten, Hände und Entscheidungen stehen unter matches.',
  'Meldungen anderer Spieler über dich (reports): Schon ihre Zahl könnte verraten, wer gemeldet hat.',
  'Interne Notizen des Betreibers zu einer Fair-Play-Prüfung (fair_play): Sie können Angaben über andere Spieler enthalten. Hinweis und Sperre stehen in der Datei.',
  'Namen von Gruppen und Spot-Sets, in denen du nicht mehr Mitglied bist (group_set_progress): Auch die App zeigt sie dir nicht mehr. Dein Übungsstand steht in der Datei.',
  'Nutzer-ids von Gegnern, Freunden und Gruppenmitgliedern: Das sind Daten anderer.',
  'Technische Daten deiner Anmeldungen, zum Beispiel Zeitpunkte, IP-Adresse, Browserkennung und die Kennung von Apple oder Google: Sie liegen in der Anmeldeverwaltung von Supabase, nicht in den Tabellen der App.',
];

const check = ({ data, error }) => { if (error) throw error; return data; };
/**
 * Alle Zeilen einer Abfrage, seitenweise. query() muss eindeutig nach key sortieren, sonst fehlen Zeilen an den Seitengrenzen.
 * Lädt ein anderes Gerät währenddessen ältere Zeilen hoch, rutscht eine schon gelesene auf die nächste Seite; key hält sie einmalig.
 */
async function all(query, { key = 'id', size = 1000 } = {}) {
  const rows = new Map();
  for (let from = 0; ; from += size) {
    const page = check(await query().range(from, from + size - 1));
    for (const r of page) rows.set(r[key], r);
    if (page.length < size) return [...rows.values()];
  }
}

/** Inhalt der Exportdatei. sb: angemeldeter Supabase-Client, user: { id, email }. */
export async function accountExport(sb, user, now = new Date()) {
  const profile = check(await sb.from('profiles').select('*').eq('id', user.id).maybeSingle());
  const progress = check(await sb.from('progress').select('*').eq('user_id', user.id).maybeSingle());
  const decisions = await all(() => sb.from('decisions').select('id, mode, spot, grade, ev_loss, made_at, created_at').eq('user_id', user.id).order('made_at').order('id'));
  // Sichten laufender Matches vor den Matches: Endet eins währenddessen, steht die Sicht oder die Analyse in der Datei, nie keines von beiden
  const views = new Map(check(await sb.from('match_seats').select('match_id, view').eq('user_id', user.id).eq('done', false)).map(v => [v.match_id, v.view]));
  // Matches mit Analyse sind groß, deshalb kleine Seiten
  const matches = await all(() => sb.from('matches').select('id, format, players, names, status, record, created_at, finished_at').contains('players', [user.id]).order('created_at').order('id'), { size: 50 });
  const seats = await all(() => sb.from('match_seats').select('match_id, seat, done, last_seen').eq('user_id', user.id).order('match_id'), { key: 'match_id' });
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
