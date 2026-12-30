import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTerrain,withTerrain,terrainHeight,projectSurface,unprojectSurface,isLevelFootprint} from './terrain.js';
import {CONTINENT_WIDTH,CONTINENT_HEIGHT,EXTENDED_WIDTH,EXTENDED_HEIGHT,REMOTE_CHUNK,isRemoteFrontier} from './geography.js';
import {remoteChunkProps,remoteChunkHazards,createRemoteWorld,reconcileRemoteWorld,remoteSavedState,remoteWorldActiveCount,activeRemoteHazards} from './remote-world.js';
import {createProps,canStand,propId} from './world.js';
import {withYaw} from './projection.js';
import {farCacheCount} from './far-relief.js';
import {createMatch,addPlayer,applyCommand,stepMatch,syncRemoteSurface} from './match.js';
import {projectMatch} from '../protocol/match-state.js';
import {parseCommand,readSnapshot} from '../protocol/index.js';
import {createSurfaceEcology,advanceSurfaceEcology,reconcileSurfaceFauna,saveSurfaceEcology} from './surface-ecology.js';

test('65k continent preserves the entire legacy 16k region, terrain coordinates, material placements and exact old prop identities',()=>{
 for(const seed of [54,8237,10000]){
  const old=createTerrain(seed,{remote:false}),t=createTerrain(seed);
  assert.equal(t.width,CONTINENT_WIDTH);assert.equal(t.height,CONTINENT_HEIGHT);assert.equal(old.width,EXTENDED_WIDTH);assert.deepEqual(t.heights,old.heights);
  assert.deepEqual(withTerrain(t,createProps),withTerrain(old,createProps));
  assert.deepEqual(t.frontier.sites.filter(s=>!s.remote),old.frontier.sites);assert.ok(t.remoteDeposits.length>400);
  const pts=Array.from({length:2000},(_,i)=>({x:i*127.31%16384,y:i*317.17%16384}));
  const h=withTerrain(old,()=>pts.map(p=>terrainHeight(p.x,p.y)));
  assert.deepEqual(withTerrain(t,()=>pts.map(p=>terrainHeight(p.x,p.y))),h);
  withTerrain(t,()=>{
   for(let i=0;i<2000;i++){
    const x=17000+i*127.31%47500,y=17000+i*317.17%47500,z=terrainHeight(x,y);
    assert.ok(Math.abs(terrainHeight(x+32,y)-z)<=13.0001);assert.ok(Math.abs(terrainHeight(x,y+32)-z)<=13.0001);
   }
   for(const d of t.remoteDeposits.filter((_,i)=>i%19===0))assert.ok(isLevelFootprint(d.x,d.y,d.w,d.h));
   for(const yaw of [-30,60,150,240])withYaw(yaw,()=>{for(const p of [{x:64000,y:64000},{x:33000,y:51000},...t.frontier.sites.filter(s=>s.remote).filter((_,i)=>i%37===0)]){
    const q=projectSurface(p.x,p.y),r=unprojectSurface(q.x,q.y);assert.ok(Math.hypot(p.x-r.x,p.y-r.y)<.001,`${yaw}/${p.x},${p.y}`);
   }});
   assert.ok(farCacheCount(t)<=96);
  });
 }
});
test('remote chunks are deterministic, sparse, and retire mutations without losing depletion or reviving destroyed nature',()=>{
 const t=createTerrain(10000),site=t.frontier.sites.find(s=>s.remote&&s.kind==='spire'&&s.x>30000),cx=Math.floor(site.x/REMOTE_CHUNK),cy=Math.floor(site.y/REMOTE_CHUNK),p={x:site.x,y:site.y};
 const first=remoteChunkProps(t,cx,cy),again=remoteChunkProps(t,cx,cy);assert.deepEqual(first,again);assert.ok(first.length>5);
 const adjacent=remoteChunkProps(t,cx+1,cy);assert.equal(new Set([...first,...adjacent].map(propId)).size,first.length+adjacent.length);
 assert.deepEqual(remoteChunkHazards(t,cx,cy),remoteChunkHazards(t,cx,cy,first));
 const w=createRemoteWorld(t),a=reconcileRemoteWorld(w,[p]);assert.ok(a.added.length>20);assert.ok(w.chunks.size<=9);
 const rock=a.added.find(p=>p.kind!=='deposit'),ore=a.added.find(p=>p.kind==='deposit');assert.ok(rock&&ore);
 rock.hp=0;ore.reserve=7;const ids=[propId(rock),propId(ore)];
 assert.ok(reconcileRemoteWorld(w,[{x:1000,y:1000}]).removed.length>20);assert.equal(w.chunks.size,0);
 assert.equal(remoteSavedState(w).natural[ids[0]],0);assert.equal(remoteSavedState(w).reserves[ids[1]],7);
 const restored=createRemoteWorld(t,remoteSavedState(w)),b=reconcileRemoteWorld(restored,[p]).added;
 assert.equal(b.find(q=>propId(q)===ids[0]).hp,0);assert.equal(b.find(q=>propId(q)===ids[1]).reserve,7);assert.ok(remoteWorldActiveCount(restored)<500);
 for(const h of activeRemoteHazards(restored))withTerrain(t,()=>assert.ok(canStand(h.x,h.y,b.filter(q=>q.kind==='deposit'||q.hp>0),24)));
});
test('authoritative remote mining and construction use actual chunk geometry; sparse state survives unloading, and distant working outposts retain their resources',()=>{
 const m=createMatch(0,10000),p=addPlayer(m,'a');m.ecology=null;const d=m.terrain.remoteDeposits.find(d=>d.x>40000&&d.y>30000);
 Object.assign(p,{x:d.x+16,y:d.y+16});syncRemoteSurface(m);const cell=m.oreCells.find(c=>c.x===d.x&&c.y===d.y);assert.ok(cell?.remote);
 const previous=p.bag.ore;assert.equal(applyCommand(m,p,{type:'mine',id:1,targetId:null}).error,null);for(let i=0;i<45;i++)stepMatch(m);
 assert.ok(p.bag.ore>previous);assert.ok(cell.reserve<48);const reserve=cell.reserve;
 Object.assign(p,{x:1120,y:1010});syncRemoteSurface(m);assert.ok(!m.oreCells.includes(cell));assert.equal(projectMatch(m).reserves[propId(cell)],reserve);
 Object.assign(p,{x:d.x-16,y:d.y+16});syncRemoteSurface(m);const restored=m.oreCells.find(c=>propId(c)===propId(cell));assert.equal(restored.reserve,reserve);
 const command={type:'build',id:2,kind:'drill',x:d.x,y:d.y,dir:2,portLane:0};assert.ok(parseCommand(command));assert.equal(applyCommand(m,p,command).error,null);
 assert.equal(applyCommand(m,p,{type:'power-override',id:3,enabled:true}).error,null);for(let i=0;i<200;i++)stepMatch(m);const drill=m.units.find(u=>u.kind==='drill');assert.ok(drill.ore>0);
 Object.assign(p,{x:1120,y:1010});syncRemoteSurface(m);assert.ok(m.oreCells.includes(restored),'working far outpost keeps its nearby physical cells');
 const state=readSnapshot(projectMatch(m),'a');assert.ok(Object.values(state.units).some(u=>u.kind==='drill'&&u.x>40000));
});
test('distant living colonies sleep instead of filling the active cap and wake with identical ID and health after save',()=>{
 const t=createTerrain(10000),ecology=createSurfaceEcology(t),site=ecology.groups.find(g=>g.remote&&g.x>30000),world=createRemoteWorld(t),p={x:site.x,y:site.y};
 const props=reconcileRemoteWorld(world,[p]).added.filter(q=>q.kind==='deposit'||q.hp>0),enemies=[];
 withTerrain(t,()=>enemies.push(...advanceSurfaceEcology(ecology,{units:[],props,enemies,players:[p],dt:50,hasCore:false}).spawned));assert.ok(enemies.length);
 const target=enemies[0];target.health=Math.max(1,target.health-1);
 const {sleep,awake}=reconcileSurfaceFauna(ecology,{enemies,players:[{x:1000,y:1000}],units:[],props});assert.equal(awake.length,0);assert.ok(sleep.includes(target));
 const saved=saveSurfaceEcology(ecology),restored=createSurfaceEcology(t,saved);
 for(let i=0;i<5;i++)advanceSurfaceEcology(restored,{units:[],props,enemies:[],players:[],dt:70000,hasCore:false});
 assert.ok(restored.sleeping.has(target.id));assert.ok(restored.activated.has(site.id));
 const woke=withTerrain(t,()=>reconcileSurfaceFauna(restored,{enemies:[],players:[p],units:[],props})).awake;
 assert.ok(woke.some(e=>e.id===target.id&&e.health===target.health));assert.ok(!restored.sleeping.has(target.id));
});
