import test from 'node:test';
import assert from 'node:assert/strict';
import {createTerrain,withTerrain} from './terrain.js';
import {createProps,canStand} from './world.js';
import {createSurfaceEcology,saveSurfaceEcology,advanceSurfaceEcology,baseThreat,createRaid,stepSurfaceEnemy,surfaceProfile,isRaidEnemy,persistedSurfaceEnemy,restoreSurfaceEnemy} from './surface-ecology.js';
import {createMatch,addPlayer,stepMatch} from './match.js';
import {unit,supply} from './factory.js';

const sample=(kind,x=1100,y=980)=>({id:'fixture',kind,raid:false,x,y,homeX:x,homeY:y,health:surfaceProfile(kind).health,dx:1,dy:0,attackAt:0,windupStart:0,windupUntil:0,patrolStep:0});
const field=()=>({units:[],props:[],enemies:[],players:[],dt:50,hasCore:false,wave:0});
test('territorial groups are deterministic, activate once for shared players and survive a save',()=>{
 const terrain=createTerrain(54);withTerrain(terrain,()=>{
  const a=createSurfaceEcology(terrain),b=createSurfaceEcology(terrain),props=createProps();
  const group=a.groups.find(g=>g.id==='frontier:0'),player={x:group.x,y:group.y};
  const args={...field(),props,players:[player,{x:player.x+5,y:player.y+5}]};
  assert.deepEqual(advanceSurfaceEcology(a,args),advanceSurfaceEcology(b,args));
  const activated=[...a.activated];assert.ok(activated.includes(group.id));
  const entities=advanceSurfaceEcology(createSurfaceEcology(terrain),args).spawned;
  assert.ok(entities.length>0&&entities.every(e=>canStand(e.x,e.y,props,12)&&Math.hypot(e.x-player.x,e.y-player.y)>=90));
  assert.equal(advanceSurfaceEcology(a,args).spawned.length,0);
  const loaded=createSurfaceEcology(terrain,JSON.parse(JSON.stringify(saveSurfaceEcology(a))));
  assert.deepEqual([...loaded.activated],activated);assert.equal(advanceSurfaceEcology(loaded,args).spawned.length,0);
  assert.equal(new Set(entities.map(e=>e.id)).size,entities.length);
 });
});
test('a predator telegraphs before biting, locks direction, and can be dodged; bloom is rooted',()=>{
 const enemy=sample('skitter'),player={x:enemy.x+18,y:enemy.y};
 const first=stepSurfaceEnemy(enemy,player,[],[],100,50);
 assert.equal(first.attack,null);assert.ok(enemy.windupUntil>100);
 assert.equal(stepSurfaceEnemy(enemy,player,[],[],enemy.windupUntil-20,20).attack,null);
 const dodge=stepSurfaceEnemy(enemy,{x:enemy.x-18,y:enemy.y},[],[],enemy.windupUntil,20);
 assert.equal(dodge.attack,null);
 const bloom=sample('bloom'),position={x:bloom.x+50,y:bloom.y};
 const start={x:bloom.x,y:bloom.y};stepSurfaceEnemy(bloom,position,[],[],100,50);
 assert.equal(stepSurfaceEnemy(bloom,position,[],[],bloom.windupUntil,50).attack.damage,12);
 for(let t=1000;t<6000;t+=50)stepSurfaceEnemy(bloom,{x:bloom.x+130,y:bloom.y},[],[],t,50);
 assert.deepEqual({x:bloom.x,y:bloom.y},start);
 assert.equal(stepSurfaceEnemy(sample('raider'),null,[],[],100,50).attack,null);
});
test('base activity escalates raids without requiring player combat, and no core pauses the clock',()=>{
 const terrain=createTerrain(8237);withTerrain(terrain,()=>{
  const a=createSurfaceEcology(terrain),core=unit('relay',1088,832),small=[core],big=[core,...Array.from({length:9},(_,i)=>({...unit('machine',900+i*32,1100),powered:true}))];
  const low=baseThreat(small),high=baseThreat(big,10);assert.ok(high.level>low.level&&high.interval<low.interval);
  a.raidClock=low.interval-20;
  assert.equal(advanceSurfaceEcology(a,{...field(),units:small,hasCore:false}).raidStarted,false);
  assert.equal(a.raidClock,low.interval-20);
  const raid=advanceSurfaceEcology(a,{...field(),units:small,props:[core],dt:50,hasCore:true});
  assert.equal(raid.raidStarted,true);assert.ok(raid.spawned.every(isRaidEnemy));
  const p={units:big,props:[],enemies:[],wave:6};const large=createRaid(createSurfaceEcology(terrain),p);
  assert.ok(large.length>raid.spawned.length&&large.length<=5);
  assert.deepEqual(createRaid(createSurfaceEcology(terrain),p),large);
 });
});
test('actual match: scheduled attack and production keep ticking with all players in cave',()=>{
 const m=createMatch(0,123),actor=addPlayer(m,'explorer');actor.zone='cave';actor.x=m.cave.layout.exit.x;actor.y=m.cave.layout.exit.y;
 const generator=unit('machine',1312,928),drill=unit('drill',1216,1088);
 m.units.push(generator,drill);m.props.push(generator,drill);supply(m.units);
 m.ecology.raidClock=180000;const hp=actor.health,state=m.time;
 stepMatch(m,50);
 assert.equal(m.phase,'wave');assert.equal(m.wave,1);assert.ok(drill.elapsed>0);assert.equal(m.time,state+50);assert.equal(actor.health,hp);
 const core=m.units.find(u=>u.kind==='relay'),enemy=m.enemies[0];
 Object.assign(enemy,{x:core.x-12,y:core.y+core.h/2,kind:'raider'});m.enemies=[enemy];
 for(let i=0;i<15;i++)stepMatch(m,50);
 assert.ok(m.coreHealth<150,'raid damaged core while explorers are underground');assert.equal(actor.health,hp);
 const native=sample('skitter',1800,1450);m.enemies=[native];m.phase='wave';stepMatch(m,50);
 assert.equal(m.phase,'prepare','native fauna cannot keep a cleared raid active');
});
test('saved surface enemies keep identity, species and health but reset transient attack clocks',()=>{
 const source={...sample('shellback'),health:2,windupUntil:1500,raid:true,homeX:42,homeY:95};
 const saved=JSON.parse(JSON.stringify(persistedSurfaceEnemy(source))),restored=restoreSurfaceEnemy(saved);
 assert.equal(restored.id,source.id);assert.equal(restored.kind,source.kind);assert.equal(restored.health,2);assert.equal(restored.raid,true);
 assert.equal(restored.homeX,42);assert.equal(restored.windupUntil,0);
});

