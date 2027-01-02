import test from 'node:test';
import assert from 'node:assert/strict';
import {VOLUME_RADIUS,VOLUME_CORE_RADIUS,VOLUME_VOXEL,VOLUME_CHUNK_CELLS,createPlanetVolume,planetSurfaceRadius,baseVolumeDensity,sampleVolumeDensity,volumeChunk,volumeTemperature,volumeGravity,excavateVolume,serializePlanetVolume,naturalMouth,volumeDepth,vnorm,vscale,vadd,vdot} from './planet-volume.js';

test('compact planet has a genuinely curved outside, a naturally connected physical mouth, and protected hot core',()=>{
 const w=createPlanetVolume(7),r=planetSurfaceRadius(w,[0,0,1]);assert.equal(r,VOLUME_RADIUS);assert.ok(baseVolumeDensity(w,[0,0,r+32])<0);assert.ok(baseVolumeDensity(w,[0,0,0])>0);
 const m=naturalMouth(w);
 for(let i=1;i<m.tunnel.length;i++)for(let j=0;j<=10;j++){const a=m.tunnel[i-1],b=m.tunnel[i],p=a.map((v,k)=>v+(b[k]-v)*j/10);assert.ok(baseVolumeDensity(w,p)<0,'continuous actual air along mouth');}
 const mid=m.tunnel.at(-1);assert.ok(volumeDepth(w,mid)>180);assert.ok(volumeTemperature(w,[VOLUME_CORE_RADIUS+40,0,0])>660);assert.equal(excavateVolume(w,[VOLUME_CORE_RADIUS+40,0,0],26).error,'core-heat');
 assert.ok(Math.abs(vdot(volumeGravity(mid),vnorm(mid))+9.81)<1e-8);
});
test('neighboring volume chunks share every global boundary sample before and after a cross-seam dig',()=>{
 const w=createPlanetVolume(10000),a=volumeChunk(w,'0:0:8'),b=volumeChunk(w,'1:0:8'),s=VOLUME_CHUNK_CELLS+1,at=(c,x,y,z)=>c.values[(z*s+y)*s+x];
 for(let z=0;z<s;z++)for(let y=0;y<s;y++)assert.equal(at(a,s-1,y,z),at(b,0,y,z));
 let p;for(let y=48;y<220&&!p;y+=16)for(let z=2048;z<2270;z+=16){const q=[256,y,z];if(sampleVolumeDensity(w,q)>12){p=q;break;}}
 assert.ok(p,'actual host rock near a chunk boundary');const old=sampleVolumeDensity(w,p),dug=excavateVolume(w,p,34);assert.equal(dug.error,null);assert.ok(dug.dirty.includes('0:0:8')&&dug.dirty.includes('1:0:8'));assert.ok(sampleVolumeDensity(w,p)<0&&old>0);
 const a2=volumeChunk(w,'0:0:8'),b2=volumeChunk(w,'1:0:8');assert.notEqual(a2.revision,a.revision);for(let z=0;z<s;z++)for(let y=0;y<s;y++)assert.equal(at(a2,s-1,y,z),at(b2,0,y,z));
 const repeated=excavateVolume(w,p,34);assert.deepEqual(repeated.reward,{});assert.equal(repeated.changed,0);
 const copy=createPlanetVolume(w.seed,JSON.parse(JSON.stringify(serializePlanetVolume(w))));assert.equal(sampleVolumeDensity(copy,p),sampleVolumeDensity(w,p));assert.deepEqual(excavateVolume(copy,p,34).reward,{});
});
test('actual mining can join two independent empty areas through negative density without level portals',()=>{
 const w=createPlanetVolume(54),m=naturalMouth(w);let start=m.tunnel.at(-1),end=null;
 // Find actual solid immediately adjacent to the first natural chamber.
 for(const d of [[1,0,0],[0,1,0],[-1,0,0],[0,-1,0]])for(let i=100;i<240&&!end;i+=16){const p=vadd(start,vscale(d,i));if(sampleVolumeDensity(w,p)>10){end=p;break;}}
 assert.ok(end);assert.ok(sampleVolumeDensity(w,start)<0&&sampleVolumeDensity(w,end)>0);
 const distance=Math.hypot(...end.map((v,i)=>v-start[i])),n=Math.ceil(distance/12);
 let award=0;for(let i=0;i<=n;i++){const p=start.map((v,k)=>v+(end[k]-v)*i/n),r=excavateVolume(w,p,32);award+=Object.values(r.reward).reduce((a,b)=>a+b,0);}
 assert.ok(award>0);for(let i=0;i<=n;i++){const p=start.map((v,k)=>v+(end[k]-v)*i/n);assert.ok(sampleVolumeDensity(w,p)<0);}
 assert.equal(excavateVolume(w,end,32,{player:[0,0,VOLUME_RADIUS]}).error,'out-of-range');
});

test('hand cutter has one physical plan, a wider connected underground patch without changing the surface cutter',async()=>{
 const {manualVolumeDigPlan}=await import('./planet-volume.js'),{raycastVolume}=await import('./planet-volume-mesh.js');
 const w=createPlanetVolume(7),m=w.mouth,center=m.branches.find(b=>b.id==='deep').path.at(-1),up=vnorm(center),hit=raycastVolume(w,center,vscale(up,-1),140);
 assert.ok(hit);const plan=manualVolumeDigPlan(w,hit);assert.equal(plan.radius,34);assert.ok(plan.faceRadius>30);
 const surface=raycastVolume(w,[0,0,w.radius+40],[0,0,-1],100);assert.equal(manualVolumeDigPlan(w,surface).radius,26);
 const limited=excavateVolume(w,plan.center,plan.radius,{player:[0,0,w.radius]});assert.equal(limited.error,'out-of-range');
 const r=excavateVolume(w,plan.center,plan.radius);assert.equal(r.error,null);assert.ok(r.changed>25&&sampleVolumeDensity(w,plan.center)<0);
});

