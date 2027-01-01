import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,addPlayer,applyCommand} from './match.js';
import {parseCommand} from '../protocol/index.js';
import {createVolumePlayer} from './planet-volume-player.js';
import {vadd,vnorm,vscale} from './planet-volume.js';
import {canonicalVolumeCell,volumePlacementLevel,physicalVolumeGridGround,validVolumeFootprint} from './volume-grid.js';
import {reconcileVolumeSurface,serializeVolumeMatch} from './volume-match.js';
import {unit,supply,tick,volumeBuildAvailable} from './factory.js';
import {createVolumeProgramme,volumeFeederUnlocked} from './volume-programme.js';

test('sphere unlocks the one-cell filtered doser only after certified underground delivery',()=>{
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'a'),w=m.volumeWorld,c=canonicalVolumeCell(vnorm([.5,.4,1]));
 let id=0;const cmd=(type,fields)=>applyCommand(m,a,parseCommand({type,id:++id,...fields}));
 Object.assign(a.bag,{metal:10,stone:10,crystal:10});const old={...a.bag},oldStock=a.stock.feeder??0;
 assert.equal(volumeFeederUnlocked(m.research.volume),false);assert.equal(volumeBuildAvailable('feeder',m.research.volume),false);
 assert.equal(cmd('craft',{kind:'feeder',quantity:1}).error,'unavailable');assert.deepEqual(a.bag,old);
 assert.equal(cmd('build',{kind:'feeder',x:c.x,y:c.y,dir:0,portLane:0}).error,'unavailable');
 m.research.volume.autoHauled=8;m.research.volume.autoHematiteDelivered=1;
 assert.equal(cmd('craft',{kind:'feeder',quantity:1}).error,'unavailable');
 m.research.volume.autoHematiteDelivered=2;assert.equal(volumeFeederUnlocked(m.research.volume),true);
 assert.equal(cmd('craft',{kind:'feeder',quantity:1}).error,null);assert.equal(a.stock.feeder,oldStock+1);
 let placed=null;
 for(let r=1;r<=8&&!placed;r++)for(let y=-r;y<=r&&!placed;y++)for(let x=-r;x<=r&&!placed;x++){
  const p={...unit('feeder',c.x+x*32,c.y+y*32,0),volumeGrid:true};if(!validVolumeFootprint(p)||!volumePlacementLevel(w,p))continue;
  const point=physicalVolumeGridGround(w,p.x+16,p.y+16,{accurate:true});if(!point)continue;
  const playerPoint=physicalVolumeGridGround(w,p.x-48,p.y+16,{accurate:true});if(!playerPoint)continue;
  a.volumeActor=createVolumePlayer(w,{position:vadd(playerPoint,vscale(vnorm(playerPoint),4))});a.zone='surface';reconcileVolumeSurface(m,true);
  if(m.volumeFootprintIndex.some(p,q=>q.kind!=='deposit'&&q.hp!==0))continue;
  const result=cmd('build',{kind:'feeder',x:p.x,y:p.y,dir:0,portLane:0});if(result.error)continue;placed=m.units.find(q=>q.kind==='feeder'&&q.x===p.x&&q.y===p.y);
 }
 assert.ok(placed,'actual terrain-legal placement');assert.equal(a.stock.feeder,oldStock);assert.equal(placed.filter,'hematite');
 const unitId=[...m.unitsById].find(([,p])=>p===placed)[0];assert.equal(cmd('filter',{unitId,resource:'resonite'}).error,null);assert.equal(placed.filter,'resonite');
 assert.equal(cmd('rotate',{unitId,body:true}).error,null);assert.equal(placed.dir,1);
 const saved=serializeVolumeMatch(m),restored=createMatch(0,7,{volume:true,raw:JSON.parse(JSON.stringify(saved))});
 assert.equal(restored.units.find(p=>p.kind==='feeder').filter,'resonite');assert.equal(volumeFeederUnlocked(restored.research.volume),true);
 assert.equal(volumeBuildAvailable('assembler',restored.research.volume),false);
});

