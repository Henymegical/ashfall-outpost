import test from 'node:test';import assert from 'node:assert/strict';
import {starShadowFrame,starShadowProject,volumeShadowDistanceWeight} from './volume-star-shadow-map.js';
import {vnorm,vadd,vscale,vdot} from '../shared/simulation/planet-volume.js';
test('world shadow map faces star and depth orders nearer blockers ahead of receivers',()=>{
 const s=vnorm([-.3,-.5,.9]),p=[50,150,3072],frame=starShadowFrame(p,s);assert.ok(Math.abs(vdot(frame.up,s))<1e-10);assert.ok(Math.abs(vdot(frame.right,s))<1e-10);
 const a=starShadowProject(frame,p),b=starShadowProject(frame,vadd(p,vscale(s,50)));assert.ok(Math.abs(a[0]-b[0])<1e-10);assert.ok(Math.abs(a[1]-b[1])<1e-10);assert.ok(b[2]<a[2]);assert.ok(a.every(x=>x>.48&&x<.52));
});

test('distant star shadow fades monotonically in world space before its caster is retired',()=>{for(const kind of [true,false]){const start=kind?480:650,end=kind?650:850;assert.equal(volumeShadowDistanceWeight(start-5,kind),1);assert.equal(volumeShadowDistanceWeight(end+5,kind),0);let prior=1;for(let d=start;d<=end;d++){const next=volumeShadowDistanceWeight(d,kind);assert.ok(next<=prior&&prior-next<.015);prior=next;}assert.equal(prior,0);assert.ok(volumeShadowDistanceWeight((start+end)/2,kind)>0&&volumeShadowDistanceWeight((start+end)/2,kind)<1);}});

import {bindStarShadowUniforms} from './volume-star-shadow-map.js';
test('both renderer contexts bind fractional shadow strength, not a boolean cutoff',()=>{
 let strength;const gl={TEXTURE0:0,TEXTURE_2D:1,uniform1i(){},uniform1f(_,v){strength=v;},activeTexture(){},bindTexture(){},uniform3fv(){}};const frame={center:[0,0,0],right:[1,0,0],up:[0,1,0],star:[0,0,1]};
 bindStarShadowUniforms(gl,{}, {frame,strength:.27});assert.equal(strength,.27);bindStarShadowUniforms(gl,{}, {frame:null,strength:.8});assert.equal(strength,0);
});

import {starShadowChunkIntersects} from './volume-star-shadow-map.js';
import {createPlanetVolume,VOLUME_CHUNK,vlength,vsub} from '../shared/simulation/planet-volume.js';
import {meshVolumeChunk} from '../shared/simulation/planet-volume-mesh.js';
import {localVolumeChunkIds,volumeCameraGroundChunkIds} from './planet-volume-renderer.js';
import {makePlanetCamera,planetTangentBasis} from '../shared/simulation/planet-camera.js';
test('star clip rejection excludes only complete chunks outside the real shadow-map volume',()=>{
 const world=createPlanetVolume(1313),p=[0,0,3071],frame=planetTangentBasis(p),ids=new Set(localVolumeChunkIds(p));
 // A previous surface neighbourhood may remain installed as the explorer
 // crosses a long slope; it must not be reuploaded into the shadow map.
 const old=vscale(vnorm([.43,0,1]),3071);for(const id of localVolumeChunkIds(old))if(ids.size<48)ids.add(id);
 for(let yaw=0;yaw<Math.PI*2;yaw+=.34)for(const id of volumeCameraGroundChunkIds(world,makePlanetCamera(p,frame,{yaw,pitch:.10,distance:580,perspective:.16})))if(ids.size<64)ids.add(id);
 const meshes=[...ids].map(id=>({center:id.split(':').map(n=>(Number(n)+.5)*VOLUME_CHUNK),positions:meshVolumeChunk(world,id).positions})).filter(m=>m.positions.length);
 let oldTriangles=0,newTriangles=0,culled=0;
 for(let k=0;k<12;k++){const a=k*Math.PI/6,star=vnorm([Math.cos(a),Math.sin(a),.3+(.7*(k%3)/2)]),f=starShadowFrame(p,star);
  for(const m of meshes){if(vlength(vsub(m.center,p))>1800)continue;oldTriangles+=m.positions.length/9;if(starShadowChunkIntersects(f,m.center)){newTriangles+=m.positions.length/9;continue;}
   culled++;const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
   for(let i=0;i<m.positions.length;i+=3){const q=starShadowProject(f,m.positions.subarray(i,i+3));for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],q[j]);hi[j]=Math.max(hi[j],q[j]);}}
   assert.ok(lo.some(n=>n>1)||hi.some(n=>n<0),'every actual vertex outside the same clip plane');
  }
 }
 assert.ok(culled>0&&newTriangles<oldTriangles);console.log('STAR_CHUNK_CULL',JSON.stringify({seed:1313,meshes:meshes.length,culled,oldTriangles,newTriangles}));
});

test('second GL context uses the actual primary shadow frame immediately even within its old throttle window',async()=>{
 const {createVolumeStarShadowMap}=await import('./volume-star-shadow-map.js');let time=0,serial=0;const gl=new Proxy({
  createProgram:()=>++serial,createShader:()=>++serial,createTexture:()=>++serial,createFramebuffer:()=>++serial,createRenderbuffer:()=>++serial,createBuffer:()=>++serial,getShaderParameter:()=>true,getProgramParameter:()=>true,getAttribLocation:()=>0,getUniformLocation:()=>0,FRAMEBUFFER_COMPLETE:1,checkFramebufferStatus:()=>1
 },{get:(target,key)=>key in target?target[key]:typeof key==='string'&&key===key.toUpperCase()?0:()=>{}});
 const p=[0,0,3072],star=vnorm([1,0,-.02]),first=starShadowFrame(p,star),next=starShadowFrame([80,0,3072],star),map=createVolumeStarShadowMap(gl,{clock:()=>time});
 map.update(p,star,[],0,.5,null,first);assert.equal(map.frame,first);assert.equal(map.metrics.updates,1);
 time=16;map.update(p,star,[],1,.4,null,next);assert.equal(map.frame,next);assert.equal(map.strength,.4);assert.equal(map.metrics.updates,2);
 time=32;map.update(p,star,[],1,.3,null,next);assert.equal(map.metrics.updates,2);map.update(p,star,[],1,0,null,next);assert.equal(map.frame,null);
 time=48;map.update(p,star,[],2,.2,null,first);assert.equal(map.frame,first);assert.equal(map.metrics.updates,3);map.destroy();
});
