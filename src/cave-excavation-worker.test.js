import test from 'node:test';
import assert from 'node:assert/strict';
import {surveyCave} from '../shared/simulation/cave-layout.js';
import {caveDistanceField,computeCaveGroundPatch,patchCaveGroundMaterial} from './cave-visual.js';
import {caveExcavationMap} from './cave-excavation-visual.js';

function fixture(sector=2){
 const layout=surveyCave(sector,54),map=caveExcavationMap(layout),cols=map[0].length;
 const id=layout.digSites[0].ids[0],x=id%cols,y=Math.floor(id/cols),changed=[{x,y}],next=map.map(r=>r.slice());next[y][x]='.';
 const bw=1150,bh=850,params={x0:-900,y0:-650,sampleStep:3.2,c:Math.SQRT1_2,s:Math.SQRT1_2,tilt:Math.SQRT1_2};
 const original=new Uint8ClampedArray(bw*bh*4).fill(60);
 const make=(l=layout,mapForDistance=map)=>{
  const pixels=original.slice();
  return {map,params,pixels,bw,bh,tile:64,w:bw*2,h:bh*2,distance:caveDistanceField(mapForDistance,64),
    material:{...params,layout:{...l,grid:map},seed:123,step:1.6,baseWidth:bw,baseHeight:bh,basePixels:pixels}};
 };
 return {layout,map,next,id,changed,original,make};
}
test('independent speculative worker bake is byte-identical to synchronous ground patch, including deeper habitat colour',()=>{
 const f=fixture(),g=f.make(),separate=surveyCave(f.layout.sector,f.layout.seed),copy=f.make(separate,f.next);
 const main=computeCaveGroundPatch(f.layout,f.next,g,f.changed),worker=computeCaveGroundPatch(separate,f.next,copy,f.changed);
 assert.deepEqual(worker.data,main.data);assert.deepEqual(copy.pixels,g.pixels);
 assert.equal(worker.a,main.a);assert.equal(worker.b,main.b);assert.equal(worker.w,main.w);assert.equal(worker.h,main.h);
});
test('prepared patch applies only for the exact opened cell and map version',()=>{
 const f=fixture(1),worker=f.make(),r=computeCaveGroundPatch(f.layout,f.next,worker,f.changed);
 const stride=(r.right-r.left)*4,low=new Uint8ClampedArray(stride*(r.bottom-r.top));
 for(let j=r.top;j<r.bottom;j++)low.set(worker.pixels.subarray((j*worker.bw+r.left)*4,(j*worker.bw+r.right)*4),(j-r.top)*stride);
 const setup=version=>{
  const g=f.make();let written;
  g.ctx={createImageData(w,h){return {width:w,height:h,data:new Uint8ClampedArray(w*h*4)}},putImageData(fine){written=fine.data}};
  g.tex={};g.prepared={id:f.id,version,result:{...r,low}};
  const scene={layout:f.layout,caveGroundMaterial:g,game:{renderer:{}}};
  patchCaveGroundMaterial(scene,f.next);return {g,scene,written};
 };
 const exact=setup(0);assert.equal(exact.scene.lastExcavationMaterialProfile.prepared,true);assert.deepEqual(exact.written,r.data);assert.deepEqual(exact.g.pixels,worker.pixels);
 const stale=setup(1);assert.equal(stale.scene.lastExcavationMaterialProfile.prepared,false);assert.deepEqual(stale.written,r.data);
});

import {caveMaterialSampler} from './cave-visual.js';
test('fractured basalt returns at the wall rim while deep bedrock stays dark',()=>{
 const l=surveyCave(1,10000),map=caveExcavationMap(l),distance=caveDistanceField(map,64),params={x0:0,y0:0,sampleStep:3.2,c:1,s:0,tilt:Math.SQRT1_2};
 const sample=caveMaterialSampler(l,map,64,params,distance),pixel=new Uint8ClampedArray(4),tones=new Set();let checked=0;
 for(let j=0;j<400;j+=7)for(let i=0;i<800;i+=7){
  const x=(i+.5)*3.2,y=(j+.5)*3.2*Math.SQRT2,d=distance(x,y);
  if(d>=-8)continue;
  sample(i,j,pixel,0);
  if(d<=-132){assert.ok(pixel[0]>=12&&pixel[0]<=20&&pixel[1]>=11&&pixel[1]<=19&&pixel[2]>=20&&pixel[2]<=28&&pixel[3]===255);checked++;}
  else if(d>=-65)tones.add(pixel[0]);
 }
 assert.ok(checked>1000);assert.ok(tones.size>6,'rock relief should retain natural shades');
});
test('a sealed annex reveals many real floor cells and an exact prepared multi-cell patch remains byte-identical',()=>{
 const f=fixture(4),l=f.layout,a=l.annexes[0],cols=l.grid[0].length,map=caveExcavationMap(l);
 assert.ok(a.chamber.every(id=>map[Math.floor(id/cols)][id%cols]==='#'));
 const dug=new Set(l.dug);dug.add(a.gateId);const next=caveExcavationMap({...l,dug}),changed=[];
 for(let y=0;y<map.length;y++)for(let x=0;x<cols;x++)if(map[y][x]!==next[y][x])changed.push({x,y});
 assert.ok(changed.length>12);
 const g=f.make(),worker=f.make(surveyCave(4,54),next),main=computeCaveGroundPatch(l,next,g,changed),r=computeCaveGroundPatch(surveyCave(4,54),next,worker,changed);
 assert.deepEqual(main.data,r.data);assert.deepEqual(g.pixels,worker.pixels);
 const stride=(r.right-r.left)*4,low=new Uint8ClampedArray(stride*(r.bottom-r.top));
 for(let j=r.top;j<r.bottom;j++)low.set(worker.pixels.subarray((j*worker.bw+r.left)*4,(j*worker.bw+r.right)*4),(j-r.top)*stride);
 const exact=f.make(),signature=changed.map(p=>p.y*cols+p.x+':'+next[p.y][p.x]).join(',');
 exact.ctx={createImageData(w,h){return {width:w,height:h,data:new Uint8ClampedArray(w*h*4)}},putImageData(fine){assert.deepEqual(fine.data,r.data);}};
 exact.tex={};exact.prepared={id:a.gateId,key:signature,version:0,result:{...r,low}};
 const scene={layout:l,caveGroundMaterial:exact,game:{renderer:{}}};patchCaveGroundMaterial(scene,next);
 assert.equal(scene.lastExcavationMaterialProfile.prepared,true);assert.deepEqual(exact.pixels,worker.pixels);
});
