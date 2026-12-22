// Fängt Fehler beim Zeichnen ab. Ohne diese Grenze entfernt React die ganze Oberfläche, und es bleibt eine leere Seite.
import { Component } from 'react';
import { isLoadError, failedUrl, mayReload } from '../core/recover.js';
import { exportState, exportFileName } from '../core/storage.js';
import { state } from '../modes/store.js';

function saveProgress() {
  const url = URL.createObjectURL(new Blob([exportState(state)], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = exportFileName(); document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
/** Holt die fehlende Datei zuerst am Browser-Cache vorbei: Ein gemerktes „nicht gefunden“ bliebe beim einfachen Neuladen stehen. */
async function reload(error) {
  const url = isLoadError(error) && failedUrl(error);
  if (url) await fetch(url, { cache: 'reload' }).catch(() => {});
  window.location.reload();
}
function session() { try { return window.sessionStorage; } catch { return null; } }

export default class ErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error: error ?? new Error('Unbekannter Fehler') }; }
  componentDidCatch(error) {
    // offline würde Neuladen nur die Fehlerseite des Browsers zeigen
    if (isLoadError(error) && navigator.onLine && mayReload(session())) reload(error);
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const load = isLoadError(error);
    return (
      <div className="page-error" role="alert">
        <h1>{load ? 'Diese Seite konnte nicht geladen werden' : 'Hier ist etwas schiefgegangen'}</h1>
        <p>{load ? 'Wahrscheinlich gibt es eine neue Version der Pokerschule, oder die Verbindung ist unterbrochen. Lade die Seite neu.'
          : 'Die Seite konnte nicht angezeigt werden. Lade sie neu. Hilft das nicht, sichere deinen Fortschritt als Datei.'}</p>
        <div className="actions" style={{ justifyContent: 'flex-start' }}>
          <button className="btn primary" onClick={() => reload(error)}>Neu laden</button>
          <button className="btn" onClick={() => window.location.assign('/')}>Zur Startseite</button>
          {!load && <button className="btn" onClick={saveProgress}>Fortschritt sichern</button>}
        </div>
        <p className="muted">Meldung: <code>{String(error?.message ?? error).slice(0, 300)}</code></p>
      </div>
    );
  }
}
