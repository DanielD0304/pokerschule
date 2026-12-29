// Tisch mit Bots, nur vor dem Flop oder mit ganzen Händen: Live-Tisch und Ergebnis. Regeln in src/core/table.js; es zählen nur die Chips.
import * as N from '../../modes/online.js';
import { ACTION_NAME, FORMATS } from '../../core/online.js';
import { posName, replay, SHOWN, STREETS, STYLES } from '../../core/table.js';
import { idLabel, classOfInts } from '../../core/cards.js';
import { sg } from '../../modes/dom.js';
import { b1, Backs, Cards, Clock, Resign, useNow } from '../online.jsx';

export const TABLE_NOTE = 'Hier zählen nur die Chips. Für mehr als zwei Spieler gibt es keine Solver-Daten, deshalb gibt es keine Einstufung, keine Analyse und keine Rating-Änderung.';
const cls = x => (x > 0 ? 'up' : x < 0 ? 'down' : '');
/** Zug als Text. Nach dem Flop mit Betrag, denn dort gibt es mehrere Größen. */
const moveText = l => `${ACTION_NAME[l.a]}${l.to && l.a !== 'call' ? ` ${b1(l.to)}` : ''}${l.timeout ? ' (Zeit abgelaufen)' : ''}`;
const actText = (l, name) => `${name(l.seat)}: ${moveText(l)}`;
const onStreet = (log, s) => log.filter(l => (l.s ?? 0) === s);
const posOf = (h, p) => posName(h.seats.indexOf(p), h.seats.length);
/** Name je Spieler aus Sicht von seat. players: Bots mit name, dahinter der Gegner mit opp. */
const namer = (players, seat, opp) => p => (p === seat ? 'Du' : p === 1 - seat ? opp : players[p].name);

function handResult({ result: r }, seat, name) {
  if (!r) return 'Hand abgebrochen';
  const pot = `${b1(r.pot)} BB`;
  if (r.winners.length > 1) return `Geteilter Pot (${pot}): ${r.winners.map(name).join(', ')}`;
  const w = r.winners[0];
  return `${w === seat ? 'Du gewinnst' : `${name(w)} gewinnt`} den Pot von ${pot}${r.names ? ` mit ${r.names[w]}` : ''}`;
}

