// Begründung im Ergebnis eines Heads-up-Matches, aus Sicht von seat.
const REASON = {
  bust: (me, opp) => `${me ? 'Du hast' : `${opp} hat`} keine Chips mehr.`,
  limit: () => 'Nach 40 Händen endet das Match; es zählt der Chipstand.',
  hands: () => 'Alle zehn Hände sind gespielt.',
  forfeit: (me, opp) => `${me ? 'Du warst' : `${opp} war`} länger als 60 Sekunden nicht verbunden. Das zählt als Aufgabe.`,
  resign: (me, opp) => `${me ? 'Du hast' : `${opp} hat`} aufgegeben.`,
  abandoned: () => 'Beide Spieler waren nicht mehr verbunden. Das Match wird nicht gewertet.',
};
const loserOf = r => r.loser ?? (r.chipsLead === null ? null : 1 - r.chipsLead);

/** Warum das Match zu Ende ist. r: record.result, seat: eigener Platz, opp: Name des Gegners. */
export const endText = (r, seat, opp) => REASON[r.reason](loserOf(r) === seat, opp);