test('two filtered sphere feeders preserve true cargo provenance through the iron furnace and warehouse',()=>{
 const defs=[['crate',3040,3008,0],['feeder',3104,3008,0],['belt',3136,3008,0],['feeder',3072,2976,3],['belt',3072,2944,0],['belt',3104,2944,0],['belt',3136,2944,0],['belt',3168,2944,1],['belt',3168,2976,1],['furnace',3168,3008,0],['belt',3232,3008,0],['crate',3264,3008,0],['machine',3040,3104,0],['relay',2880,3040,0]];
 const units=defs.map(a=>({...unit(...a),volumeGrid:true})),raw=units[0],out=units[11];units[1].filter='hematite';units[3].filter='resonite';
 raw.hematite=60;raw.resonite=30;raw.stone=20;raw.volumeAutoWitness={hematite:60,resonite:30,stone:20};
 const state={research:{volume:createVolumeProgramme()},powerOverride:false};assert.ok(units.every(validVolumeFootprint));supply(units);assert.ok(units.every(p=>p.powered));
 // This is a known tagged inventory fixture, not evidence that the head mined 90 actual units.
 for(let i=0;i<10000&&out.iron<30;i++)tick(units,50,[],state,[],state.research);
 assert.equal(out.iron,30);assert.equal(state.research.volume.autoIronDelivered,30);assert.equal(raw.stone,20);assert.equal(raw.hematite,0);assert.equal(raw.resonite,0);
});

test('local demand dispenser feeds full batches to the directly adjacent furnace, preserves provenance, returns blocked old filter cargo',async()=>{
 const {feederRequest}=await import('./factory.js');const U=(...args)=>({...unit(...args),volumeGrid:true}),raw=U('crate',3200,2976,0),feeder=U('feeder',3168,2976,2),furnace=U('furnace',3104,2976,3),belt=U('belt',3104,2944,2),out=U('crate',3040,2944,0),units=[U('relay',2880,3040),U('machine',3072,3040),raw,feeder,furnace,belt,out],state={research:{volume:createVolumeProgramme()},powerOverride:false};supply(units);assert.ok(units.every(p=>p.powered));
 raw.hematite=51;raw.resonite=30;raw.stone=20;raw.volumeAutoWitness={hematite:51,resonite:30,stone:20};furnace.hematite=8;furnace.volumeAutoWitness={hematite:8};feeder.hematite=1;feeder.volumeAutoWitness={hematite:1};feeder.filter='auto';feeder.elapsed=900;
 tick(units,50,[],state);assert.equal(feeder.hematite,0);assert.equal(raw.hematite,52);assert.equal(raw.volumeAutoWitness.hematite,52);assert.equal(feederRequest(feeder,raw,furnace),'resonite');assert.equal(feederRequest(feeder,raw,belt),null);
 for(let i=0;i<10000&&out.iron<30;i++)tick(units,50,[],state);assert.equal(out.iron,30);assert.equal(state.research.volume.autoIronDelivered,30);assert.equal(raw.stone,20);assert.equal(raw.hematite,0);assert.equal(raw.resonite,0);
 const empty=U('furnace',3104,2976,3);empty.powered=true;raw.hematite=2;assert.equal(feederRequest(feeder,raw,empty),null);raw.resonite=1;assert.equal(feederRequest(feeder,raw,empty),'hematite');
});
test('local demand mode accepts only missing batches of the selected workshop or expedition stage, not future stages or unrelated cargo',async()=>{
 const {feederRequest}=await import('./factory.js');const U=(...args)=>({...unit(...args),volumeGrid:true,powered:true}),raw=U('crate',3200,2976),feeder=U('feeder',3168,2976,2),assembler=U('assembler',3104,2976),yard=U('missionyard',3040,2976);feeder.filter='auto';raw.copper=3;raw.steel=4;raw.structuralFrame=4;raw.scienceKit=1;raw.mechanism=2;assembler.process='wire';assert.equal(feederRequest(feeder,raw,assembler),'copper');assembler.copper=1;assert.equal(feederRequest(feeder,raw,assembler),null);yard.missionStage=0;assert.equal(feederRequest(feeder,raw,yard),'structuralFrame');yard.structuralFrame=4;assert.equal(feederRequest(feeder,raw,yard),'steel');yard.steel=4;assert.equal(feederRequest(feeder,raw,yard),'mechanism');yard.mechanism=2;assert.equal(feederRequest(feeder,raw,yard),null);yard.missionStage=4;assert.equal(feederRequest(feeder,raw,yard),null);
});
