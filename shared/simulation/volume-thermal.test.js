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

test('closed-loop radiator reduces actual hot furnace temperature without consuming coolant or creating materials',async()=>{
 const {volumeCoolerStatus,volumeFurnaceCooling}=await import('./volume-thermal.js');const {createVolumeProgramme}=await import('./volume-programme.js');const {volumePowerDemand}=await import('./volume-power.js');
 const world=createPlanetVolume(7),factory=()=>{const f=U('furnace',3136,3040),c=U('cooler',3072,3040),units=[f,c,U('machine',3200,3040),U('machine',3136,2976),U('machine',3136,3104)],bag={ore:200,metal:0,water:6};restoreVolumeThermal(world,f);return {f,c,units,bag,programme:createVolumeProgramme()};};
 const wet=factory(),dry=factory();assert.equal(volumePowerDemand(wet.c),8);assert.equal(depositResource(wet.c,wet.bag,'water',6),4);assert.equal(depositResource(wet.c,wet.bag,'ice'),0);assert.equal(wet.bag.water,2);
 for(let t=0;t<2200;t++)for(const a of [wet,dry]){depositResource(a.f,a.bag,'ore');withdrawResource(a.f,a.bag,'metal');advanceVolumeThermal(world,a.units,100,{programme:a.programme});tick(a.units,100,[],{volumeWorld:world});}
 assert.equal(wet.c.water,4);assert.equal(wet.programme.coolingVerified,1);assert.equal(dry.programme.coolingVerified,0);assert.equal(volumeCoolerStatus(wet.units,wet.c).mode,'cooling');assert.equal(volumeCoolerStatus(dry.units,dry.c).mode,'dry');assert.ok(volumeFurnaceTemperature(wet.f)<volumeFurnaceTemperature(dry.f)-20);assert.ok(wet.bag.metal>dry.bag.metal+5);assert.ok(volumeFurnaceCooling(wet.units,wet.f).combined>volumeFurnaceCooling(dry.units,dry.f).combined);
 for(const a of [wet,dry])assert.equal(a.bag.ore+a.f.ore+a.bag.metal+a.f.metal,200);
 console.log('CLOSED_LOOP_RESULT',JSON.stringify({wet:{t:volumeFurnaceTemperature(wet.f),rate:volumeFurnaceRate(wet.f),produced:wet.bag.metal},dry:{t:volumeFurnaceTemperature(dry.f),rate:volumeFurnaceRate(dry.f),produced:dry.bag.metal}}));
 wet.c.enabled=false;advanceVolumeThermal(world,wet.units,100);assert.equal(wet.c.process,'off');assert.equal(volumeFurnaceCooling(wet.units,wet.f).combined,volumeFurnaceClearance(wet.units,wet.f).coefficient);wet.c.enabled=true;wet.c.powered=false;advanceVolumeThermal(world,wet.units,100);assert.equal(wet.c.process,'no-power');assert.equal(withdrawResource(wet.c,wet.bag,'water'),4);assert.equal(wet.bag.water,6);
});
test('radiator pairs on spherical edges, does not stack or cool through blocked ventilation, and test override never claims science',async()=>{
 const {volumeCoolerStatus,volumeFurnaceCooling}=await import('./volume-thermal.js');const {createVolumeProgramme}=await import('./volume-programme.js');const world=createPlanetVolume(7),f=U('furnace',3136,3040),c=U('cooler',3072,3040),c2=U('cooler',3200,3040),f2=U('furnace',3008,3040);c.water=c2.water=4;const list=[f,c,c2,f2];f.thermalD=f2.thermalD=650;f.ore=f2.ore=8;const programme=createVolumeProgramme();advanceVolumeThermal(world,list,100,{programme,powerOverride:true});
 const a=volumeCoolerStatus(list,c),b=volumeCoolerStatus(list,c2);assert.notEqual(a.target,b.target);assert.ok(a.target&&b.target);assert.equal(volumeFurnaceCooling(list,f).cooler,c2);assert.equal(volumeFurnaceCooling(list,f2).cooler,c);assert.equal(programme.coolingVerified,0);
 const single=[f,c,c2];assert.ok([volumeCoolerStatus(single,c),volumeCoolerStatus(single,c2)].filter(x=>x.target===f).length===1);assert.ok([volumeCoolerStatus(single,c),volumeCoolerStatus(single,c2)].some(x=>x.mode==='paired'));
 const blocked=[c,f,U('machine',3008,3040),U('machine',3072,2976),U('machine',3072,3104)];advanceVolumeThermal(world,blocked,100);assert.equal(c.process,'blocked');assert.equal(volumeFurnaceCooling(blocked,f).combined,volumeFurnaceClearance(blocked,f).coefficient);
 const cell=canonicalVolumeCell([1,0,1]),near=[0,1,2,3].map(d=>volumeGridNeighbor(cell,d)).find(q=>q&&q.face!==cell.face),sf={...U('furnace',cell.x,cell.y),w:32,h:32,thermalD:650},sc={...U('cooler',near.x,near.y),w:32,h:32,water:4};assert.equal(volumeCoolerStatus([sf,sc],sc).target,sf);
});