test('chunk-local mouth protection retains exact pre-optimization density across 72 chunks and three seeds',async()=>{
 const {createHash}=await import('node:crypto'),{volumeChunkKey}=await import('./planet-volume.js');
 const expected={7:'828a734cf2fae0db1810a7b56433588b1b810901bd26d45f65bf7278a21682bc',54:'289646a5b53869880d003e42dfcd7de93710ed5d151ebddc47ec86d5acd86ed4',10000:'6620d7e28c4e5f46be17e213d5dd6998b1c1fc154d913400e00f7400b4dd0f86'};
 // The checksums were calculated from the published c98c6b0 geometry,
 // including starter branches, remote entrances and neighbouring chunks.
 for(const seed of [7,54,10000]){
  const w=createPlanetVolume(seed),points=[...w.mouth.tunnel,...w.mouth.branches.flatMap(b=>b.path),...w.entrances.slice(1,3).flatMap(m=>m.tunnel)];
  // Keep the older checksum as an independent test of the unchanged
  // protected network, before the intentionally added surface entry wedge.
  for(const mouth of w.entrances)mouth.entry=null;
  const keys=[...new Set(points.map(volumeChunkKey))];for(const k of keys.slice(0,5)){const [x,y,z]=k.split(':').map(Number);keys.push([x,y+1,z].join(':'));}
  const h=createHash('sha256');for(const id of keys)h.update(Buffer.from(volumeChunk(w,id).values.buffer));assert.equal(h.digest('hex'),expected[seed]);
 }
});

test('natural mouth exposes a graded directional approach without altering the deep cave',async()=>{
 const {raycastVolume}=await import('./planet-volume-mesh.js');
 for(const seed of [7,54,10000]){
  const w=createPlanetVolume(seed),old=createPlanetVolume(seed),m=w.mouth,{forward,side}=m.entry;
  for(const e of old.entrances)e.entry=null;
  const hit=(world,along,across)=>{const n=vnorm(vadd(m.surface,vadd(vscale(forward,along),vscale(side,across)))),r=planetSurfaceRadius(world,n),h=raycastVolume(world,vscale(n,r+60),vscale(n,-1),220);assert.ok(h);return r-Math.hypot(...h.point);};
  let prev=hit(w,-140,0);
  for(let a=-120;a<=100;a+=20){const depth=hit(w,a,0);assert.ok(depth>=prev-1&&depth-prev<13,`walkable grade ${seed} ${a}: ${prev} to ${depth}`);prev=depth;}
  assert.ok(hit(w,-40,0)>hit(old,-40,0)+10);assert.ok(hit(w,-40,0)>hit(w,-40,75)+12);assert.ok(Math.abs(hit(w,-40,75)-hit(old,-40,75))<.2);
  // The actual rock brow connects continuously to the buried terrain: no
  // thin isolated floating cap with another opening immediately behind it.
  for(let a=160;a<=260;a+=20)assert.ok(hit(w,a,0)<0,`continuous roof ${seed} ${a}`);
  for(const p of [...m.tunnel.slice(3),m.chamber,...m.branches.flatMap(b=>b.path)])for(const d of [-48,0,48]){const q=vadd(p,vscale(vnorm(p),d));assert.equal(baseVolumeDensity(w,q),baseVolumeDensity(old,q));}
 }
});

test('non-mutating cut prediction matches tetrahedral density after the actual committed excavation',async()=>{
 const {sampleVolumeDensityAfterCut}=await import('./planet-volume.js');
 const w=createPlanetVolume(7),m=naturalMouth(w),center=vadd(m.tunnel[5],[24,32,-40]),points=[];
 for(let x=-32;x<=32;x+=7)for(let y=-32;y<=32;y+=11)for(let z=-32;z<=32;z+=13)points.push(vadd(center,[x,y,z]));
 const before=w.edits.size,predicted=points.map(p=>sampleVolumeDensityAfterCut(w,p,center,22));
 assert.equal(w.edits.size,before);const result=excavateVolume(w,center,22);assert.ok(result.changed>0);assert.deepEqual(points.map(p=>sampleVolumeDensity(w,p)),predicted);
});

test('surface edit interest streams distant real excavations but not unedited or unrelated deep chunks',async()=>{
 const {volumeStreamingChunks,volumeNearbyChunks,volumeChunkKey}=await import('./planet-volume.js'),w=createPlanetVolume(512),n=vnorm([-.11,.07,1]),position=vscale(n,planetSurfaceRadius(w,n)),far=vnorm(vadd(position,[560,0,0])),surface=vscale(far,planetSurfaceRadius(w,far));
 assert.ok(excavateVolume(w,surface,38).changed>0);const cache={},local=new Set(volumeNearbyChunks(position)),id=volumeChunkKey(surface),stream=volumeStreamingChunks(w,position,cache);assert.ok(!local.has(id)&&stream.includes(id));assert.ok(stream.filter(k=>!local.has(k)).every(k=>w.editChunks.has(k)));assert.deepEqual(volumeStreamingChunks(w,position,cache),stream);
 const remote=vscale(vnorm([-1,0,0]),planetSurfaceRadius(w,[-1,0,0]));assert.ok(excavateVolume(w,remote,30).changed>0);assert.ok(!volumeStreamingChunks(w,position,cache).includes(volumeChunkKey(remote)));
});
