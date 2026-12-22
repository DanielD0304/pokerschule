import { useSyncExternalStore } from 'react';
import { state, subscribe, getVersion } from '../modes/store.js';
import { dayOf } from '../core/schedule.js';

/** Auch beim Zurückkehren in den Tab: Nach Mitternacht sind andere Fehler fällig, ohne dass sich der Stand ändert. */
function listen(fn) {
  const off = subscribe(fn);
  document.addEventListener('visibilitychange', fn);
  return () => { off(); document.removeEventListener('visibilitychange', fn); };
}
const snapshot = () => getVersion() + '|' + dayOf(Date.now());

/** Liefert den Speicherstand und rendert neu, sobald sich etwas oder der Kalendertag ändert. */
export function useProgress() {
  useSyncExternalStore(listen, snapshot);
  return state;
}
