// Rechtstexte. Die gelb markierten Platzhalter müssen vor dem öffentlichen Betrieb ausgefüllt werden.
const Ph = ({ children }) => <mark className="ph">{children}</mark>;

export function Impressum() {
  return (
    <div className="legal">
      <h1>Impressum</h1>
      <p>Angaben gemäß § 5 Digitale-Dienste-Gesetz (DDG)</p>
      <p><Ph>[Vorname Nachname]</Ph><br /><Ph>[Straße Hausnummer]</Ph><br /><Ph>[PLZ Ort]</Ph><br />Deutschland</p>
      <p>E-Mail: <Ph>[E-Mail-Adresse]</Ph></p>
      <p>Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV: <Ph>[Vorname Nachname, Anschrift wie oben]</Ph></p>
      <p className="muted">Die Pokerschule ist ein privates, nicht kommerzielles Lernprojekt. Es werden keine Glücksspiele veranstaltet oder vermittelt.</p>
    </div>
  );
}

export function Datenschutz() {
  return (
    <div className="legal">
      <h1>Datenschutzerklärung</h1>
      <h2>Verantwortlich</h2>
      <p>Verantwortlich im Sinne der DSGVO ist die im Impressum genannte Person.</p>
      <h2>Welche Daten die Website verarbeitet</h2>
      <p>Ohne Konto speichert die Pokerschule deinen Lernfortschritt (Ratings, Statistiken, gespeicherte Fehler) ausschließlich im lokalen Speicher deines Browsers (<code>localStorage</code>). Diese Daten verlassen dein Gerät nicht. Es gibt keine Cookies, kein Tracking und keine Analysewerkzeuge. Schriften und alle anderen Bestandteile werden von dieser Website selbst ausgeliefert.</p>
      <p>Wenn du deinen Fortschritt als Datei exportierst, entsteht diese Datei nur auf deinem Gerät.</p>
      <h2>Konto (freiwillig)</h2>
      <p>Wenn du ein Konto anlegst, verarbeiten wir:</p>
      <ul>
        <li><b>E-Mail-Adresse</b>, um dir Anmeldelinks zu schicken und dein Konto zu erkennen. Bei Anmeldung mit Apple oder Google erhalten wir von dort deine E-Mail-Adresse und eine Kennung, keine weiteren Profildaten.</li>
        <li><b>Lernfortschritt</b>: den Speicherstand (Ratings, Statistiken, gespeicherte Fehler, Einstellungen) und jede bewertete Entscheidung mit Modus, Situation, Einstufung, EV-Verlust und Zeitpunkt.</li>
        <li><b>Profil</b>: einen selbst gewählten Anzeigenamen und Avatar sowie deine Ratings. Öffentlich sichtbar ist das Profil nur, wenn du es einschaltest. Es zeigt dann Anzeigename, Avatar, Ratings, die Zahl deiner Entscheidungen, deine Online-Bilanz, Teilnahmen und beste Platzierung in der Wochen-Challenge und seit wann du dabei bist, aber nicht den Zeitpunkt deiner letzten Aktivität.</li>
      </ul>
      <p>Wir erheben keinen Klarnamen, kein Geburtsdatum und keine Zahlungsdaten. Zweck ist, deinen Fortschritt auf mehreren Geräten bereitzustellen (Art. 6 Abs. 1 lit. b DSGVO, Nutzungsvertrag). Beim Anlegen bestätigst du, mindestens 18 Jahre alt zu sein.</p>
      <p>Die Daten liegen bei <Ph>[Supabase, Inc., 970 Toa Payoh North #07-04, Singapur 318992]</Ph> in einem Rechenzentrum in der EU (Frankfurt am Main). Mit Supabase besteht ein Auftragsverarbeitungsvertrag; für mögliche Zugriffe aus Drittländern gelten <Ph>[Standardvertragsklauseln / Angaben prüfen]</Ph>. Damit du angemeldet bleibst, legt die Website ein Anmelde-Token im lokalen Speicher deines Browsers ab.</p>
      <h2>Online-Spiel (freiwillig)</h2>
      <p>Wenn du online gegen andere spielst, verarbeiten wir zusätzlich: deine Aktionen und Bedenkzeiten in jedem Match, die ausgeteilten Karten, die Bewertung jeder Entscheidung, dein Online-Rating und Lebenszeichen deines Browsers während eines Matches (um Verbindungsabbrüche zu erkennen). Dein Gegner sieht deinen Anzeigenamen, dein Online-Rating und nach dem Match die Analyse aller Entscheidungen beider Spieler. Online-Rating und Bilanz stehen in deinem Profil und sind öffentlich, wenn dein Profil öffentlich ist.</p>
      <p>Um Hilfe durch Solver-Programme zu erkennen, werten wir Spielqualität und Gleichmäßigkeit der Bedenkzeiten deiner letzten Matches automatisch aus. Ein auffälliges Ergebnis führt nur zu einer Markierung, die der Betreiber prüft; gesperrt wird nur nach dieser Prüfung. Meldungen anderer Spieler über dich und deine Meldungen werden ebenfalls gespeichert. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Nutzungsvertrag, faire Wertung) und für die Fair-Play-Auswertung Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an einem fairen Rating).</p>
      <p>Wenn du dein Konto löschst, wird dein Name in den Matches deiner Gegner durch „Gelöschtes Konto“ ersetzt. Das Match bleibt für sie erhalten, mit Karten, Entscheidungen, Bedenkzeiten und einer internen Kennung deines früheren Kontos. Hat auch der Gegner sein Konto gelöscht, wird das Match ganz entfernt.</p>
      <h2>Ranglisten, Freunde, Gruppen und Wochen-Challenge (freiwillig)</h2>
      <p>Für die Ranglisten speichern wir in deinem Profil zusätzlich die Zahl deiner Entscheidungen je Modus, den Zeitpunkt deiner letzten Aktivität und je Tag den Stand deiner Ratings (für „diese Woche“ und „dieser Monat“). In der globalen Rangliste erscheinst du nur mit öffentlichem Profil, mit Anzeigename und Rating.</p>
      <p>Wenn du eine Freundschaft annimmst oder einer Gruppe beitrittst, sehen deine Freunde bzw. die Mitglieder der Gruppe deinen Anzeigenamen, deine Ratings und deine Ergebnisse in der Wochen-Challenge, auch wenn dein Profil nicht öffentlich ist. Freunde sehen außerdem je Situation, wie viel EV du im Schnitt verlierst (berechnet aus deinen gespeicherten Entscheidungen). Die Gruppenleitung sieht, wie viel du in ihren Spot-Sets geübt hast.</p>
      <p>In der Wochen-Challenge speichern wir deine Antworten und Bedenkzeiten. Dein Ergebnis erscheint in der Wertung der Woche (global nur mit öffentlichem Profil); nach dem Ende der Woche fließen deine Antworten anonym in die Verteilung „wie alle entschieden haben“ ein. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Nutzungsvertrag). Freundschaften, Gruppen und Einträge löschst du, indem du sie beendest, die Gruppe verlässt oder dein Konto löschst. Dein Übungsstand in den Spot-Sets einer Gruppe bleibt gespeichert, bis das Set, die Gruppe oder dein Konto gelöscht wird.</p>
      <p><b>Speicherdauer und Löschung:</b> Die Daten bleiben gespeichert, bis du dein Konto löschst. Unter „Konto“ kannst du jederzeit deine Kontodaten als Datei herunterladen und das Konto selbst löschen. Nicht in der Datei stehen vor allem die verdeckten Karten laufender Matches, Meldungen anderer Spieler über dich, interne Notizen zu einer Fair-Play-Prüfung, technische Daten deiner Anmeldungen (zum Beispiel IP-Adresse und Browserkennung) und die Kennungen anderer Nutzer; die ganze Liste mit Gründen steht in der Datei. Dazu geben wir auf Anfrage Auskunft, soweit das keine Rechte anderer verletzt. Beim Löschen werden deine Daten sofort entfernt, bis auf die Matches deiner Gegner (siehe „Online-Spiel“); Sicherungskopien des Anbieters laufen nach spätestens 30 Tagen aus.</p>
      <h2>Hosting</h2>
      <p>Die Website wird über <Ph>[Hosting-Anbieter, z. B. Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, USA, oder Netlify, Inc.]</Ph> ausgeliefert. Beim Abruf verarbeitet der Anbieter technisch notwendige Daten wie deine IP-Adresse, Datum und Uhrzeit und die abgerufene Datei in Server-Logs. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO; das berechtigte Interesse liegt in der sicheren und stabilen Auslieferung der Website. Mit dem Anbieter besteht <Ph>[ein Auftragsverarbeitungsvertrag / Angaben zur Übermittlung in Drittländer]</Ph>. Einzelheiten stehen in der Datenschutzerklärung des Anbieters.</p>
      <h2>Deine Rechte</h2>
      <p>Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch sowie das Recht auf Beschwerde bei einer Datenschutz-Aufsichtsbehörde. Deine lokal gespeicherten Daten löschst du jederzeit selbst unter „Statistik“ → „Fortschritt zurücksetzen“ oder über die Einstellungen deines Browsers.</p>
      <p className="muted">Stand: <Ph>[Datum]</Ph></p>
    </div>
  );
}

