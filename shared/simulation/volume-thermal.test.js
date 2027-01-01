import test from 'node:test';import assert from 'node:assert/strict';
import {createPlanetVolume} from './planet-volume.js';
import {volumeFurnaceClearance,volumeFurnaceRate,volumeFurnaceTemperature,advanceVolumeThermal,restoreVolumeThermal} from './volume-thermal.js';
import {unit,tick} from './factory.js';
import {depositResource,withdrawResource} from './inventory.js';
import {canonicalVolumeCell,volumeGridNeighbor} from './volume-grid.js';
const U=(kind,x,y)=>({...unit(kind,x,y),volumeGrid:true,powered:true});
test('actual adjacent equipment reduces thermal rejection, sustained production slows then recovers when cleared',()=>{
 const world=createPlanetVolume(7),open=U('furnace',3136,3040),dense=U('furnace',3136,3040),blockers=[U('machine',3072,3040),U('machine',3200,3040),U('machine',3136,2976),U('machine',3136,3104)],free=[open],packed=[dense,...blockers],a={ore:200,metal:0},b={ore:200,metal:0};
 assert.equal(volumeFurnaceClearance(free,open).open,1);assert.equal(volumeFurnaceClearance(packed,dense).open,0);restoreVolumeThermal(world,open);restoreVolumeThermal(world,dense);
 for(let t=0;t<2200;t++){for(const [list,p,bag] of [[free,open,a],[packed,dense,b]]){depositResource(p,bag,'ore');withdrawResource(p,bag,'metal');advanceVolumeThermal(world,list,100);tick(list,100,[],{volumeWorld:world});}}
 assert.ok(volumeFurnaceTemperature(open)<50&&volumeFurnaceRate(open)===1);assert.ok(volumeFurnaceTemperature(dense)>55&&volumeFurnaceRate(dense)<.8);assert.ok(a.metal>b.metal+8,'real recipe throughput reduced');assert.equal(a.ore+open.ore+a.metal+open.metal,200);assert.equal(b.ore+dense.ore+b.metal+dense.metal,200);
 console.log('FURNACE_THERMAL_RESULT',JSON.stringify({open:{temperature:volumeFurnaceTemperature(open),rate:volumeFurnaceRate(open),product:a.metal},dense:{temperature:volumeFurnaceTemperature(dense),rate:volumeFurnaceRate(dense),product:b.metal}}));
 packed.splice(1);dense.powered=false;const hot=volumeFurnaceTemperature(dense);for(let t=0;t<1000;t++)advanceVolumeThermal(world,packed,100);assert.ok(volumeFurnaceTemperature(dense)<hot-30&&volumeFurnaceRate(dense)===1);assert.equal(volumeFurnaceClearance(packed,dense).open,1);
});
test('thermal obstruction follows actual spherical seam neighbour and does not treat belts as walls',()=>{
 const c=canonicalVolumeCell([1,0,1]),near=[0,1,2,3].map(d=>volumeGridNeighbor(c,d)).find(q=>q&&q.face!==c.face);assert.ok(near);const p={...U('furnace',c.x,c.y),w:32,h:32},belt={...U('belt',near.x,near.y),w:32,h:32},block={...U('machine',near.x,near.y),w:32,h:32};assert.equal(volumeFurnaceClearance([p,belt],p).open,1);assert.equal(volumeFurnaceClearance([p,block],p).open,.75);
});

test('cold old saves migrate to ambient, hot valid saves persist and wire values are quantized',async()=>{
 const {createMatch,addPlayer}=await import('./match.js');const {serializeVolumeMatch}=await import('./volume-match.js');const {projectMatch,projectedUnitValue}=await import('../protocol/match-state.js');const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'local'),f={...U('furnace',3136,3040),id:'qa-heat',thermalD:623.15,elapsed:1542.7};m.units.push(f);m.unitsById.set(f.id,f);const saved=serializeVolumeMatch(m),restored=createMatch(0,7,{volume:true,raw:JSON.parse(JSON.stringify(saved))});assert.equal(restored.units.find(p=>p.kind==='furnace').thermalD,623.15);assert.equal(projectedUnitValue(f,'thermalD'),623);assert.equal(projectMatch(m).units[f.id].elapsed,1542);delete saved.units.find(p=>p.kind==='furnace').thermalD;assert.ok(volumeFurnaceTemperature(createMatch(0,7,{volume:true,raw:saved}).units.find(p=>p.kind==='furnace'))<0);
});
