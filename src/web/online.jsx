// Bausteine der Online-Seiten: Uhren, Karten und Aufgeben, für das Zweier-Match und den Tisch mit Bots.
import { useEffect, useState } from 'react';
import * as N from '../modes/online.js';
import { nf } from '../modes/dom.js';
import { THINK_MS } from '../core/online.js';
import { icard } from '../core/cards.js';
import { Card } from './ui.jsx';

/** Server-Zeit; rendert regelmäßig neu (für Uhren). */
export function useNow(ms = 250) {
  const [, setT] = useState(0);
  useEffect(() => { const id = setInterval(() => setT(t => t + 1), ms); return () => clearInterval(id); }, [ms]);
  return N.serverNow();
}
export const b1 = x => nf(Math.round(x * 10) / 10, Math.abs(x % 1) < .05 ? 0 : 1);
const Back = ({ small }) => <div className={'card back' + (small ? ' sm' : '')} role="img" aria-label="verdeckte Karte" />;
export const Backs = ({ small }) => <><Back small={small} /><Back small={small} /></>;
export const Cards = ({ list, small }) => list.map(n => { const c = icard(n); return <Card key={n} r={c.r} s={c.s} small={small} />; });

export function Clock({ turn, bank, label }) {
  const now = useNow();
  const left = Math.max(0, turn.deadline - now), think = Math.max(0, turn.since + THINK_MS - now);
  const usingBank = think <= 0, pct = usingBank ? (bank ? left / bank : 0) : Math.min(1, think / THINK_MS);
  return (
    <div className={'clock' + (usingBank ? ' bank' : '') + (left < 5000 ? ' low' : '')} role="timer" aria-label={`${label}: noch ${Math.ceil(left / 1000)} Sekunden`}>
      <span className="bar" style={{ width: `${Math.round(pct * 100)}%` }} />
      <span className="t">{usingBank ? `Zeitbank ${Math.ceil(left / 1000)} s` : `${Math.ceil(think / 1000)} s`}</span>
    </div>
  );
}

export function Resign({ hint }) {
  const [confirm, setConfirm] = useState(false);
  if (!confirm) return <div><button className="btn" onClick={() => setConfirm(true)}>Aufgeben …</button></div>;
  return <div><div className="actions" style={{ justifyContent: 'flex-start' }}><button className="btn primary" style={{ background: 'var(--bad)' }} onClick={() => { setConfirm(false); N.resign(); }}>Ja, aufgeben ({hint})</button><button className="btn" autoFocus onClick={() => setConfirm(false)}>Weiterspielen</button></div></div>;
}
