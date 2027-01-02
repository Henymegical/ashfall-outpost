import {test} from 'node:test';import assert from 'node:assert/strict';
import {volumeNatureRadius,volumeNatureRange,volumeNatureOpacity,volumeDistanceFade,volumeEaseVisibility,volumeHorizonFade,volumeSurfaceFade} from './volume-nature-stream.js';
test('preload covers normal and ultrawide view at maximum zoom plus motion/fade guard',()=>{
 for(const [w,h] of [[1280,720],[1920,1080],[2560,1080],[3440,1440],[2560,720]]){const half=1150*Math.tan(55*Math.PI/360),visible=Math.hypot(half*w/h,half/Math.sin(Math.PI/4)),r=volumeNatureRange(w,h);assert.ok(r.preload>=visible+400);assert.ok(r.fadeEnd<r.prepare&&r.prepare<r.preload);assert.ok(r.fadeStart<r.fadeEnd);}
 assert.equal(volumeNatureRadius(400,800),2450);assert.equal(volumeNatureRadius(8000,400),3400);
});
test('new distant nature fades smoothly in both directions without hiding nearby collision',()=>{
 assert.equal(volumeNatureOpacity(0,1500),0);assert.equal(volumeNatureOpacity(240,1500),.5);assert.equal(volumeNatureOpacity(480,1500),1);assert.equal(volumeNatureOpacity(0,100),0);assert.equal(volumeNatureOpacity(90,100),.5);assert.equal(volumeNatureOpacity(180,100),1);assert.ok(Math.abs(volumeNatureOpacity(120,119)-volumeNatureOpacity(120,121))<.001);
 const r=volumeNatureRange(1920,1080);assert.equal(volumeDistanceFade(r.fadeStart,r.fadeStart,r.fadeEnd),1);assert.equal(volumeDistanceFade((r.fadeStart+r.fadeEnd)/2,r.fadeStart,r.fadeEnd),.5);assert.equal(volumeNatureOpacity(900,r.fadeEnd,r),0);assert.ok(volumeEaseVisibility(1,0,50)<1&&volumeEaseVisibility(1,0,50)>.5);
});

test('nature fades before the physical horizon cull',()=>{assert.equal(volumeHorizonFade(-20),0);assert.equal(volumeHorizonFade(30),.5);assert.equal(volumeHorizonFade(80),1);});

test('surface layers disappear continuously before the underground data is retired',()=>{assert.equal(volumeSurfaceFade(0),1);assert.equal(volumeSurfaceFade(1),0);let last=1;for(let i=1;i<=100;i++){const a=volumeSurfaceFade(i/100);assert.ok(a<=last&&last-a<.025);last=a;}});

import {volumeEditsAffectNature,volumeUnsupportedNature,filterVolumeNature,volumeNatureRequestCurrent,volumeRetirementOpacity} from './volume-nature-stream.js';
import {createPlanetVolume,serializePlanetVolume,excavateVolume,applyVolumeEdits,volumeDepth,VOLUME_VOXEL,planetSurfaceRadius,vnorm,vscale} from '../shared/simulation/planet-volume.js';
import {volumeSurfaceProps,volumeSurfaceSupportPoint} from '../shared/simulation/volume-surface.js';
import {createVolumeTerrainSyncPublisher} from './volume-terrain-sync.js';
import {unit} from '../shared/simulation/factory.js';
import {propId} from '../shared/simulation/world.js';

