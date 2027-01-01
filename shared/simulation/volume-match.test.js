import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,addPlayer,setConnected,applyCommand,stepMatch} from './match.js';
import {parseVolumeCommand,serializeVolumeMatch,projectVolumeActor} from './volume-match.js';
import {createPlanetVolume,sampleVolumeDensity,vnorm,vsub,vlength,volumeDepth,vdot,vscale,volumeGeology} from './planet-volume.js';
import {createVolumePlayer} from './planet-volume-player.js';
test('the established match has a single authoritative volume, fixed input, real mining and private inventories',()=>{
 const match=createMatch(0,7,{volume:true}),a=addPlayer(match,'a'),b=addPlayer(match,'b'),old=[...a.volumeActor.position],before={...b.bag};
 for(let i=1;i<=80;i++)assert.equal(applyCommand(match,a,parseVolumeCommand({type:'volume-move',seq:i,x:0,y:1,yaw:0})).error,null);
 stepMatch(match);
 assert.ok(vlength(vsub(a.volumeActor.position,old))<13,'no speed-up by command spam');
 assert.equal(a.volumeQueue.length,5);assert.ok(a.volumeAck>=75);
 setConnected(a,false);const stopped=[...a.volumeActor.position];for(let i=0;i<10;i++)stepMatch(match);assert.deepEqual(a.volumeActor.position,stopped);setConnected(a,true);
 const direction=vscale(vnorm(a.volumeActor.position),-1);
 assert.equal(applyCommand(match,a,parseVolumeCommand({type:'volume-mine',id:1,direction})).error,null);
 assert.deepEqual(projectVolumeActor(a).miningDirection,direction);
 assert.equal(applyCommand(match,a,parseVolumeCommand({type:'volume-mine-stop',id:2})).error,null);
 for(let i=0;i<25;i++)stepMatch(match);
 assert.ok(match.volumeWorld.edits.size>0);assert.ok(match.volumeUpdates.size>0);assert.ok(match.volumeRevision>0);assert.deepEqual(b.bag,before);assert.ok(Object.keys(a.bag).some(k=>a.bag[k]>before[k]));
 const impact=projectVolumeActor(a).miningImpact;assert.ok(impact&&impact.faceRadius>20&&impact.samplePoints.length>1&&impact.samplePoints.length<=8);assert.ok(impact.samplePoints.every(p=>sampleVolumeDensity(match.volumeWorld,p)<=0));assert.deepEqual(impact.sampleMaterials,impact.samplePoints.map(p=>volumeGeology(match.volumeWorld,p)));
 assert.equal(projectVolumeActor(b).miningImpact,undefined);assert.ok(match.volumeCombat.disturbances.some(d=>vlength(vsub(d.position,impact.point))<1),'accepted mining creates a true local vibration');
 assert.equal(applyCommand(match,a,parseVolumeCommand({type:'volume-mine',id:1,direction})).error,'stale-action');
 assert.equal(applyCommand(match,a,{type:'cave-door',id:3}).error,'wrong-zone');
 assert.equal(applyCommand(match,a,{type:'move',x:1,y:0}).error,'wrong-zone');
 const saved=serializeVolumeMatch(match),world=createPlanetVolume(7,saved.volumeWorld);
 assert.deepEqual([...world.edits],[...match.volumeWorld.edits]);
 assert.deepEqual(saved.volumeActors.a.position,a.volumeActor.position);
 assert.equal(saved.volumeActors.a.miningImpact,undefined);
 assert.ok(saved.research.volume.handMined>0);assert.equal(saved.research.volume.returnedSurveys,0);assert.ok(saved.players.a.survey.started);const loaded=createMatch(0,7,{volume:true,raw:saved});addPlayer(loaded,'a');assert.deepEqual(loaded.research.volume,saved.research.volume);
 assert.ok(parseVolumeCommand({type:'volume-mine',id:4,direction:[NaN,0,1]})===null);
});
test('existing personal manufacturing and powered buildings still use the same authoritative match',()=>{
 const match=createMatch(0,7,{volume:true}),a=addPlayer(match,'a');
 assert.ok(match.units.some(u=>u.kind==='relay'));assert.ok(match.units.some(u=>u.kind==='crate'));assert.equal(a.bag.ore,4);
 const old=a.stock.generator;
 assert.equal(applyCommand(match,a,{type:'power-override',enabled:true,id:1}).error,null);stepMatch(match);assert.equal(match.powerOverride,true);
 const r=applyCommand(match,a,{type:'craft',kind:'generator',quantity:1,id:2});assert.ok(r.error||a.stock.generator>old);
 const deep=match.volumeWorld.mouth.tunnel.at(-1),actor=createVolumePlayer(match.volumeWorld,{position:deep});a.volumeActor=actor;stepMatch(match);assert.equal(a.zone,'volume');
 assert.equal(applyCommand(match,a,{type:'power-override',enabled:false,id:3}).error,'wrong-zone');
});
import {parseCommand} from '../protocol/index.js';
test('R body rotation is an authoritative command even for a non-output structure',()=>{
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'a'),[id,p]=[...m.unitsById].find(([,u])=>u.kind==='relay'),old=p.dir;
 const cmd=parseCommand({type:'rotate',unitId:id,id:1,body:true});assert.equal(cmd.body,true);assert.equal(applyCommand(m,a,cmd).error,null);assert.equal(p.dir,(old+1)%4);assert.equal(serializeVolumeMatch(m).units.find(u=>u.kind==='relay').dir,p.dir);
});
import {canonicalVolumeCell,volumeFootprintLevel,volumePlacementLevel,physicalVolumeGridGround} from './volume-grid.js';
import {unit} from './factory.js';
import {reconcileVolumeSurface} from './volume-match.js';
import {vadd} from './planet-volume.js';
test('the authoritative build command places a conveyor on a real moderately tilted surface',()=>{
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'a'),w=m.volumeWorld,c=canonicalVolumeCell(vnorm([.5,.4,1]));let placed=null;
 for(let r=0;r<=7&&!placed;r++)for(let y=-r;y<=r&&!placed;y++)for(let x=-r;x<=r&&!placed;x++){
  const p={...unit('belt',c.x+x*32,c.y+y*32,0),volumeGrid:true};
  if(volumeFootprintLevel(w,p,7)||!volumePlacementLevel(w,p))continue;
  const point=physicalVolumeGridGround(w,p.x+16,p.y+16,{accurate:true});
  a.volumeActor=createVolumePlayer(w,{position:vadd(point,vscale(vnorm(point),4))});a.zone='surface';
  reconcileVolumeSurface(m,true);if(m.volumeFootprintIndex.some(p,q=>q.kind!=='deposit'&&q.hp!==0))continue;
  const result=applyCommand(m,a,parseCommand({type:'build',kind:'belt',x:p.x,y:p.y,dir:0,portLane:0,id:1}));
  assert.equal(result.error,null);placed=p;
 }
 assert.ok(placed,'actual slope fixture found');assert.ok(m.units.some(p=>p.kind==='belt'&&p.x===placed.x&&p.y===placed.y));
});
test('obsolete flat-world scanner and rocket commands do not bypass the spherical field programme',()=>{
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'a');const stock={...a.bag};
 for(const type of ['scanner','rocket-module']){assert.equal(parseCommand({type,id:1}),null);assert.equal(applyCommand(m,a,{type,id:1}).error,'unavailable');}
 assert.deepEqual(a.bag,stock);assert.equal(m.rocketModules,undefined);
});

