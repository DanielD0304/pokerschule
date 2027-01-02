// Geteilter Spot (Roadmap 05, C-06): Der Spot steht im Fragment der Adresse, kein Konto und kein Server nötig.
// Erst die Frage, dann die Lösung samt der Wahl aus dem Link. Rating und Statistik ändern sich hier nicht.
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { parseShare, openShare } from '../../core/share.js';
import { dataNeeds } from '../../core/spots.js';
import { loadData, hu, riverData, flopIndex, loadFlopBoard } from '../../modes/data.js';
import { SpotTable, SpotChoices, SpotFeedback } from '../community.jsx';

const TRAIN = { duel: ['/spielen/duell', 'Preflop-Duell'], flop: ['/training/flop', 'Flop-Training'], river: ['/training/river', 'River-Training'] };
const boardStr = cs => cs.map(n => '23456789TJQKA'[n >> 2] + 'shdc'[n & 3]).join('');

/** Lädt genau die Solver-Daten, die der Link braucht (beim Flop nur sein Board), und baut den Spot. */
async function load(parsed) {
  if (!parsed.ok) return parsed;
  await loadData(dataNeeds([parsed.key]));
  let flop = null;
  if (parsed.kind === 'flop') {
    const str = boardStr(parsed.board), idx = flopIndex();
    flop = { tree: idx.tree, boards: idx.boards.some(b => b.board === str) ? [await loadFlopBoard(str)] : [] };
  }
  return openShare({ HU: parsed.kind === 'duel' ? hu() : null, flop, river: parsed.kind === 'river' ? riverData() : null }, parsed);
}

function SharedSpot({ hash }) {
  const [res, setRes] = useState(null), [guess, setGuess] = useState(undefined);
  useEffect(() => {
    let alive = true;
    load(parseShare(hash)).then(r => alive && setRes(r), e => alive && setRes({ ok: false, error: e.message }));
    return () => { alive = false; };
  }, [hash]);
  if (!res) return <div className="loading" role="status">Lade Solver-Daten …</div>;
  if (!res.ok) return (
    <div className="notice" role="alert">
      <p>Dieser Link lässt sich nicht öffnen: {res.error}</p>
      <p><Link to="/training">Zum Training</Link></p>
    </div>
  );
  const { spot, choice } = res, [to, name] = TRAIN[spot.kind];
  return (
    <div className="game">
      <div className="game-main">
        <SpotTable spot={spot} />
        {guess === undefined
          ? <><SpotChoices spot={spot} onPick={setGuess} /><div className="actions"><button className="btn" onClick={() => setGuess(null)}>Gleich zur Lösung</button></div></>
          : <div className="actions"><Link className="btn primary" to={to}>Selbst trainieren: {name}</Link></div>}
      </div>
      <aside className="game-side">
        {guess === undefined
          ? <section className="box"><h3>So geht’s</h3><p className="muted">Entscheide zuerst selbst. Danach siehst du die EVs aller Optionen, das Gleichgewicht und die Wahl aus dem Link.</p></section>
          : <SpotFeedback spot={spot} choice={guess} shared={choice} title={guess === null ? 'Die geteilte Wahl' : 'Deine Wahl'} />}
      </aside>
    </div>
  );
}

export default function Shared() {
  const { hash } = useLocation();
  return (<>
    <div className="page-head">
      <span className="eyebrow">Geteilter Spot</span>
      <h1>Was hättest du gemacht?</h1>
      <p>Jemand hat diese Situation aus einer Analyse mit dir geteilt. Im Link stehen nur Karten, Spielverlauf und die gewählte Option. Dein Rating ändert sich hier nicht.</p>
    </div>
    <SharedSpot key={hash} hash={hash} />
  </>);
}
