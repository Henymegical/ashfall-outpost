import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,terraformVolumeSurface,excavateVolume,serializePlanetVolume,volumeChunkEdits,applyVolumeEdits,vlength,vnorm,vscale,vadd,vsub,sampleVolumeDensity} from './planet-volume.js';
import {physicalVolumeGridGround,canonicalVolumeCell,volumePlacementLevel} from './volume-grid.js';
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
  m.time=Math.max(m.time,a.volumeLevelAt??0);assert.equal(applyCommand(m,a,req(false,3,a.volumeLastAction+1)).error,'sample-height');assert.equal(a.volumeTerraform.targetRadius,reference);good=true;break;
 }
 assert.ok(good);
});

test('large nearby brush works around the player and automatically reuses the actual cut soil',async()=>{
 const {applyVolumeTerraform,volumeTerraformMask}=await import('./volume-leveling.js');
 const w=createPlanetVolume(seed),p=ground(w),player=physicalVolumeGridGround(w,4432,1648,{accurate:true}),plan={center:p,radius:72,targetRadius:vlength(p)+3};
 const mask=volumeTerraformMask(w,plan,player);
 assert.equal(mask(player),false);assert.equal(volumeTerraformGuard(w,plan,player),null);
 const result=applyVolumeTerraform(w,plan,player,[],[],0);
 assert.equal(result.error,null);assert.ok(result.cut>0&&result.filled>0);
 assert.ok(result.spent<=result.reward.stone);
 assert.ok([...w.edits.keys()].every(id=>mask(id.split(':').map(n=>Number(n)*16))),'protected columns remain unchanged');
 assert.deepEqual(Object.keys(result.reward),['stone'],'leveling moves regolith rather than awarding ores');
 const saved=createPlanetVolume(seed,serializePlanetVolume(w));assert.deepEqual([...saved.filled],[...w.filled]);
});

test('a short click applies the grade now instead of demanding a second action',()=>{
 const m=createMatch(0,seed,{volume:true}),a=addPlayer(m,'p'),w=m.volumeWorld,c=ground(w);
 const player=physicalVolumeGridGround(w,4352,1648,{accurate:true});
 a.volumeActor=createVolumePlayer(w,{position:vadd(player,vscale(vnorm(player),3))});a.zone='surface';reconcileVolumeSurface(m,true);a.bag.stone=60;
 const head=vadd(a.volumeActor.position,vscale(a.volumeActor.frame.up,16)),direction=vnorm(vsub(c,head)),hit=raycastVolume(w,head,direction,150);
 assert.ok(hit);const t=canonicalVolumeCell(hit.point);const ret=applyCommand(m,a,parseVolumeCommand({type:'volume-level',id:a.volumeLastAction+1,direction,x:t.x,y:t.y,stroke:1,sample:true,radius:72}));
 assert.equal(ret.error,null);assert.ok(ret.moved>0&&m.volumeRevision>0);assert.ok(a.volumeTerraform);
});

test('one wide zero-stock grade makes a previously invalid 2x2 construction pad usable',async()=>{
 const {applyVolumeTerraform}=await import('./volume-leveling.js');
 const w=createPlanetVolume(seed),p=ground(w),player=physicalVolumeGridGround(w,4352,1648,{accurate:true}),build={...canonicalVolumeCell(p),kind:'crate',w:64,h:64};
 assert.equal(volumePlacementLevel(w,build),false);
 const r=applyVolumeTerraform(w,{center:p,radius:72,targetRadius:vlength(p)},player,[],[],0);
 assert.equal(r.error,null);assert.ok(r.filled>0&&r.spent<=r.reward.stone);
 assert.equal(volumePlacementLevel(w,build),true);
});

test('deep man-made open pit is filled from real floor to sampled rim, without filling a sealed chamber',async()=>{
 const {volumeBrushSurfaceRadius,volumeSurfaceBrushActor,volumeSurfaceBrushTarget,planetSurfaceRadius,volumeDepth}=await import('./planet-volume.js');
 const w=createPlanetVolume(117167442),n=vnorm([-.15,-.06,1]),r=planetSurfaceRadius(w,n);
 for(const d of [0,26,48])assert.ok(excavateVolume(w,vscale(n,r-d),38).changed>0);
 const start=volumeBrushSurfaceRadius(w,n);assert.ok(r-start>70);assert.ok(volumeSurfaceBrushActor(w,vscale(n,start+2)));assert.ok(volumeSurfaceBrushTarget(w,vscale(n,start)));
 let height=start,stock=250;for(let i=0;i<6;i++){const res=terraformVolumeSurface(w,vscale(n,height),r,48,stock,{regolith:true});assert.equal(res.error,null);stock+= (res.reward.stone??0)-res.spent;assert.ok(stock>=0);height=volumeBrushSurfaceRadius(w,n);}
 assert.ok(r-height<2);for(let d=5;d<65;d+=4)assert.ok(sampleVolumeDensity(w,vscale(n,r-d))>0,'fill is continuous from actual floor, not a hollow cap');assert.ok(stock<250);
 const cave=w.mouth.tunnel[3],cn=vnorm(cave),hit=raycastVolume(w,cave,vscale(cn,-1),180);assert.ok(hit);assert.equal(volumeSurfaceBrushActor(w,vadd(hit.point,vscale(cn,2))),false);assert.equal(volumeSurfaceBrushTarget(w,hit.point),false);
});

