// Nach einem Fehler weitermachen: Wann hilft neu laden, und wann würde es nur im Kreis laufen? Rein, ohne DOM.

/** Derselbe Schlüssel steht im Startskript in index.html. */
export const RELOAD_KEY = 'pokerschule.neugeladen';
const PAUSE = 60000;

/** Eine nachgeladene Datei fehlt. Typisch nach einem Deploy: Ein noch offener Tab fragt nach Dateien der alten Version. */
export const isLoadError = e => /dynamically imported module|importing a module script failed|unable to preload/i.test(String(e?.message ?? e));

/** Adresse der fehlenden Datei, soweit der Browser sie in der Meldung nennt (Safari tut es nicht). */
export const failedUrl = e => String(e?.message ?? e).match(/https?:\/\/\S+/)?.[0] ?? null;

/** Merkt sich das Neuladen und erlaubt es höchstens einmal je Minute; ohne Speicher nie, sonst droht eine Schleife. */
export function mayReload(storage, now = Date.now()) {
  try {
    if (Math.abs(now - Number(storage.getItem(RELOAD_KEY))) < PAUSE) return false;
    storage.setItem(RELOAD_KEY, String(now));
    return true;
  } catch { return false; }
}
