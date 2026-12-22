// Fehler-Training: Fehler kommen nach 1, 3, 7 und 21 Tagen wieder (Plan in src/core/schedule.js).
import { state, persist } from './store.js';
import { track, spotTitle, today } from './progress.js';
import { go } from './nav.js';
import { $, esc, cardsHTML, SLOT, nf, sg, badge, modelNote } from './dom.js';
import { QUAL } from '../core/rating.js';
import { INTERVALS, answer as schedule, dueItems, laterItems, nextDue, dueText, isDue, itemKey, stageCounts, trimDone } from '../core/schedule.js';

const STAGES = INTERVALS.length;
let current = null;
let early = false;            // „Trotzdem üben“ gewählt
const practised = new Set();  // in dieser Runde geübt; kommt vorzeitig zuletzt wieder
export let filter = 'all';
export const setFilter = f => { filter = f; };
/** Neue Runde: Vorzeitiges Üben gilt nur für die Situation, in der es gewählt wurde. */
const newRound = f => { filter = f; early = false; practised.clear(); };
const RV = () => state.review;
const title = k => esc(spotTitle(k)); // spotTitle gibt unbekannte Schlüssel unverändert zurück
const inFilter = () => RV().items.filter(i => filter === 'all' || i.spot === filter);

function renderHead(now = new Date()) {
  const rv = RV(), open = rv.items.length, due = dueItems(rv.items, now);
  $('rq-stats').innerHTML = `<div class="stat"><span class="k">Heute fällig</span><span class="v">${due.length}</span><span class="d">von ${open} offenen</span></div>
    <div class="stat"><span class="k">Heute geübt</span><span class="v">${rv.today && rv.today.d === today(now) ? Number(rv.today.n) || 0 : 0}</span><span class="d">Wiederholungen</span></div>
    <div class="stat"><span class="k">Stufen</span>${stageCounts(rv.items).map((n, b) => `<span class="d">Stufe ${b + 1} (${INTERVALS[b]} ${INTERVALS[b] === 1 ? 'Tag' : 'Tage'}): <b>${n}</b></span>`).join('')}</div>
    <div class="stat"><span class="k">Gemeistert</span><span class="v">${Number(rv.mastered) || 0}</span><span class="d">auch nach 21 Tagen richtig gelöst</span></div>`;
  const count = list => list.reduce((c, i) => { c[i.spot] = (c[i.spot] || 0) + 1; return c; }, {});
  const counts = count(rv.items), dueBy = count(due), label = (n, d) => d ? `${n}, ${d} fällig` : n;
  const sel = $('rq-filter');
  sel.innerHTML = `<option value="all">Alle Situationen (${label(open, due.length)})</option>` + Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<option value="${esc(k)}">${title(k)} (${label(n, dueBy[k])})</option>`).join('');
  sel.value = filter;
}
/** Fällige zuerst; vorzeitig nur auf Wunsch, dann jede Situation einmal, bevor eine wiederkommt. */
function pick(now) {
  const pool = inFilter(), due = dueItems(pool, now);
  if (due.length || !early) return due[0] || null;
  const later = laterItems(pool, now);
  let rest = later.filter(i => !practised.has(itemKey(i)));
  if (!rest.length) {
    practised.clear();
    rest = later.length > 1 && current ? later.filter(i => itemKey(i) !== itemKey(current)) : later;
  }
  return rest[0] || null;
}
export function reviewNew() {
  const now = new Date();
  if (filter !== 'all' && !inFilter().length) filter = 'all'; // letzte Situation dieser Art gemeistert
  current = pick(now); renderHead(now);
  $('rq-fb').innerHTML = '';
  if (!current) { renderNothing(now); return; }
  const q = current;
  $('rq-table').innerHTML = `<span class="label">${title(q.spot)} · Stufe ${q.box + 1} von ${STAGES}${isDue(q, now) ? '' : ' · vorzeitig'}</span>
    ${q.seq ? `<span style="font-size:.9rem">${esc(q.seq)}</span>` : ''}
    ${q.board.length ? `<div class="row">${cardsHTML(q.board)}${q.board.length === 3 ? SLOT + SLOT : ''}</div>` : ''}
    <span class="potline">Pot ${nf(q.pot, 2)} BB</span>
    <div class="seat"><div class="row">${cardsHTML(q.me)}</div><span class="label">Du · ${esc(q.pos)}</span>${q.extra ? `<span style="font-size:.9rem">${esc(q.extra)}</span>` : ''}</div>`;
  $('rq-prompt').innerHTML = `<b>${esc(q.face)}</b> Was ist hier richtig?`;
  const ac = $('rq-actions');
  ac.innerHTML = q.labels.map((l, k) => `<button class="btn ${/^(Fold|Check)$/.test(l) ? '' : 'primary'}" data-k="${k}">${esc(l)}</button>`).join('');
  ac.querySelectorAll('button').forEach(b => { b.onclick = () => answer(+b.dataset.k); });
}
/** Kein Fehler offen oder heute (in dieser Situation) keiner fällig. */
function renderNothing(now) {
  const rv = RV(), pool = inFilter(), others = dueItems(rv.items, now).length;
  const buttons = !pool.length ? [['arena', 'Zur Arena', 1], ['flop', 'Zum Flop-Training']]
    : [...(others ? [['all', `Alle fälligen üben (${others})`, 1]] : []), ['early', 'Trotzdem üben', !others]];
  $('rq-table').innerHTML = !pool.length
    ? `<span class="label">Keine offenen Fehler</span><p style="max-width:44ch">${rv.mastered ? 'Alles gemeistert. ' : ''}Sobald du in Arena, Duell, Flop, Turn oder River eine Ungenauigkeit, einen Fehler oder einen Patzer machst, landet die Situation hier zum Wiederholen.</p>`
    : `<span class="label">${filter === 'all' ? 'Heute ist nichts fällig' : `${title(filter)} · heute nichts fällig`}</span>
      <p style="max-width:44ch">${others ? '' : 'Für heute bist du fertig. '}Nächster Termin${filter === 'all' ? '' : ' in dieser Situation'}: <b>${dueText(nextDue(pool, now), now)}</b></p>
      <p style="max-width:44ch;font-size:.9rem">Du kannst trotzdem üben. Das zieht den Plan nicht vor: Richtig gelöst bleibt der Termin, falsch gelöst beginnt die Situation wieder bei Stufe 1.</p>`;
  $('rq-prompt').innerHTML = '';
  const ac = $('rq-actions');
  ac.innerHTML = buttons.map(([a, l, primary]) => `<button class="btn ${primary ? 'primary' : ''}" data-a="${a}">${l}</button>`).join('');
  const act = { arena: () => go('/spielen/arena'), flop: () => go('/training/flop'), all: () => { newRound('all'); next(); }, early: () => { early = true; next(); } };
  ac.querySelectorAll('button').forEach(b => { b.onclick = act[b.dataset.a]; });
}
/** Weiter per Knopf: Der Knopf verschwindet, deshalb wandert der Fokus zur Frage bzw. zur Meldung. */
function next() {
  reviewNew();
  const el = current ? $('rq-prompt') : $('rq-table');
  el.tabIndex = -1; el.focus({ preventScroll: true });
}
/** Trägt die Antwort in den Plan ein und liefert die Rückmeldung dazu. */
function plan(ok, now) {
  // Nach einer Synchronisierung sind Einträge neue Objekte mit neuen ids: über den Schlüssel suchen
  const rv = RV(), key = itemKey(current), i = rv.items.findIndex(x => itemKey(x) === key);
  if (i < 0) return 'Diese Situation ist inzwischen nicht mehr offen, zum Beispiel weil du sie auf einem anderen Gerät gemeistert hast.';
  const r = schedule(rv.items[i], ok, now);
  practised.add(key);
  if (r.mastered) {
    rv.items.splice(i, 1); rv.mastered++; rv.done = trimDone([...rv.done, { k: key, at: +now }]);
    return '<b>Gemeistert.</b> Auch nach 21 Tagen richtig gelöst: Die Situation verschwindet aus dem Training.';
  }
  rv.items[i] = r.item;
  const when = `<b>${dueText(r.item.due, now)}</b>`;
  if (!ok) return `Zurück auf Stufe 1 von ${STAGES}. Nächster Termin: ${when}`;
  if (r.early) return `Vorzeitig geübt, am Plan ändert sich nichts: weiter Stufe ${r.item.box + 1} von ${STAGES}. Nächster Termin: ${when}`;
  return `Jetzt Stufe ${r.item.box + 1} von ${STAGES}. Nächster Termin: ${when}`;
}
function answer(k) {
  const rv = RV(), q = current, loss = q.ev[q.best] - q.ev[k], ok = loss < .03, now = new Date(), td = today(now);
  $('rq-actions').innerHTML = ''; $('rq-prompt').innerHTML = '';
  const note = plan(ok, now);
  if (!rv.today || rv.today.d !== td) rv.today = { d: td, n: 0 }; rv.today.n++;
  persist(); track('review', q.spot, ok ? 'best' : 'mist', 0);
  const rows = q.labels.map((l, x) => `<tr class="${x === q.best ? 'best' : ''} ${x === k ? 'mine' : ''}"><td>${esc(l)}${x === k ? ' (deine Wahl)' : ''}${x === q.orig && x !== k ? ' <span class="muted">(beim ersten Mal)</span>' : ''}</td><td class="num">${sg(q.ev[x])} BB</td></tr>`).join('');
  $('rq-fb').innerHTML = `<div class="analysis"><div class="head">${badge(ok ? 'best' : loss < .3 ? 'inacc' : loss < 1 ? 'mist' : 'blun')}<span>${ok ? 'Richtig.' : `Besser wäre <b>${esc(q.labels[q.best])}</b>. EV-Verlust: <b>${nf(loss)} BB</b>.`}</span></div>
    <div style="overflow-x:auto"><table class="evt">${rows}</table></div>
    <p>Das Gleichgewicht spielt deine Hand hier so: <b>${esc(q.mix) || '–'}</b>.</p>
    <p>${note}</p>
    <p class="muted">Beim ersten Mal hattest du <b>${esc(q.labels[q.orig])}</b> gewählt (${QUAL[q.q][0]}).</p>
    ${q.model ? modelNote(esc(q.model)) : ''}
    <div><button class="btn primary" id="rq-next">Nächste Situation</button></div></div>`;
  renderHead();
  const nb = $('rq-next'); nb.onclick = next; nb.focus({ preventScroll: true });
}

export function mountReview() {
  $('rq-filter').onchange = e => { newRound(e.target.value); reviewNew(); };
  current = null; newRound(filter);
  reviewNew();
}
