# Supabase in Betrieb nehmen: Checkliste

Checkliste zu Issue #21 (Milestone M2). Sie fasst [konten-einrichten.md](konten-einrichten.md),
[online-einrichten.md](online-einrichten.md) und [community-einrichten.md](community-einrichten.md) in der Reihenfolge
zusammen, in der die Schritte nötig sind. Einzelheiten stehen dort.
**D** = Daniel (Konto, Vertrag, Schlüssel), **C** = Claude nach Freigabe.

Schlüssel gehören nie ins Repo und nie in den Chat. Die Project URL und der anon-Schlüssel sind öffentlich und dürfen
in Vercel stehen. Der `service_role`-Schlüssel und das Datenbankpasswort verlassen das Dashboard nicht. Die Edge
Functions bekommen den `service_role`-Schlüssel automatisch.

## 1. Konten und Verträge (D)

- [ ] Supabase-Organisation anlegen, Tarif **Free**. Kein Pro-Plan, solange Free reicht.
- [ ] Projekt `pokerschule` anlegen, Region **Central EU (Frankfurt)** (`eu-central-1`). Das Datenbankpasswort in
      den Passwortmanager legen. Unter *Data access* „Enable Data API“ und „Grant API access to new tables
      automatically“ anlassen: Die Migrationen entziehen nur einzelne Rechte und setzen die übrigen
      Standardrechte voraus. „Enable RLS on new tables automatically“ einschalten.
- [ ] AVV/DPA abschließen: *Organization → Legal Documents*.
- [ ] AVV/DPA bei Vercel abschließen.
- [ ] SMTP-Anbieter wählen und den AVV dort abschließen. Kandidaten mit Sitz oder Rechenzentrum in der EU: Brevo
      (Frankreich), Postmark, Amazon SES (`eu-central-1`). Absenderadresse mit eigener
      Domain einrichten, SPF und DKIM setzen.
- [ ] Claude die **Project-Ref** nennen (sie steht in der URL `https://<ref>.supabase.co` und ist kein Geheimnis).

## 2. Repo vorbereiten (C)

- [x] `npx supabase init` (CLI 3.7) legt `supabase/config.jsonc` an, in älteren Versionen `config.toml`. Ohne diese
      Datei laufen `supabase link`, `start` und `test db` nicht. Lokale Site URL `http://localhost:5173`, Redirect
      `http://localhost:5173/konto`, „Confirm email“ an.
- [ ] `npx supabase start` und `npx supabase test db` lokal (braucht Docker): pgTAP-Tests in `supabase/tests/database/`
      (Issue #22).

## 3. Datenbank (D meldet an, C spielt ein)

- [ ] D: `npx supabase login` im eigenen Terminal (öffnet den Browser, das Token bleibt auf dem Rechner).
- [ ] C: `npx supabase link --project-ref <ref>` (fragt nach dem Datenbankpasswort, das gibt D selbst ein).
- [ ] C: `npx supabase db push --remote --dry-run`, die Liste mit D abgleichen, dann `npx supabase db push --remote`. Ohne `--remote` zielt die CLI ab Version 3 auf die lokale Instanz. Eingespielt werden in
      dieser Reihenfolge:
  1. `20261009000000_konten.sql`: Profile, Fortschritt, Entscheidungen, `delete_account()`
  2. `20261010000000_online.sql`: Online-Spiel, Realtime für `match_seats`
  3. `20261011000000_community.sql`: Ranglisten, Freunde, Gruppen, Wochen-Challenge
  4. `20261012000000_turn.sql`: Turn-Training als bewerteter Modus
  5. `20261225000000_profil_spalten.sql`: öffentliche Profile nur noch über `public_profile()`, ohne id und Aktivitätszeitpunkt
  6. `20261225120000_konto_loeschen.sql`: „Konto löschen“ entfernt den Namen vollständig aus den Matches der Gegner
  7. `20261225130000_datenexport.sql`: `export_account()` für den Datenexport; vor der Website einspielen, die sie aufruft
  8. `20261227000000_preflop_tisch.sql`: Formate für den Preflop-Tisch mit Bots; vor der Edge Function `online` einspielen
  9. `20261229000000_ganze_haende.sql`: Formate für ganze Hände mit Bots; vor der Edge Function `online` einspielen
- [ ] Prüfen: *Database → Publications → supabase_realtime* enthält `match_seats`. Unter *Authentication → Policies*
      hat jede Tabelle in `public` RLS an.

## 4. Anmeldung (D im Dashboard)

- [ ] *Authentication → URL Configuration:* Site URL zuerst speichern, danach die Redirect URLs eintragen (beides
      gleichzeitig zu speichern hat am 18.12.2026 die Redirect URLs verworfen). Site URL `https://pokerschule.vercel.app`, Redirect URLs
      `https://pokerschule.vercel.app/konto` und `http://localhost:5173/konto`. Vorschauen brauchen keinen Eintrag, sie sollen ohne Konto laufen.
- [ ] *Sign In / Providers:* Email an, „Confirm email“ an, anonyme Anmeldung aus (Standard bei neuen Projekten).
- [ ] *Authentication → Emails → SMTP Settings:* Zugangsdaten des Anbieters aus Schritt 1 eintragen. Erst danach
      lassen sich die Vorlagen bearbeiten.
- [ ] *Authentication → Emails → Templates → Magic link or OTP* und *Confirm sign up:* Text mit `{{ .Token }}` aus
      [konten-einrichten.md](konten-einrichten.md#3-anmeldung) übernehmen.
- [ ] Rate Limits unter *Authentication → Rate Limits* an den SMTP-Anbieter anpassen.

## 5. Edge Functions (C)

- [ ] `npm run functions:sync`, danach `npm test` (prüft, dass `_shared` aktuell ist).
- [ ] `npx supabase functions deploy online --use-api` und dasselbe für `challenge`. Ohne Docker lädt `--use-api` die
      Dateien ungepackt hoch; `challenge` scheitert daran am 18.12.2026 mit 413 (Issue #74).
- [ ] D oder C: Secret `ALLOWED_ORIGIN=https://pokerschule.vercel.app` setzen
      (`npx supabase secrets set ALLOWED_ORIGIN=...`, Befehle mit Änderung am Projekt brauchen in der CLI 3 `--yes`). Das ist kein Schlüssel, sondern nur die erlaubte Herkunft.

## 6. Website (D in Vercel)

- [ ] *Project → Settings → Environment Variables:* `VITE_SUPABASE_URL` und `VITE_SUPABASE_ANON_KEY` nur für Production
      setzen, nicht für Preview und Development (Entscheidung vom 25.12.2026 in `ROADMAP.md`).
- [ ] Neu deployen.

## 7. Abnahme (D und C)

- [ ] Anmeldung per E-Mail-Link und per Code auf `pokerschule.vercel.app`; die Mail kommt über den eigenen SMTP.
- [ ] Zwei Geräte: Ratings, Statistik und Fehlerliste stimmen nach dem Synchronisieren überein.
- [ ] Online-Seite: Gegnersuche startet ohne Fehlermeldung. Die Wochen-Challenge lädt.
- [ ] Datenexport und „Konto löschen“ einmal mit einem Testkonto durchspielen.
- [ ] Akzeptanz in Issue #21 abhaken, Übersicht #42 abhaken.

## Rückweg

Bis Schritt 6 sieht niemand etwas davon: Ohne die Variablen in Vercel läuft die Website ohne Konten. Wenn etwas
schiefgeht, die Variablen in Vercel wieder entfernen und neu deployen. Das Projekt zu pausieren oder zu löschen
entscheidet Daniel.
