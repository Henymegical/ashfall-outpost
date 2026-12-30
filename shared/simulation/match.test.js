import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseCommand, TRANSFER } from '../protocol/index.js';
import { addPlayer, applyCommand, createMatch, removePlayer, setConnected, stepMatch, transferCargo } from './match.js';
import { FACILITY } from './facility.js';
import { project } from './projection.js';
import { propId } from './world.js';
import { unit, supply } from './factory.js';

test('players compete for the same cargo, while rooms and bags are independent', () => {
  const match = createMatch();
  const otherMatch = createMatch();
  const first = addPlayer(match, 'first');
  const second = addPlayer(match, 'second');
  const storage = match.units.find(unit => unit.kind === 'crate');
  const request = { unitId: propId(storage), direction: 'withdraw', resource: 'ore', quantity: 1 };

  storage.ore = 1;
  assert.equal(transferCargo(match, first, request).moved, 1);
  assert.equal(transferCargo(match, second, request).moved, 0);
  assert.equal(first.bag.ore, 5);
  assert.equal(second.bag.ore, 4);
  assert.equal(otherMatch.unitsById.get(request.unitId).ore, 0);
  second.y = 500;
  assert.equal(transferCargo(match, second, request).error, 'out-of-range');
});

test('match movement consumes input and stops on disconnect', () => {
  const match = createMatch();
  const player = addPlayer(match, 'player');
  const initialX = player.x;
  player.input = { x: 1, y: 0 };
  stepMatch(match);
  assert.ok(player.x > initialX);
  assert.equal(player.moving, true);
  setConnected(player, false);
  const position = { x: player.x, y: player.y };
  setConnected(player, true);
  stepMatch(match);
  assert.deepEqual({ x: player.x, y: player.y }, position);
});

test('protocol rejects invalid quantities and ignores untrusted identity fields', () => {
  const request = {
    type: TRANSFER, id: 1, unitId: 'crate', direction: 'withdraw', resource: 'ore', quantity: 1,
  };
  assert.deepEqual(parseCommand({ ...request, playerId: 'another-player' }), request);
  for (const quantity of [-1, 0, 0.5, Infinity, '1']) {
    assert.equal(parseCommand({ ...request, quantity }), null);
  }
  assert.equal(parseCommand({ type: 'move', x: NaN, y: 0 }), null);
});

test('building, dismantling and repair use player stock and a common grid', () => {
  const match = createMatch();
  const first = addPlayer(match, 'first');
  const second = addPlayer(match, 'second');
  const build = { type: 'build', kind: 'belt', x: 1152, y: 992, dir: 2, portLane: 0 };
  assert.equal(applyCommand(match, first, build).error, null);
  assert.equal(first.stock.belt, 4);
  assert.equal(applyCommand(match, second, build).error, 'occupied');
  assert.equal(second.stock.belt, 5);
  const [id, belt] = [...match.unitsById].find(([, unit]) => unit.x === build.x && unit.y === build.y);
  assert.equal(applyCommand(match, second, { type: 'rotate', unitId: id }).error, null);
  assert.equal(belt.dir, 3);
  assert.equal(applyCommand(match, first, { type: 'power', unitId: id }).error, null);
  assert.equal(belt.powered, false);
  belt.hp = 50;
  assert.equal(applyCommand(match, first, { type: 'repair' }).error, null);
  assert.equal(belt.hp, 85);
  assert.equal(first.bag.ore, 2);
  assert.equal(applyCommand(match, second, { type: 'demolish', unitId: id }).error, null);
  assert.equal(second.stock.belt, 6);
  assert.equal(match.unitsById.has(id), false);
  assert.equal(applyCommand(match, second, build).error, null);
  assert.equal(match.units.find(unit => unit.x === build.x && unit.y === build.y).hp, 85);
});

test('manual mining consumes a shared ore cell and crafting spends only the actor’s materials', () => {
  const match = createMatch();
  const first = addPlayer(match, 'first');
  const second = addPlayer(match, 'second');
  const cell = match.oreCells.find(prop => prop.x === 1312 && prop.y === 1088);
  Object.assign(first, { x: cell.x + 16, y: cell.y - 16 });
  const start = cell.reserve;
  assert.equal(applyCommand(match, first, { type: 'mine', targetId: null }).error, null);
  applyCommand(match, first, { type: 'mine-stop' });
  for (let elapsed = 0; elapsed < 1100; elapsed += 50) stepMatch(match);
  assert.equal(cell.reserve, start - 1);
  assert.equal(first.bag.ore, 5);
  assert.equal(second.bag.ore, 4);
  first.bag.metal = 1;
  assert.deepEqual(applyCommand(match, first, { type: 'craft', kind: 'belt', quantity: 1 }), { moved: 2, error: null });
  assert.equal(first.stock.belt, 7);
  assert.equal(first.bag.metal, 0);
  assert.equal(second.stock.belt, 5);
});

