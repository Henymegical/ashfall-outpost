import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,terraformVolumeSurface,excavateVolume,serializePlanetVolume,volumeChunkEdits,applyVolumeEdits,vlength,vnorm,vscale,vadd,vsub,sampleVolumeDensity} from './planet-volume.js';
import {physicalVolumeGridGround,canonicalVolumeCell} from './volume-grid.js';
import {createMatch,addPlayer,applyCommand} from './match.js';
import {createVolumePlayer} from './planet-volume-player.js';
import {parseVolumeCommand,reconcileVolumeSurface} from './volume-match.js';
import {volumeTerraformGuard} from './volume-leveling.js';
import {planetTangentBasis} from './planet-camera.js';
import {raycastVolume} from './planet-volume-mesh.js';
const seed=7,ground=w=>physicalVolumeGridGround(w,4464,1648,{accurate:true});
test('terraforming consumes actual stone, restores physical density and rejects stale overlapping chunk edits',()=>{
 const w=createPlanetVolume(seed),point=ground(w),r=vlength(point),client=createPlanetVolume(seed),cut=terraformVolumeSurface(w,point,r-10,36,0);assert.equal(cut.error,null);assert.ok(cut.changed>0);const stale=cut.dirty.flatMap(id=>volumeChunkEdits(w,id));applyVolumeEdits(client,stale);
 const low=ground(w),fill=terraformVolumeSurface(w,low,r+8,36,100);assert.equal(fill.error,null);assert.ok(fill.spent>0&&fill.filled>0);const newPackets=fill.dirty.flatMap(id=>volumeChunkEdits(w,id));applyVolumeEdits(client,newPackets);applyVolumeEdits(client,[...stale].reverse());assert.deepEqual([...client.edits].sort(),[...w.edits].sort());
 const after=ground(w);assert.ok(vlength(after)>vlength(low)+3);const restored=createPlanetVolume(seed,serializePlanetVolume(w));assert.deepEqual([...restored.nodeVersions],[...w.nodeVersions]);assert.deepEqual([...restored.filled],[...w.filled]);assert.equal(sampleVolumeDensity(restored,after),sampleVolumeDensity(w,after));
 const dug=excavateVolume(w,after,26);assert.ok((dug.reward.stone??0)<=fill.spent+(cut.reward.stone??0)+20);const again=excavateVolume(w,after,26);assert.deepEqual(again.reward,{});
});
test('insufficient regolith does not add rock or reward valuables',()=>{
 const w=createPlanetVolume(seed),p=ground(w),r=vlength(p);const result=terraformVolumeSurface(w,p,r+16,36,0);assert.equal(result.error,'soil-needed');assert.equal(w.edits.size,0);
 const ok=terraformVolumeSurface(w,p,r+16,36,100);assert.ok(ok.spent>0);const filled=[...w.filled];assert.equal(filled.length,ok.filled);assert.ok(filled.every(id=>w.mined.has(id)));
});
test('stroke reference is authoritative, fixed and bounded; no unapproved stroke can grade',()=>{
 const m=createMatch(0,seed,{volume:true}),a=addPlayer(m,'p'),w=m.volumeWorld,c=ground(w),basis=planetTangentBasis(c);let good=false;
 for(const direction of [basis.right,basis.forward,vscale(basis.right,-1),vscale(basis.forward,-1)]){
  const q=vadd(c,vscale(direction,58)),cell=canonicalVolumeCell(q),floor=physicalVolumeGridGround(w,cell.x+16,cell.y+16,{accurate:true});if(!floor)continue;
  a.volumeActor=createVolumePlayer(w,{position:vadd(floor,vscale(vnorm(floor),3))});a.zone='surface';reconcileVolumeSurface(m,true);const head=vadd(a.volumeActor.position,vscale(a.volumeActor.frame.up,16)),aim=vnorm(vsub(c,head)),hit=raycastVolume(w,head,aim,78);if(!hit)continue;
  const t=canonicalVolumeCell(hit.point),plan={center:hit.point,radius:36,targetRadius:vlength(hit.point)};if(volumeTerraformGuard(w,plan,a.volumeActor.position,m.props))continue;
  const req=(sample,stroke,id)=>parseVolumeCommand({type:'volume-level',id,direction:aim,x:t.x,y:t.y,stroke,sample,radius:36});
  assert.equal(applyCommand(m,a,req(false,2,a.volumeLastAction+1)).error,'sample-height');assert.equal(applyCommand(m,a,req(true,2,a.volumeLastAction+1)).error,null);const reference=a.volumeTerraform.targetRadius;assert.ok(Math.abs(reference-vlength(hit.point))<.1);
  assert.equal(applyCommand(m,a,req(false,3,a.volumeLastAction+1)).error,'sample-height');assert.equal(a.volumeTerraform.targetRadius,reference);good=true;break;
 }
 assert.ok(good);
});
