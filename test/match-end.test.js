// Begründung im Ergebnis eines Online-Matches: eigener Platz („Du“) und Name des Gegners, von beiden Plätzen aus.
import test from 'node:test';
import assert from 'node:assert/strict';
import { endText } from '../src/web/matchEnd.js';

const CASES = {
  bust: ['Du hast keine Chips mehr.', 'Alex hat keine Chips mehr.'],
  forfeit: ['Du warst länger als 60 Sekunden nicht verbunden. Das zählt als Aufgabe.', 'Alex war länger als 60 Sekunden nicht verbunden. Das zählt als Aufgabe.'],
  resign: ['Du hast aufgegeben.', 'Alex hat aufgegeben.'],
};

for (const [reason, [mine, theirs]] of Object.entries(CASES)) {
  test(`Match-Ende ${reason}: Satz stimmt für „Du“ und für den Gegner`, () => {
    for (const seat of [0, 1]) {
      // Ohne festen Verlierer (keine Chips mehr) folgt er aus dem Chipstand.
      const result = loser => reason === 'bust' ? { reason, loser: null, chipsLead: 1 - loser } : { reason, loser, chipsLead: null };
      assert.equal(endText(result(seat), seat, 'Alex'), mine);
      assert.equal(endText(result(1 - seat), seat, 'Alex'), theirs);
    }
  });
}

test('Match-Ende: ein Gegner namens „Du“ bleibt in der dritten Person', () => {
  assert.equal(endText({ reason: 'resign', loser: 1, chipsLead: null }, 0, 'Du'), 'Du hat aufgegeben.');
});

test('Match-Ende ohne Verlierer nennt niemanden', () => {
  for (const reason of ['limit', 'hands', 'abandoned']) assert.doesNotMatch(endText({ reason, loser: null, chipsLead: null }, 0, 'Alex'), /Alex|Du |undefined/);
});
