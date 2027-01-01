import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,vlength,vadd,vscale,vnorm,vsub,serializePlanetVolume,applyVolumeEdits,volumeChunkEdits,densityNode} from './planet-volume.js';
import {canonicalVolumeCell,physicalVolumeGridGround} from './volume-grid.js';
import {volumeLevelPlan,volumeLevelGuard,applyVolumeLevel} from './volume-leveling.js';
import {createMatch,addPlayer,applyCommand} from './match.js';
import {parseVolumeCommand,reconcileVolumeSurface} from './volume-match.js';
import {createVolumePlayer} from './planet-volume-player.js';
import {planetTangentBasis} from './planet-camera.js';
function fixture(w){
 const c=canonicalVolumeCell(vnorm([.5,.4,1]));
 for(let r=0;r<=10;r++)for(let y=-r;y<=r;y++)for(let x=-r;x<=r;x++){
  const point=physicalVolumeGridGround(w,c.x+x*32+16,c.y+y*32+16,{accurate:true}),plan=volumeLevelPlan(w,point);
  if(!plan||plan.high-plan.low<12||plan.high-plan.low>25)continue;
  const frame=planetTangentBasis(plan.center);for(const d of [frame.right,frame.forward,vscale(frame.right,-1),vscale(frame.forward,-1)]){
   const q=vadd(plan.center,vscale(d,68)),a=canonicalVolumeCell(q),floor=physicalVolumeGridGround(w,a.x+16,a.y+16,{accurate:true}),player=vadd(floor,vscale(vnorm(floor),3));
   if(!volumeLevelGuard(w,plan,player))return {plan,player};
  }
 }
 throw Error('no real grading fixture');
}
test('surface grading cuts an actual uneven patch, reduces height spread and replicates monotonic edits',()=>{
 const w=createPlanetVolume(7),{plan,player}=fixture(w),r=applyVolumeLevel(w,plan,player);assert.equal(r.error,null);assert.ok(r.changed>0&&r.dirty.length>0);
 const after=volumeLevelPlan(w,plan.center);assert.ok(after.high-after.low<plan.high-plan.low,'physical relief was flattened');
 const pristine=createPlanetVolume(7);for(const [id,value] of w.edits){const n=id.split(':').map(Number);assert.ok(value<=densityNode(pristine,...n),'never fills rock');}
 for(const id of r.dirty)applyVolumeEdits(pristine,volumeChunkEdits(w,id));assert.deepEqual([...pristine.edits].sort(),[...w.edits].sort());
 assert.deepEqual([...createPlanetVolume(7,serializePlanetVolume(w)).edits],[...w.edits]);
 assert.equal(volumeLevelGuard(w,plan,plan.center),'player-blocking');
});
test('authoritative level action cannot target another cell or undermine buildings',()=>{
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'a'),w=m.volumeWorld,{plan,player}=fixture(w);a.volumeActor=createVolumePlayer(w,{position:player});a.zone='surface';
 reconcileVolumeSurface(m,true);const origin=vadd(a.volumeActor.position,vscale(a.volumeActor.frame.up,16)),direction=vnorm(vsub(plan.center,origin));
 assert.equal(parseVolumeCommand({type:'volume-level',id:1,direction})===null,true);
 assert.equal(applyCommand(m,a,parseVolumeCommand({type:'volume-level',id:2,direction,x:plan.cell.x+32,y:plan.cell.y})).error,'no-target');
 // A planned area cannot be cut under an existing structure.
 const q={kind:'crate',...plan.cell,w:64,h:32,hp:100,volumeGrid:true};
 assert.equal(volumeLevelGuard(w,plan,player,[q]),'occupied');
});

test('real authoritative grading accepts a reachable clear surface, edits rock and applies cooldown',()=>{
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'a'),w=m.volumeWorld,plan=volumeLevelPlan(w,physicalVolumeGridGround(w,4464,1648,{accurate:true})),frame=planetTangentBasis(plan.center);let success=false;
 for(const d of [frame.right,frame.forward,vscale(frame.right,-1),vscale(frame.forward,-1)]){
  const q=vadd(plan.center,vscale(d,68)),c=canonicalVolumeCell(q),floor=physicalVolumeGridGround(w,c.x+16,c.y+16,{accurate:true}),player=vadd(floor,vscale(vnorm(floor),3));
  a.volumeActor=createVolumePlayer(w,{position:player});a.zone='surface';reconcileVolumeSurface(m,true);if(volumeLevelGuard(w,plan,a.volumeActor.position,m.props))continue;
  const direction=vnorm(vsub(plan.center,vadd(a.volumeActor.position,vscale(a.volumeActor.frame.up,16)))),cmd=parseVolumeCommand({type:'volume-level',id:a.volumeLastAction+1,direction,x:plan.cell.x,y:plan.cell.y}),result=applyCommand(m,a,cmd);
  if(result.error)continue;assert.ok(result.moved>0&&m.volumeRevision>0&&w.edits.size>0);
  assert.equal(applyCommand(m,a,{...cmd,id:cmd.id+1}).error,'cooldown');success=true;break;
 }
 assert.ok(success,'at least one ordinary sight line reaches the real slope');
 const after=volumeLevelPlan(w,plan.center);assert.ok(after.high-after.low<=7,'resulting construction pad is level');
});