test('cooler unlock, stock, inventory, and saved thermal work are authoritative',async()=>{
 const {createMatch,addPlayer}=await import('./match.js');const {serializeVolumeMatch}=await import('./volume-match.js');const {volumeBuildAvailable}=await import('./factory.js');const {recipeFor,recoverCargoForDismantle}=await import('./inventory.js');
 assert.equal(volumeBuildAvailable('cooler',{waterDelivered:3}),false);assert.equal(volumeBuildAvailable('cooler',{waterDelivered:4}),true);assert.ok(recipeFor('cooler'));assert.deepEqual(recipeFor('cooler',true).ingredients,{iron:3,copper:3,metal:2});
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'local');assert.equal(a.stock.cooler,5);const c={...U('cooler',3136,3040),id:'qa-cooler',water:4,coolingWorkMs:6500,coolantE:6,thermalD:120,process:'cooling'};m.units.push(c);m.unitsById.set(c.id,c);const raw=serializeVolumeMatch(m),restored=createMatch(0,7,{volume:true,raw:JSON.parse(JSON.stringify(raw))}),r=restored.units.find(p=>p.kind==='cooler');assert.equal(r.water,4);assert.equal(r.coolingWorkMs,6500);assert.equal(r.process,'');assert.equal(r.coolantE,6);assert.equal(r.thermalD,120);const bag={water:0};assert.ok(recoverCargoForDismantle(r,bag));assert.equal(bag.water,4);assert.equal(r.water,0);
});

test('cold water circuit must melt and warm before transfer; thermostat prevents freezing and protection limits hot water',async()=>{
 const {volumeCoolantTemperature,volumeCoolerStatus}=await import('./volume-thermal.js');const world=createPlanetVolume(7),f=U('furnace',3136,3040),c=U('cooler',3072,3040),units=[f,c];f.thermalD=620;c.water=4;f.ore=8;restoreVolumeThermal(world,c);assert.ok(volumeCoolantTemperature(c)<0);let plateau=0,steps=0;while(c.process!=='cooling'&&steps++<300){advanceVolumeThermal(world,units,100);if(volumeCoolantTemperature(c)===0)plateau++;if(c.process==='warming')assert.equal(c.elapsed,0);}
 assert.ok(plateau>=30,'latent fusion must take time');assert.ok(steps>=70&&steps<200);assert.equal(c.process,'cooling');assert.ok(volumeCoolantTemperature(c)>=5);assert.ok(volumeCoolerStatus(units,c).transfer>0);const initial=c.coolantE;for(let i=0;i<200;i++){advanceVolumeThermal(world,units,100);assert.ok(volumeCoolantTemperature(c)>=4.99);assert.equal(c.water,4);}c.enabled=false;for(let i=0;i<50;i++)advanceVolumeThermal(world,units,100);assert.equal(c.process,'off');assert.equal(c.elapsed,0);assert.ok(c.coolantE<initial+20);c.enabled=true;c.coolantE=39;c.thermalD=780;f.thermalD=1500;advanceVolumeThermal(world,units,100);assert.equal(c.process,'overheat');assert.equal(c.elapsed,0);assert.ok(c.thermalD<780);
});
test('network programme projection reports surviving cooler work without storing or granting qualification',async()=>{
 const {projectedResearch}=await import('../protocol/match-state.js');
 const m={research:{volume:{coolingVerified:0}},units:[{kind:'cooler',hp:100,coolingWorkMs:9650},{kind:'cooler',hp:0,coolingWorkMs:9999}]};
 assert.equal(projectedResearch(m).volume.coolingDisplayMs,9600);assert.equal(m.research.volume.coolingVerified,0);assert.equal(m.research.volume.coolingDisplayMs,undefined);
 m.units[0].hp=0;assert.equal(projectedResearch(m).volume.coolingDisplayMs,0);
 m.research.volume.coolingVerified=1;assert.equal(projectedResearch(m).volume.coolingDisplayMs,10000);
});
