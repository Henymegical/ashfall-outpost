import test from 'node:test';import assert from 'node:assert/strict';
import {createPlanetVolume,serializePlanetVolume,volumeIceDistrict,volumeGeology,planetSurfaceRadius,vnorm,vscale,vsub,vlength,vdot,excavateVolume,manualVolumeDigPlan,VOLUME_VOXEL,volumeDepth} from './planet-volume.js';
import {raycastVolume,meshVolumeChunk} from './planet-volume-mesh.js';
import {createMatch,addPlayer,applyCommand,stepMatch} from './match.js';
import {createVolumeProgramme,volumeProgrammeStages} from './volume-programme.js';
import {recordVolumeCatalogue} from './volume-catalogue.js';
import {serializeVolumeMatch} from './volume-match.js';
import {unit,supply,tick} from './factory.js';
import {VOLUME_HAUL_RAW} from './volume-haul-line.js';
import {depositResource,withdrawResource,machineResources,capacity} from './inventory.js';
import {smeltingJob,MATERIALS,VOLUME_DRILL_MATERIALS} from './materials.js';
import {volumeDrillTarget,advanceVolumeDrill} from './volume-industry.js';
import {canonicalVolumeCell} from './volume-grid.js';
import {volumePowerInRange} from './volume-power.js';

test('cold water district is seed stable, distant, avoids protected mouths and only real finite cells yield ice',()=>{
 for(const seed of [...Array.from({length:64},(_,i)=>i),10000,91422]){const w=createPlanetVolume(seed),a=volumeIceDistrict(w),b=volumeIceDistrict(createPlanetVolume(seed));assert.deepEqual(a,b);assert.ok(a.distance>=900&&a.distance<=1320);assert.ok(w.entrances.every(m=>vlength(vsub(m.surface,a.center))>=280));assert.equal(volumeGeology(w,vscale(a.radial,planetSurfaceRadius(w,a.radial)-16)),'ice');assert.notEqual(volumeGeology(w,[0,0,w.radius-16]),'ice');}
 const w=createPlanetVolume(7),site=volumeIceDistrict(w),hit=raycastVolume(w,vscale(site.radial,vlength(site.center)+40),vscale(site.radial,-1),100);assert.ok(hit&&hit.material==='ice');const plan=manualVolumeDigPlan(w,hit),first=excavateVolume(w,plan.center,plan.radius);assert.ok(first.reward.ice>=4);assert.ok(first.samples.every(s=>volumeGeology(w,s.point)===s.material));const saved=serializePlanetVolume(w),loaded=createPlanetVolume(7,saved),second=excavateVolume(loaded,plan.center,plan.radius);assert.equal(second.reward.ice??0,0);assert.ok(first.samples.every(s=>loaded.mined.has(s.point.map(v=>Math.floor(v/VOLUME_VOXEL)).join(':'))));
 const mesh=meshVolumeChunk(createPlanetVolume(7),site.center.map(v=>Math.floor(v/256)).join(':'));assert.ok(mesh.materials.includes('ice'));
});
test('actual cut ice melts mass-conservingly and fresh water reaches a real conveyor warehouse; no manual replay can count it twice',()=>{
 const world=createPlanetVolume(7),site=volumeIceDistrict(world),hit=raycastVolume(world,vscale(site.radial,vlength(site.center)+40),vscale(site.radial,-1),100),plan=manualVolumeDigPlan(world,hit),r=excavateVolume(world,plan.center,plan.radius),bag={ice:r.reward.ice,water:0};assert.ok(bag.ice>=4);const programme=createVolumeProgramme();recordVolumeCatalogue(programme,world,r.samples,'manual');
 const U=(k,x,y,d=0)=>({...unit(k,x,y,d),volumeGrid:true}),core=U('relay',2880,3040),f=U('furnace',3456,2112),belt=U('belt',3520,2112),crate=U('crate',3552,2112),gen=U('machine',3456,2048),baseGen=U('machine',3072,3040),units=[core,baseGen,f,belt,crate];assert.equal(volumePowerInRange(baseGen,f),false);supply(units);assert.equal(f.powered,false);units.push(gen);supply(units);assert.ok(f.powered);const initial=bag.ice;assert.equal(depositResource(f,bag,'ice',4),4);assert.equal(smeltingJob(f).id,'melt-water');const legacy=unit('furnace',0,0);assert.equal(depositResource(legacy,{ice:4},'ice',4),0);
 const state={volumeWorld:world,research:{volume:programme},powerOverride:false};for(let i=0;i<500&&crate.water<4;i++)tick(units,100,[],state);assert.equal(crate.water,4);assert.equal(programme.waterProduced,4);assert.equal(programme.waterDelivered,4);assert.equal(bag.ice+crate.water+f.ice,initial);assert.ok(volumeProgrammeStages(programme,units).find(s=>s.name==='Водяной резерв').done);withdrawResource(crate,bag,'water',4);assert.equal(depositResource(crate,bag,'water',4),4);for(let i=0;i<20;i++)tick(units,100,[],state);assert.equal(programme.waterDelivered,4);assert.equal(capacity(f,'water'),8);assert.ok(machineResources(f).includes('ice')&&VOLUME_HAUL_RAW.includes('ice')&&VOLUME_DRILL_MATERIALS.includes('ice'));
});
test('stationary mining filter uses ice in the real shallow district and keeps its normal anchored base',()=>{
 const w=createPlanetVolume(7),site=volumeIceDistrict(w),c=canonicalVolumeCell(site.radial),d={...unit('drill',c.x,c.y),volumeGrid:true,filter:'ice',powered:true};assert.equal(volumeDrillTarget(w,d)?.material,'ice');const m={volumeWorld:w,research:{volume:createVolumeProgramme()},volumeUpdates:new Set(),volumeRevision:0,powerOverride:false};assert.ok(advanceVolumeDrill(d,4000,m));assert.ok(d.ice>0);assert.ok(m.research.volume.catalogue.ice.drilled>0);
});

test('visible frozen slabs are real exposed ice, not independent loot or a stale marker after excavation',async()=>{
 const {volumeSurfaceProps}=await import('./volume-surface.js'),{physicalVolumeGridGround}=await import('./volume-grid.js');const w=createPlanetVolume(7),site=volumeIceDistrict(w),props=volumeSurfaceProps(w,site.center,new Map(),350),ice=props.filter(p=>p.kind==='deposit'&&p.material==='ice');assert.ok(ice.length>0);const first=ice[0],g=physicalVolumeGridGround(w,first.x+16,first.y+16,{accurate:true}),n=vnorm(g);assert.equal(volumeGeology(w,vscale(n,vlength(g)-3)),'ice');for(let depth=8;depth<75;depth+=12)excavateVolume(w,vscale(n,vlength(g)-depth),26);const after=volumeSurfaceProps(w,site.center,new Map(),350).filter(p=>p.kind==='deposit'&&p.material==='ice');assert.ok(!after.some(p=>p.x===first.x&&p.y===first.y),'depleted slab no longer drawn');
});