test('paid cave floor backfill raises real geometry, preserves actors, and never creates ore',async()=>{
 const {starterGeologyBodies,sampleVolumeDensity,excavateVolume}=await import('./planet-volume.js'),{stepVolumePlayer,volumeCanOccupy}=await import('./planet-volume-player.js'),{raycastVolume}=await import('./planet-volume-mesh.js'),{applyVolumeCaveFill,volumeCaveFillGuard,volumeCaveFillMask}=await import('./volume-leveling.js');
 const w=createPlanetVolume(7),actor=createVolumePlayer(w,{position:starterGeologyBodies(w)[1].air});for(let i=0;i<100&&!actor.grounded;i++)stepVolumePlayer(w,actor,{},50);
 const direction=[0.16314960049033966,-0.9155217090405247,-0.36769852887298776],eye=vadd(actor.position,vscale(actor.frame.up,16)),hit=()=>raycastVolume(w,eye,direction,85),first=hit();
 assert.equal(volumeCaveFillGuard(w,first,actor.position,24),null);
 assert.equal(applyVolumeCaveFill(w,first,actor.position,24,[],null,0).error,'soil-needed');assert.equal(w.edits.size,0);
 const old=createPlanetVolume(7);let spent=0,raised=0;for(let i=0;i<3;i++){const h=hit(),before=vlength(h.point),result=applyVolumeCaveFill(w,h,actor.position,24,[],null,20-spent);if(result.error)break;spent+=result.spent;assert.equal(result.cut,0);assert.deepEqual(result.reward,{});assert.ok(result.changed>0);assert.ok(volumeCanOccupy(w,actor.position));raised+=Math.max(0,vlength(hit().point)-before);}
 assert.ok(raised>2&&spent>=1&&w.edits.size>0);for(const [id,value] of w.edits){const n=id.split(':').map(Number);assert.ok(value>=densityNode(old,...n));}
 const saved=createPlanetVolume(7,serializePlanetVolume(w));assert.deepEqual([...saved.filled],[...w.filled]);assert.deepEqual([...saved.edits],[...w.edits]);
 const actorProtected=volumeCaveFillMask(first,actor.position,[first.point],null);assert.equal(actorProtected(first.point),false);
 const cableProtected=volumeCaveFillMask(first,actor.position,[],{points:[vadd(first.point,[-50,0,0]),vadd(first.point,[50,0,0])]});assert.equal(cableProtected(first.point),false);
 const blocked=applyVolumeCaveFill(createPlanetVolume(7),first,actor.position,24,[first.point],null,20);assert.equal(blocked.error,'already-level');
 const wall={...first,normal:vscale(vnorm(first.point),-1)};assert.equal(volumeCaveFillGuard(w,wall,actor.position,24),'cave-floor-required');
});
test('authoritative cave backfill validates radius and actual floor, charges stone and cooldown',async()=>{
 const {starterGeologyBodies}=await import('./planet-volume.js'),{stepVolumePlayer}=await import('./planet-volume-player.js');
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'a'),w=m.volumeWorld;a.volumeActor=createVolumePlayer(w,{position:starterGeologyBodies(w)[1].air});for(let i=0;i<100&&!a.volumeActor.grounded;i++)stepVolumePlayer(w,a.volumeActor,{},50);a.zone='volume';reconcileVolumeSurface(m,true);a.bag.stone=10;
 const direction=[0.16314960049033966,-0.9155217090405247,-0.36769852887298776];assert.equal(parseVolumeCommand({type:'volume-backfill',id:1,direction,radius:100}),null);
 const cmd=parseVolumeCommand({type:'volume-backfill',id:2,direction,radius:24});assert.ok(cmd);const r=applyCommand(m,a,cmd);assert.equal(r.error,null);assert.ok(r.moved>0&&a.bag.stone<10&&m.volumeRevision>0);assert.equal(applyCommand(m,a,{...cmd,id:3}).error,'cooldown');
});
