import assert from 'node:assert/strict';
import {createVolumeGroundCache} from '../src/volume-ground-cache.js';
import {createPlanetVolume, vnorm,vadd,vscale,planetSurfaceRadius,excavateVolume,vlength} from '../shared/simulation/planet-volume.js';
import {volumeSurfaceProps} from '../shared/simulation/volume-surface.js';
import {volumeUnitCenter} from '../shared/simulation/volume-grid.js';
import {makePlanetCamera,planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {volumePropHorizon,volumeDistanceMemo} from '../shared/simulation/volume-spatial-memo.js';
const worlds=[];
for(const seed of [512,117167442,1313]){
 const world=createPlanetVolume(seed),origin=world.mouth.approach,props=volumeSurfaceProps(world,origin,new Map(),2450).map(p=>({...p,base:volumeUnitCenter(world,p)})),frames=[],frame=planetTangentBasis(origin);
 const ref=createVolumeGroundCache(),fast=createVolumeGroundCache();
 const old=p=>ref.get(p.kind+':'+p.x+':'+p.y+':'+p.w+':'+p.h,p.base,Math.max(p.w??0,p.h??0)*.5,()=>volumeUnitCenter(world,p,{accurate:true}));
 const next=p=>fast.getProp(p,p.base,()=>volumeUnitCenter(world,p,{accurate:true}));
 for(let i=0;i<120;i++){const n=vnorm(vadd(origin,vscale(frame.right,Math.floor(i/20)*12))),pos=vscale(n,planetSurfaceRadius(world,n)),camera=makePlanetCamera(pos,planetTangentBasis(pos),{yaw:i*Math.PI/24,pitch:.087+1.397*(.5+.5*Math.sin(i*.27)),distance:580,perspective:.16,zoom:[.8,1.8,6][i%3],width:1920,height:1080});frames.push(props.filter(p=>volumePropHorizon(p.base,camera.eye)>=-20&&volumeDistanceMemo(p.base,pos)<=2630));}
 for(const frame of frames)for(const p of frame){const a=old(p),b=next(p);assert.equal(a.revision,b.revision);assert.deepEqual(a.point,b.point);}
 const target=props.find(p=>p.kind==='rock'&&volumeDistanceMemo(p.base,origin)<400)??props[0],cut=excavateVolume(world,vscale(vnorm(target.base),vlength(target.base)-12),26);assert.equal(cut.error,null);assert.equal(ref.invalidate(cut.dirty),fast.invalidate(cut.dirty));
 for(const frame of frames)for(const p of frame){assert.deepEqual(old(p).point,next(p).point);}
 assert.deepEqual(ref.metrics,fast.metrics);worlds.push({frames,old,next,metrics:fast.metrics});
}
const med=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)],a=[],b=[];let checksum=0,count=0;for(let i=0;i<9;i++)for(const [dest,key] of i%2?[[b,'next'],[a,'old']]:[[a,'old'],[b,'next']]){const start=performance.now();count=0;for(const w of worlds)for(const frame of w.frames)for(const p of frame){checksum+=w[key](p).point[0];count++;}dest.push(performance.now()-start);}
console.log(JSON.stringify({frames:360,queries:count,oldMs:med(a),newMs:med(b),checksum,cache:worlds.map(w=>w.metrics)}));