test('accepted shallow density edits invalidate only unsupported natural props; deep and stale patches are ignored',()=>{
 const w=createPlanetVolume(7),client=createPlanetVolume(7),center=vscale(vnorm([.25,.25,1]),planetSurfaceRadius(w,[.25,.25,1])),props=volumeSurfaceProps(client,center,new Map(),550),target=props.find(p=>p.kind!=='deposit');assert.ok(target);
 const sample=volumeSurfaceSupportPoint(w,target),cut=excavateVolume(w,sample,26);assert.equal(cut.error,null);
 const nodes=[],dirty=applyVolumeEdits(client,serializePlanetVolume(w).edits,nodes);
 assert.ok(nodes.length&&dirty.length&&volumeEditsAffectNature(client,nodes));assert.ok(volumeUnsupportedNature(client,props,dirty).includes(target));
 const stale=[];assert.deepEqual(applyVolumeEdits(client,serializePlanetVolume(w).edits,stale),[]);assert.equal(stale.length,0);
 const deep=w.mouth.chamber.map(v=>Math.round(v/VOLUME_VOXEL));assert.ok(volumeDepth(w,vscale(deep,VOLUME_VOXEL))>60);assert.equal(volumeEditsAffectNature(client,[deep]),false);
});
test('client keeps current hp and construction priority even when an old worker result completes',()=>{
 const natural={kind:'tree',x:3200,y:3200,w:32,h:32,hp:3,volumeNatural:true},other={...natural,x:3264},starter={...natural,kind:'deposit',volumeNatural:false},building={...unit('belt',3200,3200),volumeGrid:true};
 const overrides=new Map([[propId(other),1]]);
 assert.deepEqual(filterVolumeNature([natural,other,starter,other],overrides,[building]),[{...other,hp:1},starter]);
 const state={natureToken:4,natureGeometryRevision:2,natureRegion:'surface'};
 assert.equal(volumeNatureRequestCurrent(state,{token:4,revision:1}),false);assert.equal(volumeNatureRequestCurrent(state,{token:3,revision:2}),false);assert.equal(volumeNatureRequestCurrent(state,{token:4,revision:2}),true);state.natureRegion='underground';assert.equal(volumeNatureRequestCurrent(state,{token:4,revision:2}),false);
});
test('actual prop worker accepts exact terrain patches, no-op movement and same-seed reset',async()=>{
 const savedSelf=globalThis.self,results=[];globalThis.self={postMessage:r=>results.push(r)};
 try{
  await import('./volume-prop-worker.js');const w=createPlanetVolume(7),n=vnorm([.25,.25,1]),position=vscale(n,planetSurfaceRadius(w,n)),pub=createVolumeTerrainSyncPublisher(w);
  const send=(token,revision,epoch,from,overrides=[])=>self.onmessage({data:{token,revision,epoch,seed:7,...pub.payload(from),overrides,position,radius:550}});
  send(1,0,0,-1);const first=results.at(-1),target=first.props.find(p=>p.kind!=='deposit');assert.ok(target);assert.equal(first.epoch,0);
  const cut=excavateVolume(w,volumeSurfaceSupportPoint(w,target),26);assert.equal(cut.error,null);pub.note(1,cut.dirty);send(2,1,1,0);const next=results.at(-1);
  assert.equal(next.revision,1);assert.equal(next.epoch,1);assert.deepEqual(next.props,volumeSurfaceProps(w,position,new Map(),550));assert.ok(!next.props.some(p=>propId(p)===propId(target)));
  const other=next.props.find(p=>p.kind!=='deposit'),overrides=[[propId(other),0]];assert.deepEqual(pub.payload(1),{});send(3,1,1,1,overrides);assert.deepEqual(results.at(-1).props,volumeSurfaceProps(w,position,new Map(overrides),550));
  self.onmessage({data:{token:4,revision:2,epoch:2,seed:7,position,radius:550,overrides:[],patch:{from:0,edits:[],mined:[],filled:[]}}});assert.match(results.at(-1).error,/terrain-sync-required/);
  w.edits.clear();w.nodeVersions.clear();w.editSequence=0;w.mined.clear();w.filled.clear();w.editChunks.clear();w.chunks.clear();w.revisions.clear();w.baseNodes.clear();pub.note(2,cut.dirty,{reset:true});assert.ok(pub.payload(1).raw);send(5,2,2,1);assert.deepEqual(results.at(-1).props,first.props);
 }finally{if(savedSelf===undefined)delete globalThis.self;else globalThis.self=savedSelf;}
});

