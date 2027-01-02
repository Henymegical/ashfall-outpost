// Run against a COPY of the normal campaign's saved terrain. The old
// prop-worker algorithm is retained here only as an exact comparison.
import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {createPlanetVolume,serializePlanetVolume,applyVolumeEdits,excavateVolume,terraformVolumeSurface,planetSurfaceRadius,vnorm,vscale,vadd,vlength} from '../shared/simulation/planet-volume.js';
import {volumeSurfaceProps} from '../shared/simulation/volume-surface.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {createVolumeTerrainSyncPublisher} from '../src/volume-terrain-sync.js';
const file=process.argv[2];if(!file)throw Error('Provide actual saved world');const raw=JSON.parse(await readFile(file,'utf8')).volumeWorld,w=createPlanetVolume(raw.seed,raw),initialNodes=w.edits.size,pub=createVolumeTerrainSyncPublisher(w);
const n=vnorm([-.11,.07,1]),p=vscale(n,planetSurfaceRadius(w,n)),f=planetTangentBasis(p),oldTimes=[],newTimes=[],oldPrep=[],newPrep=[];
let epoch=0,lastEpoch=-1,oldWorld=null,oldRevision=-1,bytesOld=0,bytesNew=0,editCalls=0,none=0,props=0,response;
globalThis.self={postMessage:r=>{response=r;}};await import('../src/volume-prop-worker.js');const current=self.onmessage;
for(let i=0;i<42;i++){
 const radial=vnorm(vadd(p,vscale(f.right,Math.sin(i*.27)*850))),position=vscale(radial,planetSurfaceRadius(w,radial));
 if(i%3===1){const editPoint=vscale(vnorm(vadd(p,vscale(f.forward,25*i))),planetSurfaceRadius(w,vnorm(vadd(p,vscale(f.forward,25*i))))),edit=i%2?excavateVolume(w,editPoint,28):terraformVolumeSurface(w,editPoint,vlength(editPoint)+10,40,10000,{regolith:true});if(edit.changed){pub.note(++epoch,edit.dirty);editCalls++;}}
 const base={seed:w.seed,token:i,revision:epoch,position,radius:2450,overrides:[]};let oldData,newData,oldResult,newResult;
 const oldRun=()=>{let t=performance.now();oldData=structuredClone({...base,raw:serializePlanetVolume(w)});oldPrep.push(performance.now()-t);t=performance.now();if(!oldWorld)oldWorld=createPlanetVolume(w.seed,oldData.raw);else if(oldRevision!==epoch)applyVolumeEdits(oldWorld,oldData.raw.edits);oldRevision=epoch;oldResult=volumeSurfaceProps(oldWorld,oldData.position,new Map(oldData.overrides),oldData.radius);oldTimes.push(performance.now()-t);};
 const newRun=()=>{let t=performance.now();const packet=pub.payload(lastEpoch);if(!packet.patch&&!packet.raw)none++;newData=structuredClone({...base,epoch,...packet});newPrep.push(performance.now()-t);t=performance.now();current({data:newData});newTimes.push(performance.now()-t);assert.ok(!response.error,response.error);lastEpoch=response.epoch;newResult=response.props;};
 if((i+(process.env.NATURE_SWAP==='1'?1:0))%2){oldRun();newRun();}else{newRun();oldRun();}assert.deepEqual(newResult,oldResult,'props '+i);props+=newResult.length;bytesOld+=Buffer.byteLength(JSON.stringify(oldData));bytesNew+=Buffer.byteLength(JSON.stringify(newData));
}
delete globalThis.self;const med=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)],sum=a=>a.reduce((s,n)=>s+n,0);
console.log('NATURE_SYNC_AUDIT_PASS',JSON.stringify({seed:w.seed,initialNodes,finalNodes:w.edits.size,requests:42,editCalls,unchangedPackets:none,props,bytesOld,bytesNew,oldPrepTotalMs:sum(oldPrep),newPrepTotalMs:sum(newPrep),oldWorkerTotalMs:sum(oldTimes),newWorkerTotalMs:sum(newTimes),oldWorkerMedianMs:med(oldTimes),newWorkerMedianMs:med(newTimes)}));