test('players in the complex are isolated while production and waves keep ticking on the surface', () => {
  const match = createMatch();
  for(const building of [unit('machine',1344,960),unit('drill',1216,1088)]){
    match.units.push(building);
    match.props.push(building);
    match.unitsById.set(propId(building),building);
  }
  match.online=supply(match.units);
  const explorer = addPlayer(match, 'explorer');
  const defender = addPlayer(match, 'defender');
  Object.assign(explorer, FACILITY.entrance);
  assert.equal(applyCommand(match, explorer, { type: 'door' }).error, null);
  assert.equal(explorer.zone, 'facility');
  assert.equal(defender.zone, 'surface');
  assert.equal(applyCommand(match, explorer, { type: 'start-wave' }).error, 'wrong-zone');
  assert.equal(applyCommand(match, defender, { type: 'start-wave' }).error, null);
  assert.equal(match.enemies.length, 2);
  const elapsed = match.units.find(unit => unit.kind === 'drill').elapsed;
  stepMatch(match);
  assert.equal(match.time, 50);
  assert.ok(match.units.find(unit => unit.kind === 'drill').elapsed > elapsed);
  Object.assign(explorer, FACILITY.door);
  assert.equal(applyCommand(match, explorer, { type: 'door' }).error, null);
  assert.equal(explorer.zone, 'surface');
});

test('server shots damage foes, end a wave and support restarting the same room', () => {
  const match = createMatch();
  const player = addPlayer(match, 'first');
  const other = addPlayer(match, 'second');
  applyCommand(match, player, { type: 'start-wave' });
  match.wave = 3;
  const foe = match.enemies[0];
  match.enemies = [foe];
  Object.assign(foe, { x: player.x + 65, y: player.y, health: 1 });
  const aim = project(foe.x, foe.y);
  aim.y -= 9;
  assert.equal(applyCommand(match, player, { type: 'equip' }).error, null);
  assert.equal(applyCommand(match, player, { type: 'fire', ...aim }).error, 'weapon-stowed');
  applyCommand(match, player, { type: 'equip' });
  assert.equal(applyCommand(match, player, { type: 'fire', ...aim }).error, null);
  assert.equal(applyCommand(match, player, { type: 'fire', ...aim }).error, 'cooldown');
  for (let i = 0; i < 10; i++) stepMatch(match);
  assert.equal(match.phase, 'prepare');
  assert.equal(applyCommand(match, player, { type: 'restart' }).error, 'match-running');
  match.phase = 'lost';
  other.stock.belt = 1;
  assert.equal(applyCommand(match, player, { type: 'restart' }).error, null);
  assert.equal(match.phase, 'prepare');
  assert.equal(match.epoch, 1);
  assert.deepEqual([...match.players.keys()], ['first', 'second']);
  assert.equal(match.players.get('second').stock.belt, 5);
});

test('the core pauses waves while carried and passes to a teammate if the carrier leaves', () => {
  const match = createMatch();
  const carrier = addPlayer(match, 'first');
  const teammate = addPlayer(match, 'second');
  const [id, core] = [...match.unitsById].find(([, unit]) => unit.kind === 'relay');
  assert.equal(applyCommand(match, carrier, { type: 'demolish', unitId: id }).error, null);
  assert.equal(match.hasCore, false);
  assert.equal(match.online, false);
  assert.equal(applyCommand(match, teammate, { type: 'start-wave' }).error, 'wave-unavailable');
  const timeLeft = match.nextWaveAt - match.time;
  stepMatch(match);
  assert.equal(match.nextWaveAt - match.time, timeLeft);
  removePlayer(match, 'first');
  assert.equal(teammate.stock.relay, 1);
  assert.equal(applyCommand(match, teammate, {
    type: 'build', kind: 'relay', x: core.x, y: core.y, dir: 2, portLane: 0,
  }).error, null);
  assert.equal(match.hasCore, true);
  assert.equal(match.online, false);
});

test('destroying the core ends and freezes the room for all players', () => {
  const match = createMatch();
  const player = addPlayer(match, 'first');
  Object.assign(player, { zone: 'facility' });
  assert.equal(applyCommand(match, player, { type: 'start-wave' }).error, 'wrong-zone');
  match.phase = 'wave';
  const core = match.units.find(building => building.kind === 'relay');
  match.coreHealth = 10;
  match.enemies.push({ x: core.x + core.w / 2, y: core.y + core.h / 2, health: 3, attackAt: 0 });
  stepMatch(match);
  assert.equal(match.phase, 'lost');
  assert.equal(match.coreHealth, 0);
  assert.equal(match.enemies.length, 0);
  const time = match.time;
  stepMatch(match);
  assert.equal(match.time, time);
});


