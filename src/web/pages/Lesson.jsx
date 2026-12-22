// Konzept-Lektion (Roadmap 05, C-01): Erklärung, Beispiel mit Range-Matrix, drei Kontrollfragen, Übung mit zehn Spots.
// Inhalte und Zahlen kommen aus src/core/lessons.js; diese Seite wird erst beim Öffnen einer Lektion geladen.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { buildLesson, lessonNeeds, matrixView, practiceSpots } from '../../core/lessons.js';
import { LESSON_LIST, PRACTICE_N, lessonDone, lessonStatus, mergeLessons } from '../../core/lessonlist.js';
import { idLabel, parse } from '../../core/cards.js';
import { answer } from '../../core/spots.js';
import { GOOD } from '../../core/rating.js';
import { loadData, flopIndex, loadFlopBoard, riverData } from '../../modes/data.js';
import { state, persist } from '../../modes/store.js';
import { track, spotTitle } from '../../modes/progress.js';
import { nf, sg } from '../../modes/dom.js';
import { useProgress } from '../useProgress.js';
import { Card } from '../ui.jsx';
import { SpotTable, SpotChoices, SpotFeedback, useLoad } from '../community.jsx';

/** Name, Kürzel in der Matrix und Farbe je Aktion (Farben wie in den Trainingsmodi). */
const ACT = {
  check: ['Check', 'Ch', '--surface-2'], fold: ['Fold', 'Fo', '--surface-2'], call: ['Call', 'Ca', '--teal'], raise: ['Raise', 'Ra', '--bad'],
  donk: ['Bet ⅓', '⅓', '--gold'], b33: ['Bet ⅓', '⅓', '--gold'], b75: ['Bet ¾', '¾', '--accent'], b150: ['Overbet 1,5×', 'OB', '--warn'],
};
const tint = a => `color-mix(in srgb, var(${ACT[a][2]}) 75%, var(--surface))`;
const pct = x => Math.round(x * 100) + ' %';
const mixText = (acts, mix) => acts.map((a, k) => mix[k] >= .005 ? `${ACT[a][0]} ${pct(mix[k])}` : '').filter(Boolean).join(', ');
const saveStep = (id, patch) => { state.lessons = mergeLessons(state.lessons, { [id]: patch }); persist(); };

const STEPS = ['Verstehen', 'Beispiel', 'Fragen', 'Üben'];

export default function Lesson({ id }) {
  const meta = LESSON_LIST.find(l => l.id === id), progress = useProgress().lessons[id];
  const { data: ctx, error, reload } = useLoad(async () => {
    const need = lessonNeeds(id);
    await loadData([...(need.flop.length ? ['flop'] : []), ...(need.river ? ['river'] : [])]);
    return {
      flop: need.flop.length ? { tree: flopIndex().tree, boards: await Promise.all(need.flop.map(loadFlopBoard)) } : null,
      river: need.river ? riverData() : null,
    };
  }, [id]);
  const lesson = useMemo(() => ctx ? buildLesson(ctx, id) : null, [ctx, id]);
  const [step, setStep] = useState(0);
  const top = useRef(null), shown = useRef(step);
  // Beim Wechsel des Abschnitts zum Anfang: Fokus und Ansicht, sonst bleibt man unten auf der Seite stehen
  useEffect(() => { if (shown.current === step) return; shown.current = step; top.current?.focus({ preventScroll: true }); top.current?.scrollIntoView({ block: 'start' }); }, [step]);
  const go = s => { if (s === 1) saveStep(id, { read: true }); setStep(s); };

  return (<>
    <div className="page-head">
      <Link to="/lernen" className="eyebrow">← Lernen</Link>
      <h1>{meta.title}</h1>
      <p>{meta.text}</p>
      <div className="row" style={{ justifyContent: 'flex-start' }}>{lessonStatus(progress).map(t => <span className="chip" key={t}>{t}</span>)}</div>
    </div>
    {error && <div className="notice" role="alert"><p>Die Daten für diese Lektion konnten nicht geladen werden. {error}</p><p style={{ marginTop: 10 }}><button className="btn" onClick={reload}>Erneut versuchen</button></p></div>}
    {!lesson && !error && <div className="loading" role="status">Lade Solver-Daten …</div>}
    {lesson && (<>
      <nav className="segmented lesson-steps" aria-label="Abschnitte der Lektion">
        {STEPS.map((t, i) => <button key={t} className={i === step ? 'active' : ''} aria-current={i === step ? 'step' : undefined} onClick={() => go(i)}>{i + 1}. {t}</button>)}
      </nav>
      <div className="lesson" ref={top} tabIndex={-1} role="region" aria-label={STEPS[step]}>
        {step === 0 && <Explain lesson={lesson} onNext={() => go(1)} />}
        {step === 1 && <Example lesson={lesson} ctx={ctx} onNext={() => go(2)} />}
        {step === 2 && <Quiz lesson={lesson} onPassed={() => saveStep(id, { quiz: true })} onNext={() => go(3)} />}
        {step === 3 && <Practice lesson={lesson} ctx={ctx} progress={progress} onQuiz={() => go(2)} />}
        {step < 3 && <Limits list={lesson.limits} />}
      </div>
    </>)}
  </>);
}