test('swarm members steer around one another instead of stacking their bodies',()=>{
 const a=sample('skitter',1100,980),b=sample('skitter',1110,980),target={x:1165,y:980};
 for(let t=0;t<200;t+=50)stepSurfaceEnemy(a,target,[],[],t,50,[a,b]);
 assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=10,'approaching swarm members remain separated');
});

import {TERRITORY_RECOVERY} from './surface-ecology.js';
test('native colonies recover only while all explorers leave, persist their cooldown, and are not duplicated',()=>{
 const terrain=createTerrain(54);withTerrain(terrain,()=>{
  const a=createSurfaceEcology(terrain),props=createProps(),g=a.groups.find(x=>x.id==='frontier:0'),player={x:g.x,y:g.y};
  const args={...field(),props,players:[player]};const first=advanceSurfaceEcology(a,args).spawned.filter(e=>e.id.startsWith(g.id+':'));assert.ok(first.length);
  assert.equal(advanceSurfaceEcology(a,{...args,dt:TERRITORY_RECOVERY*2}).spawned.filter(e=>e.id.startsWith(g.id+':')).length,0);
  advanceSurfaceEcology(a,{...args,players:[],dt:TERRITORY_RECOVERY-1});assert.equal(a.rest[g.id],TERRITORY_RECOVERY-1);
  const loaded=createSurfaceEcology(terrain,JSON.parse(JSON.stringify(saveSurfaceEcology(a))));assert.equal(loaded.rest[g.id],TERRITORY_RECOVERY-1);
  advanceSurfaceEcology(loaded,{...args,players:[],dt:1});assert.ok(!loaded.activated.has(g.id));
  const second=advanceSurfaceEcology(loaded,args).spawned.filter(e=>e.id.startsWith(g.id+':'));assert.deepEqual(second,first);
  advanceSurfaceEcology(loaded,{...args,players:[],enemies:second,dt:TERRITORY_RECOVERY*2});assert.equal(loaded.rest[g.id],0);assert.ok(loaded.activated.has(g.id));
 });
});

test('basalt mimic waits in place, opens with a directional tell, and cannot hit a sidestep',()=>{
 const enemy=sample('mimic'),start={x:enemy.x,y:enemy.y};
 for(let t=0;t<5000;t+=50)stepSurfaceEnemy(enemy,{x:enemy.x+250,y:enemy.y},[],[],t,50);
 assert.deepEqual({x:enemy.x,y:enemy.y},start);
 const front={x:enemy.x+65,y:enemy.y};assert.equal(stepSurfaceEnemy(enemy,front,[],[],5000,50).attack,null);
 assert.equal(enemy.windupUntil,5900);assert.equal(stepSurfaceEnemy(enemy,front,[],[],5800,50).attack,null);
 assert.equal(stepSurfaceEnemy(enemy,{x:enemy.x,y:enemy.y+65},[],[],5900,50).attack,null);
 stepSurfaceEnemy(enemy,front,[],[],8000,50);assert.equal(stepSurfaceEnemy(enemy,front,[],[],8900,50).attack.damage,14);
 const terrain=createTerrain(54),ecology=createSurfaceEcology(terrain);assert.ok(ecology.groups.some(g=>g.kind==='basalt'&&g.kinds.includes('mimic')));
});