test('room power override is explicit, persistent across construction, and isolated from other rooms',()=>{
 const m=createMatch(),p=addPlayer(m,'tester'),other=createMatch();
 const action=enabled=>parseCommand({type:'power-override',id:1,enabled});
 assert.equal(parseCommand({type:'power-override',id:1,enabled:'yes'}),null);
 assert.equal(m.powerOverride,false);assert.equal(m.online,false);
 assert.equal(applyCommand(m,p,action(true)).error,null);assert.equal(m.powerOverride,true);assert.equal(m.online,true);
 assert.ok(m.units.every(u=>u.powered));assert.equal(other.powerOverride,false);
 assert.equal(applyCommand(m,p,{type:'build',kind:'belt',x:1152,y:992,dir:2,portLane:0}).error,null);
 const belt=m.units.find(u=>u.kind==='belt');assert.equal(belt.powered,true);
 assert.equal(applyCommand(m,p,action(false)).error,null);assert.equal(m.powerOverride,false);assert.equal(m.online,false);
 assert.equal(belt.powered,false);assert.equal(belt.enabled,true);
});
import {sampleSite} from './expedition.js';
import {projectMatch} from '../protocol/match-state.js';

test('authoritative sample delivery survives reconnect and is installed once by either explorer',()=>{
 const m=createMatch(0,8237),a=addPlayer(m,'a'),b=addPlayer(m,'b'),site=sampleSite(m.cave.layout);m.expedition.stage='available';
 const cmd=(p,type)=>applyCommand(m,p,{type,id:1}).error;
 assert.equal(cmd(a,'sample-claim'),'wrong-zone');
 Object.assign(a,{x:site.x,y:site.y,zone:'cave'});Object.assign(b,{x:site.x,y:site.y,zone:'cave'});
 assert.equal(cmd(a,'sample-claim'),null);assert.equal(cmd(b,'sample-claim'),'sample-unavailable');
 setConnected(a,false);setConnected(a,true);
 assert.deepEqual(JSON.parse(projectMatch(m).cave).expedition,{stage:'carried',carrier:'a'});
 Object.assign(b,m.cave.layout.exit);assert.equal(cmd(b,'cave-door'),null);assert.equal(m.expedition.stage,'carried');
 Object.assign(a,m.cave.layout.exit);assert.equal(cmd(a,'cave-door'),null);assert.equal(m.expedition.stage,'delivered');
 const core=m.units.find(p=>p.kind==='relay');Object.assign(b,{x:core.x+core.w/2,y:core.y+core.h+20});
 assert.equal(cmd(b,'scanner'),null);assert.equal(m.expedition.stage,'installed');assert.equal(m.scanner,0);
 assert.equal(cmd(b,'scanner'),'materials');
 assert.equal(JSON.parse(projectMatch(m).cave).expedition.stage,'installed');
 assert.equal(parseCommand({type:'sample-claim',id:10,carrier:'b'}).type,'sample-claim');
});
test('permanent departure releases a carried sample for another explorer',()=>{
 const m=createMatch(0,54),a=addPlayer(m,'a'),b=addPlayer(m,'b'),site=sampleSite(m.cave.layout);m.expedition.stage='available';
 Object.assign(a,{x:site.x,y:site.y,zone:'cave'});Object.assign(b,{x:site.x,y:site.y,zone:'cave'});
 assert.equal(applyCommand(m,a,{type:'sample-claim'}).error,null);removePlayer(m,'a');
 assert.equal(m.expedition.stage,'available');assert.equal(applyCommand(m,b,{type:'sample-claim'}).error,null);
});

test('server rejects dismantling before cargo or equipment loss when biogel does not fit',()=>{
 const m=createMatch();const p=addPlayer(m,'carrier');const c=m.units.find(u=>u.kind==='crate');const id=propId(c);
 c.medgel=2;c.ore=6;p.bag.medgel=2;const stock=p.stock.crate,ore=p.bag.ore;
 const command={type:'demolish',unitId:id};
 assert.equal(applyCommand(m,p,command).error,'cargo-wont-fit');
 assert.equal(m.unitsById.get(id),c);assert.equal(c.medgel,2);assert.equal(c.ore,6);assert.equal(p.stock.crate,stock);assert.equal(p.bag.ore,ore);assert.equal(p.bag.medgel,2);assert.equal(p.savedHp.crate,undefined);
 p.bag.medgel=1;assert.equal(applyCommand(m,p,command).error,null);assert.equal(p.stock.crate,stock+1);assert.equal(p.bag.medgel,3);assert.equal(p.bag.ore,ore+6);assert.equal(m.unitsById.has(id),false);
});

test('full biogel backpack does not affect dismantling a crate holding only ordinary materials',()=>{
 const m=createMatch();const p=addPlayer(m,'carrier');const c=m.units.find(u=>u.kind==='crate');const id=propId(c);
 p.bag.medgel=3;c.ore=8;c.metal=4;const stock=p.stock.crate,ore=p.bag.ore;
 assert.equal(applyCommand(m,p,{type:'demolish',unitId:id}).error,null);assert.equal(p.bag.ore,ore+8);assert.equal(p.bag.metal,4);assert.equal(p.bag.medgel,3);assert.equal(p.stock.crate,stock+1);assert.equal(m.unitsById.has(id),false);
});
