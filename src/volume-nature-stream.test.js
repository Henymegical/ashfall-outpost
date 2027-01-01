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
test('actual prop worker incorporates new versioned shallow edits without regenerating the immutable region',async()=>{
 const savedSelf=globalThis.self,results=[];globalThis.self={postMessage:r=>results.push(r)};
 try{
  await import('./volume-prop-worker.js');const w=createPlanetVolume(7),n=vnorm([.25,.25,1]),position=vscale(n,planetSurfaceRadius(w,n));
  const send=(token,revision)=>self.onmessage({data:{token,revision,seed:7,raw:serializePlanetVolume(w),overrides:[],position,radius:550}});
  send(1,0);const first=results.at(-1),target=first.props.find(p=>p.kind!=='deposit');assert.ok(target);
  assert.equal(excavateVolume(w,volumeSurfaceSupportPoint(w,target),26).error,null);send(2,1);const next=results.at(-1);
  assert.equal(next.revision,1);assert.deepEqual(next.props,volumeSurfaceProps(w,position,new Map(),550));assert.ok(!next.props.some(p=>propId(p)===propId(target)));
 }finally{if(savedSelf===undefined)delete globalThis.self;else globalThis.self=savedSelf;}
});

test('retiring unsupported nature fades from its existing alpha smoothly to zero',()=>{let prev=.8;assert.equal(volumeRetirementOpacity(prev,0),prev);for(let t=10;t<=480;t+=10){const alpha=volumeRetirementOpacity(.8,t);assert.ok(alpha<=prev&&prev-alpha<.03);prev=alpha;}assert.equal(prev,0);});
test('solid-roof transition removes exterior ghosts smoothly before the cross-section finishes',async()=>{
 const {volumeExteriorFade}=await import('./volume-nature-stream.js');
 assert.equal(volumeExteriorFade(0),1);assert.equal(volumeExteriorFade(.75),0);
 assert.ok(volumeExteriorFade(.35)>.5&&volumeExteriorFade(.683)<.04);
 let previous=1;for(let i=0;i<=100;i++){const value=volumeExteriorFade(i/100);assert.ok(value<=previous+1e-8&&value>=0);previous=value;}
});
