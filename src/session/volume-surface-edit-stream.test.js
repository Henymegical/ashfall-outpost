import test from 'node:test';
import assert from 'node:assert/strict';
import {connectLocal} from './local-session.js';
import {createMatch,addPlayer} from '../../shared/simulation/match.js';
import {serializeVolumeMatch} from '../../shared/simulation/volume-match.js';
import {createVolumePlayer} from '../../shared/simulation/planet-volume-player.js';
import {vnorm,vscale,vadd,planetSurfaceRadius,excavateVolume,volumeChunkKey,volumeNearbyChunks} from '../../shared/simulation/planet-volume.js';
test('local session sends a saved distant surface edit before the player approaches',()=>{
 const seed=512,m=createMatch(0,seed,{volume:true}),a=addPlayer(m,'local'),w=m.volumeWorld,n=vnorm([-.11,.07,1]),position=vscale(n,planetSurfaceRadius(w,n)+2),far=vnorm(vadd(position,[560,0,0])),point=vscale(far,planetSurfaceRadius(w,far));a.volumeActor=createVolumePlayer(w,{position});const dug=excavateVolume(w,point,38);assert.ok(dug.changed>0);const id=volumeChunkKey(point);assert.ok(!volumeNearbyChunks(position).includes(id));
 const seen=[],session=connectLocal({seed,raw:serializeVolumeMatch(m),onSnapshot:()=>{},onResult:()=>{},onVolumeChunk:p=>seen.push(p)});try{assert.ok(seen.some(p=>p.id===id&&p.edits.length>0));}finally{session.close();}
});
