import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,serializePlanetVolume,planetSurfaceRadius,excavateVolume,sampleVolumeDensity,vnorm,vscale,vlength} from './planet-volume.js';
import {volumeSurfaceProps,invalidateVolumeSurfaceCache} from './volume-surface.js';
import {volumeUnitCenter} from './volume-grid.js';
import {createMatch,addPlayer} from './match.js';
import {reconcileVolumeSurface} from './volume-match.js';
const key=p=>p.kind+':'+p.x+','+p.y;
const ground=(w,radial)=>vscale(vnorm(radial),planetSurfaceRadius(w,radial));
test('overlapping spherical natural cell cache preserves order, objects, and mutable HP overrides exactly',()=>{
 const w=createPlanetVolume(7),centers=[[.25,.25,1],[.29,.21,1],[1,.99,.1],[.98,1,.1],[-1,.1,.1]].map(r=>ground(w,r));
 for(const c of centers){const props=volumeSurfaceProps(w,c,new Map(),680);const fresh=volumeSurfaceProps(createPlanetVolume(7),c,new Map(),680);assert.deepEqual(props,fresh);}
 const c=centers[0],props=volumeSurfaceProps(w,c,new Map(),680),p=props.find(p=>p.kind!=='deposit');assert.ok(p);
 const hp=new Map([[key(p),1]]);const changed=volumeSurfaceProps(w,c,hp,680);assert.equal(changed.find(q=>key(q)===key(p)).hp,1);assert.notEqual(changed.find(q=>key(q)===key(p)),p);assert.equal(props.find(q=>key(q)===key(p)).hp,p.hp);
 hp.set(key(p),0);assert.ok(!volumeSurfaceProps(w,c,hp,680).some(q=>key(q)===key(p)));assert.deepEqual(volumeSurfaceProps(w,c,hp,680),volumeSurfaceProps(createPlanetVolume(7),c,hp,680));
});
test('physical excavation invalidates just the cache entry density; warm and reloaded world agree',()=>{
 const w=createPlanetVolume(7),center=ground(w,[.25,.25,1]),before=volumeSurfaceProps(w,center,new Map(),550),target=before.find(p=>p.kind!=='deposit');assert.ok(target);const anchor=volumeUnitCenter(w,target),sample=vscale(vnorm(anchor),vlength(anchor)-16);assert.ok(sampleVolumeDensity(w,sample)>=0);
 const cut=excavateVolume(w,sample,26);assert.equal(cut.error,null);assert.ok(cut.dirty.length>0);assert.ok(sampleVolumeDensity(w,sample)<0);
 const warm=volumeSurfaceProps(w,center,new Map(),550),fresh=volumeSurfaceProps(createPlanetVolume(7,serializePlanetVolume(w)),center,new Map(),550);assert.deepEqual(warm,fresh);assert.ok(!warm.some(p=>key(p)===key(target)));
 // A new network epoch may restart per-chunk versions at zero. Explicitly
 // reset the runtime cache alongside the authoritative edit maps.
 w.edits.clear();w.revisions.clear();w.editChunks.clear();w.baseNodes.clear();w.chunks.clear();invalidateVolumeSurfaceCache(w);assert.deepEqual(volumeSurfaceProps(w,center,new Map(),550),before);
});

test('shallow ground change reconciles unsupported natural objects without crossing a streaming region',()=>{
 const m=createMatch(0,7,{volume:true});addPlayer(m,'p');const w=m.volumeWorld,entry=[...m.natureById].find(([,p])=>p.kind!=='deposit');assert.ok(entry);const [id,p]=entry,anchor=volumeUnitCenter(w,p),sample=vscale(vnorm(anchor),vlength(anchor)-16),signature=m.volumeRegionKey;
 const cut=excavateVolume(w,sample,26);assert.equal(cut.error,null);assert.ok(sampleVolumeDensity(w,sample)<0);for(const chunk of cut.dirty)m.volumeUpdates.add(chunk);m.volumeRevision++;m.volumeNatureDirty=true;reconcileVolumeSurface(m);assert.equal(m.volumeRegionKey,signature);assert.equal(m.volumeNatureDirty,false);assert.ok(!m.natureById.has(id));assert.ok(!m.props.includes(p));
});
