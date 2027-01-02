import assert from 'node:assert/strict';
import {createPlanetVolume,sampleVolumeDensity,planetSurfaceRadius,excavateVolume,applyVolumeEdits,vadd,vscale,vnorm} from '../shared/simulation/planet-volume.js';
import {makePlanetCamera,planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {volumeCameraGroundChunkIds} from '../src/volume-streaming-ground.js';
const exact=(w,p)=>sampleVolumeDensity(w,p),cases=[];
for(const seed of [512,117167442,1313]){
 const world=createPlanetVolume(seed),radial=vnorm([-.11,.07,1]),r=planetSurfaceRadius(world,radial);excavateVolume(world,vscale(radial,r-12),42);
 // Include high backfill outside natural surface, not merely default relief.
 const node=vscale(radial,r+170).map(x=>Math.round(x/16));applyVolumeEdits(world,[[node.join(':'),512,99999]]);
 const surface=world.mouth.approach,frame=planetTangentBasis(surface);
 for(let i=0;i<120;i++){const angle=i*Math.PI/60,local=vnorm(vadd(surface,vadd(vscale(frame.right,Math.cos(angle)*380),vscale(frame.forward,Math.sin(angle)*380)))),p=vscale(local,planetSurfaceRadius(world,local));
  cases.push([world,makePlanetCamera(p,planetTangentBasis(p),{yaw:angle,pitch:.055+.42*(i%12)/11,distance:[180,580,1050][i%3],perspective:[.16,.5,1][i%3],zoom:[.8,1.8,6][i%3],width:1920,height:1080})]);}
}
const old=cases.map(args=>volumeCameraGroundChunkIds(...args,exact)),current=cases.map(args=>volumeCameraGroundChunkIds(...args));assert.deepEqual(current,old);assert.ok(current.filter(v=>v.length).length>180);
const a=[],b=[];for(let repeat=0;repeat<9;repeat++){for(const [series,slow] of repeat%2?[[b,false],[a,true]]:[[a,true],[b,false]]){const start=performance.now();for(const args of cases)slow?volumeCameraGroundChunkIds(...args,exact):volumeCameraGroundChunkIds(...args);series.push(performance.now()-start);}}const median=v=>v.sort((a,b)=>a-b)[Math.floor(v.length/2)];
console.log('GROUND_STREAMING_AUDIT_PASS',JSON.stringify({poses:cases.length,chunkReferences:current.reduce((n,a)=>n+a.length,0),oldMs:median(a),newMs:median(b)}));
