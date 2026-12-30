import {caveCanStand} from '../shared/simulation/cave.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CloseCode, matchMaker } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import {
  COMMAND_MESSAGE, PROTOCOL_VERSION, ROOM_NAME, RESULT_MESSAGE,
} from '../shared/protocol/index.js';
import { FACILITY } from '../shared/simulation/facility.js';
import { createServer } from './server.js';

async function waitFor(condition) {
  for (let attempt = 0; attempt < 150; attempt++) {
    if (condition()) return;
    await delay(20);
  }
  assert.fail('Timed out waiting for room update');
}

test('SDK clients share storage, construction and waves while keeping separate zones and backpacks', { timeout: 15000 }, async t => {
  const { server, transport } = createServer({ gracefullyShutdown: false });
  await server.listen(0, '127.0.0.1');
  t.after(() => server.gracefullyShutdown(false));

  const endpoint = `http://127.0.0.1:${transport.server.address().port}`;
  const options = { version: PROTOCOL_VERSION };
  const host = new Client(endpoint);
  await assert.rejects(() => host.create(ROOM_NAME, { version: -1 }), /Несовместимая версия/);
  const first = await host.create(ROOM_NAME, options);
  const second = await new Client(endpoint).joinById(first.roomId, options);
  const firstResults = [];
  const secondResults = [];
  first.onMessage(RESULT_MESSAGE, result => firstResults.push(result));
  second.onMessage(RESULT_MESSAGE, result => secondResults.push(result));

  await waitFor(() => first.state?.players?.size === 2 && second.state?.bags?.has(second.sessionId));
  assert.deepEqual([...first.state.bags.keys()], [first.sessionId]);
  assert.deepEqual([...second.state.bags.keys()], [second.sessionId]);

  const [unitId] = [...first.state.units].find(([, unit]) => unit.kind === 'crate');
  const transfer = { type: 'transfer', unitId, resource: 'ore', quantity: 1 };
  first.send(COMMAND_MESSAGE, { ...transfer, id: 1, direction: 'deposit' });
  await waitFor(() => first.state.units.get(unitId).ore === 1 && second.state.units.get(unitId).ore === 1);
  assert.equal(first.state.bags.get(first.sessionId).ore, 3);

  first.send(COMMAND_MESSAGE, { ...transfer, id: 2, direction: 'withdraw' });
  second.send(COMMAND_MESSAGE, { ...transfer, id: 1, direction: 'withdraw' });
  await waitFor(() => firstResults.length === 2 && secondResults.length === 1);
  assert.equal(firstResults[1].moved + secondResults[0].moved, 1);
  await waitFor(() => first.state.units.get(unitId).ore === 0 && second.state.units.get(unitId).ore === 0);

  const oldX = second.state.players.get(first.sessionId).x;
  first.send(COMMAND_MESSAGE, { type: 'move', x: 1, y: 0 });
  await waitFor(() => second.state.players.get(first.sessionId).x > oldX);
  const sessionId = first.sessionId;
  const bagBeforeDrop = first.state.bags.get(sessionId).ore;
  first.reconnection.minUptime = 0;
  let reconnected = false;
  first.onReconnect(() => { reconnected = true; });
  first.connection.close(CloseCode.MAY_TRY_RECONNECT);
  await waitFor(() => !second.state.players.get(sessionId).connected);
  await waitFor(() => reconnected && second.state.players.get(sessionId).connected);
  assert.equal(first.sessionId, sessionId);
  assert.equal(first.state.bags.get(sessionId).ore, bagBeforeDrop);

  first.send(COMMAND_MESSAGE, { type: 'build', id: 3, kind: 'belt', x: 1152, y: 992, dir: 2, portLane: 0 });
  await waitFor(() => firstResults.length === 3);
  assert.equal(firstResults[2].error, null);
  const addedUnit = state => [...state.units].find(([, unit]) => unit.x === 1152 && unit.y === 992);
  await waitFor(() => addedUnit(first.state) && addedUnit(second.state));
  assert.equal(first.state.bags.get(sessionId).stock.belt, 19);
  assert.equal(second.state.bags.get(second.sessionId).stock.belt, 20);

  const localRoom = matchMaker.getLocalRoomById(first.roomId);
  const guest = localRoom.match.players.get(second.sessionId);
  Object.assign(guest, FACILITY.entrance);
  second.send(COMMAND_MESSAGE, { type: 'door', id: 2 });
  await waitFor(()=>secondResults.length===2);
  assert.equal(secondResults[1].error,'wrong-zone');
  assert.equal(second.state.players.get(second.sessionId).zone,'surface');
  Object.assign(guest,localRoom.match.terrain.entry);
  second.send(COMMAND_MESSAGE,{type:'cave-door',id:3});
  await waitFor(()=>first.state.players.get(second.sessionId).zone==='cave');
  assert.equal(first.state.players.get(sessionId).zone, 'surface');

  first.send(COMMAND_MESSAGE, { type: 'start-wave', id: 4 });
  await waitFor(() => first.state.enemies.size === 2 && second.state.enemies.size === 2);
  assert.equal(second.state.phase, 'wave');

  await first.leave();
  await waitFor(() => !second.state.players.has(sessionId));
  await second.leave();
});