export function TableGame({ v, on }) {
  const now = useNow(), h = v.hand, last = v.hands.at(-1), name = namer(v.players, v.seat, v.opp.name);
  // Bis zur nächsten Hand bleibt die vorige stehen: erst die übrigen Züge der Bots nacheinander, dann das Ergebnis
  const x = !h || (last && now < h.start) ? last : h, s = replay(x, now), old = x !== h, ended = old && now >= x.end;
  const hide = old && !ended; // Stand und Liste verraten das Ergebnis nicht vorab
  const net = v.net.map((c, p) => c - (hide && last.result ? last.result.net[p] : 0)), done = hide ? v.hands.slice(0, -1) : v.hands;
  // Liegt die nächste Straße noch nicht, ist gerade niemand am Zug
  const dealing = !ended && x.deals?.[s.street] <= (x.log[s.log.length]?.at ?? x.turn?.since ?? x.end);
  const acting = ended || dealing ? null : x.log[s.log.length]?.seat ?? x.turn?.seat, turn = !old && now >= h.turn.since ? h.turn : null;
  const options = turn?.who === 'me' ? h.options : [];
  const i = x.seats.indexOf(v.seat), others = [...x.seats.slice(i + 1), ...x.seats.slice(0, i)];
  const seat = p => {
    const me = p === v.seat, a = s.folded[p] ? 'fold' : onStreet(s.log, s.street).findLast(l => l.seat === p)?.a, win = ended && x.result?.winners.includes(p);
    const hole = me ? (old ? x.own : h.cards) : ended ? x.cards?.[p] : null, left = v.start - s.put[p] - s.bets[p];
    return (
      <div key={p} className={'tseat' + (me ? ' me' : '') + (s.folded[p] ? ' out' : '') + (acting === p ? ' act' : '') + (win ? ' win' : '')}>
        <div className="who"><b>{name(p)}</b><span className="posbadge">{posOf(x, p)}</span></div>
        <div className="row">{hole ? <Cards small={!me} list={hole} /> : <Backs small />}</div>
        <div className="chips">{ended && x.result ? <span>{sg(x.result.net[p], 1)} BB</span> : <>{(a || (!s.bets[p] && !x.deals)) && <span>{a ? ACTION_NAME[a] : '–'}</span>}{s.bets[p] > 0 && <span className="bet">{b1(s.bets[p])} BB</span>}{x.deals && !s.folded[p] && <span className="left">{left > 0 ? `Stack ${b1(left)}` : 'All-in'}</span>}</>}</div>
        {ended && x.result?.names?.[p] && <span className="style">{x.result.names[p]}</span>}
        {turn?.seat === p && <Clock turn={turn} bank={v.banks[p]} label={me ? 'Deine Bedenkzeit' : `Bedenkzeit von ${name(p)}`} />}
      </div>
    );
  };
  return (
    <div className="game">
      <div className="game-main">
        <div className="matchbar" aria-live="polite">
          <span>{FORMATS[v.format].name}</span>
          <span>Hand <b>{x.no}</b> von {v.totalHands}{x.deals && <> · {STREETS[s.street]}</>}</span>
          <span>Chips: <b>{sg(net[v.seat], 1)} BB</b></span>
          {!on.live && <span className="sync busy">Verbinde …</span>}
        </div>
        <div className="table">
          <div className="tseats">{others.map(seat)}</div>
          {x.board && (ended || s.street > 0) && <div className="row"><Cards list={x.deals ? x.board.slice(0, SHOWN[s.street]) : x.board} /></div>}
          <span className="potline">{ended ? handResult(x, v.seat, name) : `Pot ${b1(s.pot)} BB`}</span>
          {seat(v.seat)}
          <div className="arlog" aria-live="polite">{onStreet(s.log, s.street).map((l, k) => <span key={k}>{actText(l, name)}</span>)}</div>
        </div>
        <div className="actions">
          {options.map(o => <button key={o.a} className={'btn' + (['fold', 'check'].includes(o.a) ? '' : ' primary')} disabled={on.busy} onClick={() => N.act(o.a)}>{o.label}</button>)}
          {!options.length && <p className="prompt muted">{ended ? 'Nächste Hand gleich …' : dealing ? `${STREETS[s.street + 1]} kommt …` : acting === v.seat ? 'Du bist gleich am Zug.' : `${name(acting)} ist am Zug.`}</p>}
        </div>
        {on.error && <p className="form-msg bad" role="alert">{on.error}</p>}
      </div>
      <aside className="game-side" aria-label="Match">
        <section className="box">
          <h3>Chipstand</h3>
          <Standings players={v.players} net={net} name={name} seat={v.seat} />
        </section>
        <section className="box">
          <h3>Hände</h3>
          <div className="log">{done.length ? [...done].reverse().map(y => (
            <div className="lr" key={y.no}><span className="m">#{y.no}</span><b>{posOf(y, v.seat)}</b><span className="hide-sm muted">{handResult(y, v.seat, name)}</span><span className={'math ' + cls(y.result?.net[v.seat])}>{y.result ? sg(y.result.net[v.seat], 1) : '–'}</span></div>
          )) : <p className="muted">Noch keine Hand beendet.</p>}</div>
        </section>
        <section className="box">
          <h3>So läuft der Tisch</h3>
          <p className="muted">{TABLE_NOTE}</p>
          <p className="muted">Die Bots spielen nach einfachen festen Regeln, nicht nach dem Solver. Wie locker jeder Bot spielt, wird für jedes Match ausgelost; du siehst es erst danach. {FORMATS[v.format].full ? 'Jede Hand beginnt mit 100 BB. Nach dem Flop setzt du ⅓ oder ¾ Pot, erhöhst auf das Dreifache oder gehst all-in.' : 'Gesetzt wird nur vor dem Flop; sind danach noch mehrere dabei, entscheiden die fünf Gemeinschaftskarten.'}</p>
          {h?.commit && <p className="muted" style={{ fontSize: '.8rem', wordBreak: 'break-all' }}>Deck-Hash dieser Hand: <code>{h.commit.slice(0, 16)}…</code> Nach dem Match kannst du jedes Deck nachprüfen.</p>}
        </section>
        <Resign hint="beendet den Tisch" />
      </aside>
    </div>
  );
}