test('camera brush reaches an exposed pit floor even when near rim blocks the explorer ray, rejects hidden or forged targets',async()=>{
 const {volumeBrushSurfaceRadius,planetSurfaceRadius}=await import('./planet-volume.js'),{volumeBrushAim}=await import('./volume-leveling.js');
 const m=createMatch(0,117167442,{volume:true}),a=addPlayer(m,'p'),w=m.volumeWorld,n=vnorm([-.15,-.06,1]),r=planetSurfaceRadius(w,n),rim=vscale(n,r),frame=planetTangentBasis(n);for(const d of [0,26,48])assert.ok(excavateVolume(w,vscale(n,r-d),38).changed>0);
 const floor=vscale(n,volumeBrushSurfaceRadius(w,n));let position;for(const axis of [frame.right,frame.forward,vscale(frame.right,-1),vscale(frame.forward,-1)]){const k=vnorm(vadd(rim,vscale(axis,75))),p=vscale(k,volumeBrushSurfaceRadius(w,k)+2),actor=createVolumePlayer(w,{position:p}),head=vadd(p,vscale(actor.frame.up,16)),direction=vnorm(vsub(floor,head)),hit=raycastVolume(w,head,direction,150);if(hit&&vlength(vsub(hit.point,floor))>15&&volumeBrushAim(w,actor,floor,direction)){position=p;break;}}
 assert.ok(position);a.volumeActor=createVolumePlayer(w,{position});a.bag.stone=350;a.zone='surface';const head=vadd(position,vscale(a.volumeActor.frame.up,16)),cmd=(point,sample,id)=>{const cell=canonicalVolumeCell(point);return parseVolumeCommand({type:'volume-level',id,direction:vnorm(vsub(point,head)),point,x:cell.x,y:cell.y,stroke:1,sample,radius:48});};
 const reference=vscale(vnorm(position),volumeBrushSurfaceRadius(w,position));assert.equal(applyCommand(m,a,cmd(reference,true,1)).error,null);m.time+=1000;const before=volumeBrushSurfaceRadius(w,n);assert.equal(applyCommand(m,a,cmd(floor,false,2)).error,null);assert.ok(volumeBrushSurfaceRadius(w,n)>before+4);assert.ok(a.bag.stone<350);
 m.time+=1000;assert.equal(applyCommand(m,a,cmd(vscale(n,before-40),false,3)).error,'no-target');
});