test('retiring unsupported nature fades from its existing alpha smoothly to zero',()=>{let prev=.8;assert.equal(volumeRetirementOpacity(prev,0),prev);for(let t=10;t<=480;t+=10){const alpha=volumeRetirementOpacity(.8,t);assert.ok(alpha<=prev&&prev-alpha<.03);prev=alpha;}assert.equal(prev,0);});
test('solid-roof transition removes exterior ghosts smoothly before the cross-section finishes',async()=>{
 const {volumeExteriorFade}=await import('./volume-nature-stream.js');
 assert.equal(volumeExteriorFade(0),1);assert.equal(volumeExteriorFade(.75),0);
 assert.ok(volumeExteriorFade(.35)>.5&&volumeExteriorFade(.683)<.04);
 let previous=1;for(let i=0;i<=100;i++){const value=volumeExteriorFade(i/100);assert.ok(value<=previous+1e-8&&value>=0);previous=value;}
});

import {volumeNaturePreparation,sortVolumeNatureQueue,volumeNatureViewChanged,scanVolumeNatureQueue} from './volume-nature-stream.js';
import {makePlanetCamera,planetTangentBasis,projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {vdot,vsub,vlength} from '../shared/simulation/planet-volume.js';
test('prepared nature projection preserves real preload visibility at horizontal, top and hybrid views',()=>{
 const p=[0,0,3072],frame=planetTangentBasis(p),range={prepare:2300},points=[];
 for(let x=-2600;x<=2600;x+=130)for(let y=-2600;y<=2600;y+=170)points.push(vscale(vnorm([x,y,3072]),3072));
 for(const pitch of [.035,.65,1.52])for(const yaw of [-2,-.4,1.9])for(const perspective of [0,.5,1]){
  const camera=makePlanetCamera(p,frame,{pitch,yaw,perspective,distance:580,near:-1000,width:1920,height:1080}),zoom=1.6,maxCamera={...camera,scale:camera.scale*(580/1150)/zoom};const prep=volumeNaturePreparation(camera,p,zoom,range);
  for(const q of points){const d=vlength(vsub(q,p)),proj=projectPlanetPoint(maxCamera,q),reference=d<420||d<=range.prepare&&Boolean(proj)&&proj.x>=-210&&proj.x<=camera.width+210&&proj.y>=-210&&proj.y<=camera.height+210&&vdot(vnorm(q),vsub(camera.eye,q))>=-60;assert.equal(prep.visible(q,d),reference);}
 }
});
test('queue sorts by physical distance without recomputing keys and restarts for pitch changes',()=>{
 const rows=[{q:[3,0,0]},{q:[1,0,0]},{q:[-1,0,0]},{q:[-4,0,0]}];let calls=0;
 sortVolumeNatureQueue(rows,r=>{calls++;return r.q;},[0,0,0]);assert.deepEqual(rows.map(r=>r.q[0]),[1,-1,3,-4]);assert.equal(calls,4);
 const a={yaw:0,pitch:.6,distance:580,width:1920,height:1080};assert.ok(!volumeNatureViewChanged(a,{...a,pitch:.62}));assert.ok(volumeNatureViewChanged(a,{...a,pitch:.7}));assert.ok(volumeNatureViewChanged(a,{...a,distance:620}));
});
test('invisible pending rows obey a hard scan budget and the cursor reaches later visible props',()=>{
 const queue=Array.from({length:1200},(_,i)=>i),created=[],opts={valid:()=>true,point:p=>p,preparation:{limit:Infinity,distance:p=>p,visible:p=>p>=1000},create:p=>created.push(p),now:()=>0,maxRows:128,maxCreates:12};
 let cursor=0,steps=0;while(true){const result=scanVolumeNatureQueue(queue,cursor,opts);assert.ok(result.examined<=128&&result.created<=12);cursor=result.cursor;steps++;if(result.complete)break;assert.ok(steps<100);}
 assert.equal(created.length,200);assert.equal(created[0],1000);assert.equal(queue.length,1000);
 const a=scanVolumeNatureQueue(queue,0,{...opts,now:(()=>{let t=0;return ()=>t+=5;})()});assert.equal(a.examined,32);assert.equal(a.complete,false);
});