function Standings({ players, net, name, seat }) {
  const order = players.map((_, p) => p).sort((a, b) => net[b] - net[a]);
  return (
    <table className="board">
      <thead><tr><th>Platz</th><th>Spieler</th><th style={{ textAlign: 'right' }}>Chips</th></tr></thead>
      <tbody>{order.map(p => (
        <tr key={p} className={p === seat ? 'you' : ''}><td>{1 + net.filter(y => y > net[p] + 1e-9).length}</td><td>{name(p)}{players[p].style && <span className="muted"> · {STYLES[players[p].style].name}</span>}</td><td className={'num ' + cls(net[p])}>{sg(net[p], 1)} BB</td></tr>
      ))}</tbody>
    </table>
  );
}

export function TableSummary({ record, seat, opp }) {
  const r = record.result, name = namer(record.players, seat, opp), n = record.players.length, rank = r.rank[seat], tied = r.rank.filter(x => x === rank).length > 1;
  const head = r.reason === 'hands' ? `${tied ? 'Geteilter ' : ''}Platz ${rank} von ${n}` : 'Match abgebrochen';
  const why = r.reason === 'hands' ? `Alle ${record.hands.length} Hände sind gespielt.`
    : r.reason === 'abandoned' ? 'Ihr wart beide nicht mehr verbunden.'
      : r.reason === 'forfeit' ? `${r.loser === seat ? 'Du warst' : `${name(r.loser)} war`} länger als 60 Sekunden nicht verbunden.`
        : `${r.loser === seat ? 'Du hast' : `${name(r.loser)} hat`} aufgegeben.`;
  return (
    <section className="box">
      <div className={'matchend ' + (r.reason === 'hands' && rank === 1 ? 'good' : '')}><b>{head}.</b> {why}</div>
      <Standings players={record.players} net={r.net} name={name} seat={seat} />
      <p className="muted">{TABLE_NOTE} Über so wenige Hände entscheidet vor allem das Glück.</p>
    </section>
  );
}

/** Verlauf einer ganzen Hand: je Straße Pot, neue Karten und Züge. */
function Streets({ h, name }) {
  return (
    <div className="streets">{STREETS.slice(0, h.deals.length + 1).map((title, s) => {
      const moves = onStreet(h.log, s);
      return (
        <div key={title}>
          <b>{title}</b>
          {s > 0 && <span className="row"><Cards small list={h.board.slice(SHOWN[s - 1], SHOWN[s])} /></span>}
          {s > 0 && <span className="muted">Pot {b1(replay(h, h.deals[s - 1]).pot)} BB</span>}
          <span>{moves.map(l => actText(l, name)).join(' · ') || 'keine Einsätze mehr'}</span>
        </div>
      );
    })}</div>
  );
}

/** Alle Hände mit den Karten aller Spieler, auch der gefoldeten. */
export function TableHands({ record, seat, opp }) {
  const name = namer(record.players, seat, opp);
  return (<>
    <h2>Alle Hände</h2>
    {record.hands.map(h => (
      <details className="box" key={h.no}>
        <summary><b>Hand {h.no}</b> · Du {posOf(h, seat)} · {idLabel(classOfInts(...h.cards[seat]))}{h.result && <> · <span className={'math ' + cls(h.result.net[seat])}>{sg(h.result.net[seat], 1)} BB</span></>} · <span className="muted">{handResult(h, seat, name)}</span></summary>
        {h.deals ? <Streets h={h} name={name} /> : h.result?.showdown && <div className="row" style={{ justifyContent: 'flex-start', marginTop: 10 }}><Cards small list={h.board} /></div>}
        <div style={{ overflowX: 'auto' }}><table className="board"><tbody>
          {h.seats.map(p => (
            <tr key={p} className={p === seat ? 'you' : ''}>
              <td>{posOf(h, p)}</td><td style={{ whiteSpace: 'nowrap' }}>{name(p)}</td>
              <td><span className="row" style={{ gap: 4, flexWrap: 'nowrap', justifyContent: 'flex-start' }}><Cards small list={h.cards[p]} /></span></td>
              <td>{h.deals ? h.log.some(l => l.seat === p && l.a === 'fold') && 'Fold' : h.log.filter(l => l.seat === p).map(moveText).join(', ') || '–'}{h.result?.names?.[p] && <span className="muted hide-sm">{h.deals ? '' : ' · '}{h.result.names[p]}</span>}</td>
              <td className={'num ' + cls(h.result?.net[p])}>{h.result ? sg(h.result.net[p], 1) : '–'}</td>
            </tr>
          ))}
        </tbody></table></div>
      </details>
    ))}
  </>);
}