test('two connected players see the same cave and a vein is awarded only once', { timeout: 15000 }, async t => {
  const { server, transport } = createServer({ gracefullyShutdown: false });
  await server.listen(0, '127.0.0.1');
  t.after(() => server.gracefullyShutdown(false));
  const endpoint = `http://127.0.0.1:${transport.server.address().port}`;
  const first = await new Client(endpoint).create(ROOM_NAME, {version: PROTOCOL_VERSION,seed:8237});
  const second = await new Client(endpoint).joinById(first.roomId, {version: PROTOCOL_VERSION});
  await waitFor(() => first.state?.players?.size === 2);
  const room = matchMaker.getLocalRoomById(first.roomId);
  const a = room.match.players.get(first.sessionId);
  const b = room.match.players.get(second.sessionId);
  Object.assign(a,room.match.terrain.entry);
  Object.assign(b,room.match.terrain.entry);
  first.send(COMMAND_MESSAGE,{type:'cave-door',id:1});
  second.send(COMMAND_MESSAGE,{type:'cave-door',id:1});
  await waitFor(() => first.state.players.get(first.sessionId).zone === 'cave' &&
    second.state.players.get(second.sessionId).zone === 'cave');
  // Choose an actual reachable vein near the landing. The previous fixture
  // teleported to the centre of a random far-away crystal, where new fauna
  // or vents can legitimately cancel mining. Test atomic mining, not combat.
  const cave=room.match.cave;
  const vein=cave.veins.filter(v=>!v.excavation&&!v.sealed).sort((a,b)=>Math.hypot(a.x-cave.layout.exit.x,a.y-cave.layout.exit.y)-Math.hypot(b.x-cave.layout.exit.x,b.y-cave.layout.exit.y))[0];
  const near=Array.from({length:8},(_,i)=>({x:vein.x+Math.cos(i*Math.PI/4)*34,y:vein.y+Math.sin(i*Math.PI/4)*34})).find(p=>caveCanStand(cave.layout,cave.veins,p.x,p.y)&&cave.vents.every(v=>Math.hypot(p.x-v.x,p.y-v.y)>55));
  assert.ok(near);Object.assign(a,near);Object.assign(b,near);
  first.send(COMMAND_MESSAGE,{type:'mine',id:2,targetId:null});
  second.send(COMMAND_MESSAGE,{type:'mine',id:2,targetId:null});
  await waitFor(() => !JSON.parse(first.state.cave).veins.some(v=>v.id===vein.id) &&
    !JSON.parse(second.state.cave).veins.some(v=>v.id===vein.id));
  assert.equal(first.state.bags.get(first.sessionId).crystal+
    second.state.bags.get(second.sessionId).crystal,2);
  await first.leave();
  await second.leave();
});