test('death and old blocked spawn save relocate to a real nearby surface beside a paid structure, not inside it',async()=>{
 const {volumeCanOccupy}=await import('./planet-volume-player.js');const {serializeVolumeMatch}=await import('./volume-match.js');const {unit}=await import('./factory.js');const {vlength,vsub}=await import('./planet-volume.js');const {physicalVolumeGridGround}=await import('./volume-grid.js');const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'local'),w=m.volumeWorld;const u={...unit('machine',3072,3040,0),volumeGrid:true,id:'blocked-spawn'};m.units.push(u);m.unitsById.set(u.id,u);reconcileVolumeSurface(m,true);const blocked=[0,0,3075];assert.equal(volumeCanOccupy(w,blocked),false);a.volumeActor.position=blocked;a.health=0;a.volumeActor.health=0;stepMatch(m,50);assert.ok(a.health>0&&volumeCanOccupy(w,a.volumeActor.position));assert.ok(vlength(vsub(a.volumeActor.position,blocked))<180);const raw=serializeVolumeMatch(m);raw.players.local.actor.position=blocked;raw.volumeActors.local.position=blocked;raw.players.local.actor.health=52;const old=createMatch(0,7,{volume:true,raw}),b=addPlayer(old,'local');assert.equal(b.health,52);assert.ok(volumeCanOccupy(old.volumeWorld,b.volumeActor.position));assert.ok(vlength(vsub(b.volumeActor.position,blocked))<180);assert.deepEqual(b.bag,a.bag);
});
