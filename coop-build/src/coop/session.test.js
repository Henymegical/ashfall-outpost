import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { connectLocal } from './local-session.js';

async function waitFor(condition) {
  for (let attempt = 0; attempt < 50 && !condition(); attempt++) await delay(10);
  assert.ok(condition(), 'Timed out waiting for local snapshot');
}

test('client can exercise movement and storage without a running server', { timeout: 2000 }, async t => {
  let snapshot;
  const results = [];
  const session = connectLocal({
    onSnapshot: state => { snapshot = state; },
    onResult: result => results.push(result),
  });
  t.after(() => session.close());

  const [unitId] = Object.entries(snapshot.units).find(([, unit]) => unit.kind === 'crate');
  assert.equal(snapshot.bag.ore, 4);
  session.send({ type: 'transfer', id: 1, unitId, direction: 'deposit', resource: 'ore', quantity: 1 });
  await waitFor(() => results.length > 0);
  assert.deepEqual(results[0], { id: 1, moved: 1, error: null });
  assert.equal(snapshot.bag.ore, 3);
  assert.equal(snapshot.units[unitId].ore, 1);

  const x = snapshot.players[session.playerId].x;
  session.send({ type: 'move', x: 1, y: 0 });
  await waitFor(() => snapshot.players[session.playerId].x !== x);
  assert.ok(snapshot.players[session.playerId].x > x);
});