test('fill-only restoration closes a real 75m pit to its natural relief without cutting nearby hills or paying bogus loot',async()=>{
 const {volumeBrushSurfaceRadius,planetSurfaceRadius}=await import('./planet-volume.js'),{volumeBrushPointerTarget}=await import('./volume-leveling.js');
 const w=createPlanetVolume(117167442),n=vnorm([-.15,-.06,1]),r=planetSurfaceRadius(w,n);for(const d of [0,26,48])assert.ok(excavateVolume(w,vscale(n,r-d),38).changed>0);
 let height=volumeBrushSurfaceRadius(w,n),stock=300;assert.ok(r-height>70);const first=volumeBrushPointerTarget(w,vscale(n,height+12));assert.ok(first&&Math.abs(vlength(first)-height)<.01);assert.equal(volumeBrushPointerTarget(w,vscale(n,height-40)),null);
 let fills=0,pulses=0;for(let i=0;i<8;i++){const res=terraformVolumeSurface(w,vscale(n,height),r,48,stock,{regolith:true,restore:true});if(res.error){assert.equal(res.error,'already-level');break;}pulses++;stock-=res.spent;fills+=res.filled;assert.equal(res.cut,0);assert.deepEqual(res.reward,{});height=volumeBrushSurfaceRadius(w,n);}
 assert.ok(r-height<2&&stock<300&&fills>0&&pulses<=7);for(let d=5;d<65;d+=4)assert.ok(sampleVolumeDensity(w,vscale(n,r-d))>0,'filled rock is continuous');
});
test('brush finds air above a paid mound taller than the previous fixed search origin, without cutting in restore mode',async()=>{
 const {volumeBrushSurfaceRadius,planetSurfaceRadius}=await import('./planet-volume.js');const w=createPlanetVolume(7),n=vnorm([.35,-.3,1]),r=planetSurfaceRadius(w,n),target=Math.min(w.radius+150,r+112);let h=volumeBrushSurfaceRadius(w,n),stock=1000;
 for(let i=0;i<7;i++){const res=terraformVolumeSurface(w,vscale(n,h),target,36,stock,{regolith:true});assert.equal(res.error,null);stock-=res.spent;h=volumeBrushSurfaceRadius(w,n);}assert.ok(h-r>85);const before=[...w.edits];
 const restore=terraformVolumeSurface(w,vscale(n,h),r,24,stock,{regolith:true,restore:true});assert.ok(restore.error==='already-level'||restore.cut===0);for(const [id,value] of before)assert.ok((w.edits.get(id)??value)>=value,'restoration never cuts a paid mound');
});
test('restore brush stroke is authoritative, reports no soil and cannot be switched to cutting mid-hold',async()=>{
 const {volumeBrushSurfaceRadius,planetSurfaceRadius}=await import('./planet-volume.js');const m=createMatch(0,117167442,{volume:true}),a=addPlayer(m,'p'),w=m.volumeWorld,n=vnorm([-.15,-.06,1]),r=planetSurfaceRadius(w,n),rim=vscale(n,r),frame=planetTangentBasis(n);for(const d of [0,26,48])assert.ok(excavateVolume(w,vscale(n,r-d),38).changed>0);
 const floor=vscale(n,volumeBrushSurfaceRadius(w,n)),k=vnorm(vadd(rim,vscale(frame.right,75))),position=vscale(k,volumeBrushSurfaceRadius(w,k)+2);a.volumeActor=createVolumePlayer(w,{position});a.zone='surface';a.bag.stone=0;const head=vadd(position,vscale(a.volumeActor.frame.up,16)),cmd=(point,sample,id,restore)=>{const cell=canonicalVolumeCell(point);return parseVolumeCommand({type:'volume-level',id,direction:vnorm(vsub(point,head)),point,x:cell.x,y:cell.y,stroke:1,sample,radius:48,restore});};
 assert.equal(cmd(floor,true,1,'restore'),null);const before=w.edits.size;assert.equal(applyCommand(m,a,cmd(floor,true,1,true)).error,'soil-needed');assert.equal(w.edits.size,before);assert.equal(a.volumeTerraform.restore,true);
 a.bag.stone=300;m.time+=1000;assert.equal(applyCommand(m,a,cmd(floor,false,2,false)).error,'sample-height');const old=volumeBrushSurfaceRadius(w,n);assert.equal(applyCommand(m,a,cmd(floor,false,3,true)).error,null);assert.ok(volumeBrushSurfaceRadius(w,n)>old+5);assert.ok(a.bag.stone<300);
});

import {VOLUME_VOXEL,densityNode,volumeBrushSurfaceRadius,planetSurfaceRadius,backfillVolumeCave} from './planet-volume.js';
test('every brush ledger transition matches the real tetrahedral centre density across partial payment, restore and cave fill',()=>{
 function verify(w,apply,stock){
  const before=createPlanetVolume(w.seed,serializePlanetVolume(w)),result=apply();
  if(result.error){assert.deepEqual(serializePlanetVolume(w),serializePlanetVolume(before));return;}
  const centers=new Set();for(const [id,value] of w.edits){if(before.edits.get(id)===value)continue;const a=id.split(':').map(Number);centers.add(a.join(':'));centers.add(a.map(v=>v-1).join(':'));}
  let filled=0,cut=0;
  for(const id of centers){const a=id.split(':').map(Number),point=a.map(v=>(v+.5)*VOLUME_VOXEL),last=sampleVolumeDensity(before,point),now=sampleVolumeDensity(w,point);
   assert.equal(last,(densityNode(before,...a)+densityNode(before,...a.map(v=>v+1)))/32);assert.equal(now,(densityNode(w,...a)+densityNode(w,...a.map(v=>v+1)))/32);
   if(last<=0&&now>0)filled++;else if(last>0&&now<=0)cut++;
  }
  assert.equal(result.filled,filled);assert.equal(result.cut,cut);assert.ok(result.spent>=filled&&result.spent<=stock+(result.reward.stone??0));
 }
 for(const seed of [7,512,117167442,1313]){
  const w=createPlanetVolume(seed),n=vnorm([-.15,-.06,1]),r=planetSurfaceRadius(w,n);for(const d of [0,26,48])assert.ok(excavateVolume(w,vscale(n,r-d),38).changed);
  for(const [radius,stock,restore,offset] of [[48,0,true,0],[72,4,true,0],[48,30,true,0],[36,300,true,0],[48,300,false,12],[72,10,false,-8]]){
   const h=volumeBrushSurfaceRadius(w,n);assert.ok(h);verify(w,()=>terraformVolumeSurface(w,vscale(n,h),r+offset,radius,stock,{restore,regolith:true}),stock);
  }
  const q=w.mouth.tunnel[4],hit=raycastVolume(w,q,vscale(vnorm(q),-1),140);assert.ok(hit);for(const stock of [1,100])verify(w,()=>backfillVolumeCave(w,hit.point,48,stock),stock);
 }
});