const Limits = ({ list }) => (
  <section className="box lesson-limits">
    <h3>Modell und Grenzen</h3>
    <ul>{list.map(t => <li key={t}>{t}</li>)}</ul>
  </section>
);

// ---------- 1. Verstehen ----------

function Explain({ lesson, onNext }) {
  return (<>
    <details className="box">
      <summary>Begriffe kurz erklärt</summary>
      <dl className="terms">{lesson.terms.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>
    </details>
    <article className="lesson-text">
      {lesson.sections.map((s, i) => (
        <section key={i}>
          {s.h && <h2>{s.h}</h2>}
          {s.p.map((t, k) => <p key={k}>{t}</p>)}
          {s.table && (
            <table className="lesson-table">
              <thead><tr>{s.table.head.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
              <tbody>{s.table.rows.map(([h, ...c]) => <tr key={h}><th scope="row">{h}</th>{c.map((x, k) => <td key={k}>{x}</td>)}</tr>)}</tbody>
            </table>
          )}
        </section>
      ))}
    </article>
    <div className="actions" style={{ justifyContent: 'flex-start' }}><button className="btn primary" onClick={onNext}>Weiter zum Beispiel</button></div>
  </>);
}

// ---------- 2. Beispiel ----------

function Example({ lesson, ctx, onNext }) {
  const { views, text } = lesson.example;
  const [v, setV] = useState(0), [sel, setSel] = useState(lesson.example.pick);
  const view = views[v], data = useMemo(() => matrixView(ctx, view), [ctx, view]);
  const choose = i => {
    // die gewählte Hand bleibt, wenn es sie in der neuen Ansicht gibt; sonst die Beispielhand der Ansicht
    if (!matrixView(ctx, views[i]).cells.some(c => c?.label === sel)) setSel(views[i].pick || lesson.example.pick);
    setV(i);
  };
  return (<>
    <p>{text}</p>
    <div className="segmented lesson-views" role="group" aria-label="Ansicht wählen">
      {views.map((x, i) => <button key={x.label} className={i === v ? 'active' : ''} aria-pressed={i === v} onClick={() => choose(i)}>{x.label}</button>)}
    </div>
    <div className="lesson-example">
      <section className="lesson-matrix">
        <div className="row" style={{ justifyContent: 'flex-start' }}>{parse(view.board.replace(/(..)/g, '$1 ')).map((c, k) => <Card key={k} r={c.r} s={c.s} small />)}</div>
        <p><b>{data.pos}, alle Hände dieser Ansicht:</b> {mixText(data.acts, data.total)}</p>
        <HandMatrix data={data} sel={sel} onSel={setSel} label={view.label} />
        <div className="legend">{data.acts.map(a => <span key={a}><span className="swatch" style={{ background: tint(a) }} /> {ACT[a][1]} = {ACT[a][0]}</span>)}<span>blass = kommt hier nicht vor</span></div>
      </section>
      <HandDetail data={data} label={sel} />
    </div>
    {view.note && <p className="notice">{view.note}</p>}
    <div className="actions" style={{ justifyContent: 'flex-start' }}><button className="btn primary" onClick={onNext}>Weiter zu den Fragen</button></div>
  </>);
}

const ORDER = Array.from({ length: 169 }, (_, p) => (12 - Math.floor(p / 13)) * 13 + 12 - p % 13);
/** Range-Matrix 13×13 aus echten Knöpfen: antippen oder ein Tab-Stopp und Pfeiltasten. Kürzel und Farbe zeigen die häufigste Aktion. */
function HandMatrix({ data, sel, onSel, label }) {
  const box = useRef(null), hint = useId();
  const at = ORDER.findIndex(id => idLabel(id) === sel);
  const key = e => {
    const r = Math.floor(at / 13), c = at % 13;
    const to = { ArrowUp: [r - 1, c], ArrowDown: [r + 1, c], ArrowLeft: [r, c - 1], ArrowRight: [r, c + 1], Home: [r, 0], End: [r, 12] }[e.key];
    if (!to || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const [y, x] = to.map(n => Math.max(0, Math.min(12, n)));
    onSel(idLabel(ORDER[y * 13 + x]));
    box.current.children[y * 13 + x].focus();
  };
  return (<>
    <p id={hint} className="visually-hidden">Mit den Pfeiltasten von Hand zu Hand bewegen. Die Zahlen der gewählten Hand stehen nach der Matrix.</p>
    <div ref={box} className="hand-matrix" role="group" aria-label={`Range-Matrix, ${label}`} aria-describedby={hint} onKeyDown={key}>
      {ORDER.map((id, p) => {
        const c = data.cells[id], lab = idLabel(id);
        let x = 0;
        const bg = c && `linear-gradient(to right, ${data.acts.map((a, k) => { const from = x; x += c.mix[k] * 100; return `${tint(a)} ${from.toFixed(1)}% ${x.toFixed(1)}%`; }).join(', ')})`;
        return (
          <button key={id} type="button" className={c ? '' : 'out'} style={c ? { background: bg } : undefined} tabIndex={p === at ? 0 : -1} aria-pressed={p === at}
            aria-label={`${lab}: ${c ? mixText(data.acts, c.mix) : 'kommt hier nicht vor'}`} onClick={() => onSel(lab)}>
            <span>{lab}</span><small>{c ? ACT[data.acts[c.mix.indexOf(Math.max(...c.mix))]][1] : ''}</small>
          </button>
        );
      })}
    </div>
  </>);
}

const handText = l => l.length === 2 ? 'Paar' : l[2] === 's' ? 'gleiche Farbe (suited)' : 'verschiedene Farben (offsuit)';
function HandDetail({ data, label }) {
  const c = data.cells.find(x => x?.label === label);
  return (
    <section className="box" aria-live="polite">
      <h3>{label} <span className="muted" style={{ fontWeight: 400 }}>· {handText(label)}</span></h3>
      {!c ? <p>Diese Hand kommt hier (fast) nie vor: Der {data.pos} hätte sie vorher anders gespielt, oder ihre Karten liegen auf dem Board oder passen nicht zur gewählten Ansicht.</p> : (<>
        <table className="lesson-table">
          <thead><tr><th scope="col">Aktion</th><th scope="col">Anteil</th><th scope="col">EV</th></tr></thead>
          <tbody>{data.acts.map((a, k) => <tr key={a}><th scope="row"><span className="swatch" style={{ background: tint(a) }} /> {ACT[a][0]}</th><td>{pct(c.mix[k])}</td><td>{sg(c.ev[k])} BB</td></tr>)}</tbody>
        </table>
        <p>Equity <b>{nf(c.eq * 100, 1)} %</b> {data.eqVs}.{data.need !== null && <> Nötig für einen Call: <b>{nf(data.need * 100, 1)} %</b>.</>}</p>
        <p className="muted" style={{ fontSize: '.85rem' }}>Mittel über {c.n} {c.n === 1 ? 'Kombo' : 'Kombos'} (genaue Karten). Einzelne Kombos können anders gespielt werden. Der EV gilt für die ganze Hand samt früherer Einsätze.</p>
      </>)}
    </section>
  );
}

// ---------- 3. Fragen ----------

function Quiz({ lesson, onPassed, onNext }) {
  const [given, setGiven] = useState({});
  const qs = lesson.questions, n = Object.keys(given).length, good = qs.filter((q, i) => given[i] === q.right).length;
  const first = useRef(null);
  // Der Knopf verschwindet beim Zurücksetzen: Fokus und Ansicht wandern zur ersten Frage
  const again = () => { setGiven({}); first.current?.focus({ preventScroll: true }); first.current?.scrollIntoView({ block: 'start' }); };
  const pick = (i, k) => {
    if (given[i] !== undefined) return;
    const next = { ...given, [i]: k };
    setGiven(next);
    if (qs.every((q, j) => next[j] === q.right)) onPassed();
  };
  return (<>
    {qs.map((q, i) => {
      const a = given[i], done = a !== undefined;
      return (
        <section className="box quiz-question" key={i} ref={i ? undefined : first} tabIndex={-1} aria-labelledby={`frage-${i}`}>
          <span className="eyebrow">Frage {i + 1} von {qs.length}</span>
          <h3 id={`frage-${i}`}>{q.q}</h3>
          <div className="quiz-options">
            {q.options.map((o, k) => (
              <button key={k} className={'btn' + (done && k === q.right ? ' right' : done && k === a ? ' wrong' : '')} aria-disabled={done} aria-pressed={k === a} onClick={() => pick(i, k)}>
                {o}{done && k === q.right ? <b> ✓ richtig</b> : done && k === a ? <b> ✗ deine Wahl</b> : null}
              </button>
            ))}
          </div>
          <div aria-live="polite">{done && <div className={'feedback ' + (a === q.right ? 'good' : 'bad')}><p className="verdict">{a === q.right ? 'Richtig.' : 'Nicht ganz.'}</p><p>{q.why}</p></div>}</div>
        </section>
      );
    })}
    <div role="status">{n === qs.length && <p>{good === qs.length ? 'Alle drei richtig, Fragen bestanden.' : `${good} von ${qs.length} richtig. Für den Abschluss brauchst du alle drei; du kannst es beliebig oft versuchen.`}</p>}</div>
    <div className="actions" style={{ justifyContent: 'flex-start' }}>
      {n === qs.length && good < qs.length && <button className="btn" onClick={again}>Fragen noch einmal</button>}
      <button className={'btn' + (n === qs.length ? ' primary' : '')} onClick={onNext}>Jetzt üben</button>
    </div>
  </>);
}

// ---------- 4. Üben ----------

function Practice({ lesson, ctx, progress, onQuiz }) {
  const [spots, setSpots] = useState(() => practiceSpots(ctx, lesson.id));
  const [at, setAt] = useState(0), [choice, setChoice] = useState(null), [results, setResults] = useState([]);
  const top = useRef(null);
  const good = results.filter(r => GOOD.has(r.q)).length, loss = results.reduce((a, r) => a + r.loss, 0);
  const pick = k => {
    if (choice !== null) return;
    const spot = spots[at], r = answer(spot, k), all = [...results, r];
    setChoice(k); setResults(all);
    track(spot.kind, spot.node, r.q, r.loss); // Situations-Statistik, ohne Rating
    if (all.length === PRACTICE_N) saveStep(lesson.id, { best: all.filter(x => GOOD.has(x.q)).length });
  };
  const show = () => { top.current?.focus({ preventScroll: true }); top.current?.scrollIntoView({ block: 'start' }); };
  const next = () => { setChoice(null); setAt(at + 1); show(); };
  const again = () => { setSpots(practiceSpots(ctx, lesson.id)); setAt(0); setChoice(null); setResults([]); show(); };
  const spot = spots[at];
  return (
    <div ref={top} tabIndex={-1} className="lesson">
      {spot ? (<>
        <p>{lesson.practiceText}</p>
        <div className="game">
          <div className="game-main">
            <div className="matchbar"><span>Spot <b>{at + 1}</b> von {PRACTICE_N}</span><span>{spotTitle(spot.key)}</span>{results.length > 0 && <span>Richtig <b>{good}</b> von {results.length}</span>}</div>
            <progress className="progress" max={PRACTICE_N} value={results.length} aria-label="Fortschritt der Übung" />
            <SpotTable spot={spot} />
            {choice === null ? <SpotChoices spot={spot} onPick={pick} /> : <div className="actions"><button className="btn primary" autoFocus onClick={next}>{at + 1 < PRACTICE_N ? 'Nächster Spot' : 'Zur Zusammenfassung'}</button></div>}
          </div>
          <aside className="game-side">
            {choice !== null ? <SpotFeedback spot={spot} choice={choice} /> : (
              <section className="box"><h3>So geht’s</h3><p className="muted">Entscheide, dann siehst du die EVs aller Optionen und wie das Gleichgewicht deine Hand spielt. Die Antworten zählen für deine Statistik, dein Rating ändert sich nicht. Das Ergebnis der Übung wird nach dem zehnten Spot gespeichert.</p></section>
            )}
          </aside>
        </div>
      </>) : <Summary lesson={lesson} good={good} loss={loss} progress={progress} onAgain={again} onQuiz={onQuiz} />}
    </div>
  );
}

function Summary({ lesson, good, loss, progress, onAgain, onQuiz }) {
  const next = LESSON_LIST[LESSON_LIST.findIndex(l => l.id === lesson.id) + 1];
  return (<>
    <section className="box">
      <h2>{lessonDone(progress) ? 'Lektion abgeschlossen' : 'Übung geschafft'}</h2>
      <p><b>{good} von {PRACTICE_N}</b> Entscheidungen richtig, im Schnitt <b>{nf(loss / PRACTICE_N)} BB</b> EV-Verlust. Deine beste Übung: {progress?.best ?? good} von {PRACTICE_N}.</p>
      {!progress?.quiz && <p>Zum Abschluss fehlen noch die drei Kontrollfragen. <button className="reset" onClick={onQuiz}>Zu den Fragen</button></p>}
      <h3>Das nimmst du mit</h3>
      <ul>{lesson.takeaways.map(t => <li key={t}>{t}</li>)}</ul>
      <div className="actions" style={{ justifyContent: 'flex-start' }}>
        {next ? <Link className="btn primary" to={`/lernen/lektion/${next.id}`}>Nächste Lektion: {next.title}</Link> : <Link className="btn primary" to="/training/river">Weiter ins River-Training</Link>}
        <button className="btn" onClick={onAgain}>Zehn neue Spots</button>
        <Link className="btn" to="/lernen">Zur Übersicht</Link>
      </div>
    </section>
    <Limits list={lesson.limits} />
  </>);
}