export function Regeln() {
  return (
    <div className="legal">
      <h1>Nutzungsbedingungen und Fair Play</h1>
      <h2>Kein Glücksspiel</h2>
      <p>Die Pokerschule ist ein Lernprogramm. Es gibt keine Einsätze, keine Gewinne mit Geldwert und keine Verbindung zu Pokeranbietern. Chips und Ratings haben keinen Geldwert und lassen sich nicht übertragen oder verkaufen. Die Nutzung ist erst ab 18 Jahren erlaubt.</p>
      <h2>Online-Spiel</h2>
      <ul>
        <li>Spiel selbst. Hilfe durch Solver, Tabellen, andere Programme oder andere Personen während eines Matches ist verboten.</li>
        <li>Keine absichtlichen Verzögerungen, kein Absprechen von Ergebnissen, kein Spielen gegen eigene Zweitkonten.</li>
        <li>Anzeigenamen dürfen niemanden beleidigen, keine Marken von Pokeranbietern enthalten und sich nicht als andere Person ausgeben.</li>
        <li>Wer aufgibt oder länger als 60 Sekunden nicht verbunden ist, verliert das Match. Läuft die Bedenkzeit ab, zählt die Hand als Fold.</li>
      </ul>
      <h2>Ranglisten, Gruppen und Wochen-Challenge</h2>
      <ul>
        <li>Die Regeln des Online-Spiels gelten auch hier: Löse Trainings-Spots und die Wochen-Challenge selbst, ohne Solver oder andere Hilfen.</li>
        <li>Gruppennamen und Spot-Sets dürfen niemanden beleidigen und nicht für Pokeranbieter werben.</li>
        <li>Teile Einladungslinks nur mit Leuten, die du kennst.</li>
      </ul>
      <h2>Prüfung und Sperren</h2>
      <p>Auffällige Spielmuster werden automatisch markiert und vom Betreiber geprüft, ebenso Meldungen anderer Spieler. Bei Verstößen kann der Betreiber ein Konto vom Online-Spiel und aus den Ranglisten ausschließen. Wenn du eine Sperre für einen Fehler hältst, schreib an die Adresse im <a href="/impressum">Impressum</a>.</p>
      <p className="muted">Stand: <Ph>[Datum]</Ph>. Vorlage, keine Rechtsberatung; vor dem Start rechtlich prüfen lassen.</p>
    </div>
  );
}

export function Lizenz() {
  return (
    <div className="legal">
      <h1>Lizenz</h1>
      <p>Copyright © 2026 Daniel Daenecke. Alle Rechte vorbehalten.</p>
      <p>Die Schrift JetBrains Mono steht unter der SIL Open Font License 1.1; der Lizenztext wird unter <a href="/fonts/OFL-JetBrainsMono.txt">/fonts/OFL-JetBrainsMono.txt</a> mit ausgeliefert. Für alle anderen Texte nutzt die Website die Systemschrift deines Geräts.</p>
    </div>
  );
}
