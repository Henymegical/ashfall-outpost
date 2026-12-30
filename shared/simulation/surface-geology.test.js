import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surfaceOreMaterial,surfaceOreKey,surfaceOreName} from './surface-geology.js';
import {createOreCells} from './world.js';
test('surface weathered mineral strata are deterministic connected sub-veins among genuine regolith, with unchanged cell IDs',()=>{
 for(const mineral of ['hematite','cuprite','crystal'])for(let seed=0;seed<64;seed++){
  const field={x:42048,y:31968,w:128,h:128,mineral},cells=createOreCells(field),special=cells.filter(p=>surfaceOreMaterial(seed,field,p)===mineral);
  assert.ok(special.length>=4&&special.length<=8,JSON.stringify({seed,mineral,special}));
  const seen=new Set([special[0]]),queue=[special[0]];for(let i=0;i<queue.length;i++)for(const p of special)if(!seen.has(p)&&Math.abs(p.x-queue[i].x)+Math.abs(p.y-queue[i].y)===32){seen.add(p);queue.push(p);}
  assert.equal(seen.size,special.length);assert.equal(cells.length,16);
  assert.deepEqual(cells.map(p=>surfaceOreMaterial(seed,field,p)),cells.map(p=>surfaceOreMaterial(seed,field,p)));
 }
 assert.equal(surfaceOreKey({material:'unknown'}),'ore');assert.equal(surfaceOreName({material:'hematite'}),'Гематит');
});
import {createTerrain} from './terrain.js';
import {remoteChunkProps} from './remote-world.js';
import {propId} from './world.js';
import {unit,supply,tick} from './factory.js';
import {depositResource,freeCapacity,machineResources} from './inventory.js';
import {createMatch,addPlayer,applyCommand,stepMatch} from './match.js';
test('each distant geological family is an actual finite surface cell; ordinary legacy ore remains exactly regolith',()=>{
 const t=createTerrain(10000),seen=new Set();
 for(const kind of ['hematite','cuprite','crystal']){
  const field=t.remoteDeposits.find(d=>d.mineral===kind),cells=[];
  for(let y=Math.floor(field.y/1024);y<=Math.floor((field.y+field.h-1)/1024);y++)for(let x=Math.floor(field.x/1024);x<=Math.floor((field.x+field.w-1)/1024);x++)cells.push(...remoteChunkProps(t,x,y).filter(p=>p.kind==='deposit'&&p.x>=field.x&&p.x<field.x+field.w&&p.y>=field.y&&p.y<field.y+field.h));
  assert.equal(cells.length,16);assert.ok(cells.some(p=>p.material===kind));assert.ok(cells.some(p=>p.material==='ore'));assert.ok(cells.every(p=>p.reserve===48));
  for(const p of cells){assert.ok(!seen.has(propId(p)));seen.add(propId(p));}
 }
 assert.ok(createOreCells().every(p=>surfaceOreKey(p)==='ore'&&!p.material));
});
test('drill extracts the actual weathered mineral, routes it to a normal warehouse, and shares one bounded output buffer',()=>{
 const drill=unit('drill',0,0,0),belt=unit('belt',64,0,0),crate=unit('crate',96,0);
 const cell={x:32,y:32,w:32,h:32,kind:'deposit',material:'cuprite',reserve:3},units=[drill,belt,crate];
 supply(units,true);tick(units,4000,[cell]);assert.equal(cell.reserve,2);assert.equal(drill.ore,0);assert.equal(belt.cuprite,1);assert.equal(drill.process,'cuprite');
 tick(units,900,[cell]);assert.equal(crate.cuprite,1);assert.equal(crate.ore,0);
 const bag={cuprite:1};assert.equal(depositResource(drill,bag,'cuprite'),0);assert.ok(machineResources(drill).includes('cuprite'));
 drill.ore=7;drill.hematite=1;assert.equal(freeCapacity(drill,'cuprite'),0);
 tick([drill],12000,[cell]);assert.equal(cell.reserve,2);assert.equal(drill.cuprite,0);
});
test('authoritative targeted surface mining cannot select a different ore or bypass an occupied drill cell',()=>{
 const m=createMatch(0,10000),a=addPlayer(m,'a'),field=m.terrain.remoteDeposits.find(d=>d.mineral==='hematite');
 const candidates=remoteChunkProps(m.terrain,Math.floor(field.x/1024),Math.floor(field.y/1024)).filter(p=>p.kind==='deposit'&&p.material==='hematite'&&p.x>=field.x+32&&p.y>=field.y+32&&p.x<field.x+field.w&&p.y<field.y+field.h);
 const cell=candidates[0];assert.ok(cell);
 Object.assign(a,{x:cell.x+16,y:cell.y+16});stepMatch(m,50);const actual=m.oreCells.find(p=>propId(p)===propId(cell));assert.ok(actual);
 const ore=a.bag.ore;assert.equal(applyCommand(m,a,{type:'mine',targetId:propId(cell)}).error,null);for(let i=0;i<22;i++)stepMatch(m,50);
 applyCommand(m,a,{type:'mine-cancel'});assert.equal(a.bag.hematite,1);assert.equal(a.bag.ore,ore);assert.equal(actual.reserve,47);
 assert.equal(applyCommand(m,a,{type:'mine',targetId:'deposit:65000,65000'}).error,'no-resource');applyCommand(m,a,{type:'mine-stop'});
 Object.assign(a,{x:cell.x+70,y:cell.y+16});assert.equal(applyCommand(m,a,{type:'build',kind:'drill',x:cell.x-32,y:cell.y-32,dir:0,portLane:0}).error,null);
 Object.assign(a,{x:cell.x+36,y:cell.y+16});assert.equal(applyCommand(m,a,{type:'mine',targetId:propId(cell)}).error,'no-resource');
 applyCommand(m,a,{type:'mine-stop'});assert.equal(applyCommand(m,a,{type:'power-override',enabled:true}).error,null);
 for(let i=0;i<85;i++)stepMatch(m,50);
 const d=m.units.find(p=>p.kind==='drill'&&p.x===cell.x-32);assert.equal(d.hematite,1);assert.equal(d.ore,0);assert.equal(actual.reserve,46);
});
test('a mixed physical drill footprint prefers mineral in auto mode and selects only a real contact in explicit mode',async()=>{
 const {drillOre}=await import('./factory.js'),d=unit('drill',0,0),cells=[{x:32,y:32,w:32,h:32,kind:'deposit',material:'ore',reserve:48},{x:0,y:32,w:32,h:32,kind:'deposit',material:'hematite',reserve:48}];
 assert.equal(drillOre(d,cells),cells[1]);d.filter='ore';assert.equal(drillOre(d,cells),cells[0]);d.filter='cuprite';assert.equal(drillOre(d,cells),undefined);d.filter='auto';assert.equal(drillOre(d,cells),cells[1]);
 const {parseCommand}=await import('../protocol/index.js');assert.equal(parseCommand({type:'filter',id:1,unitId:'d',resource:'auto'}).resource,'auto');
 const m=createMatch(0,10000),player=addPlayer(m,'a');m.units.push(d);d.id='drill-min';m.unitsById.set(d.id,d);Object.assign(player,{x:65,y:30});d.elapsed=1234;
 assert.equal(applyCommand(m,player,{type:'filter',unitId:d.id,resource:'hematite'}).error,null);assert.equal(d.filter,'hematite');assert.equal(d.elapsed,0);
 assert.equal(applyCommand(m,player,{type:'filter',unitId:d.id,resource:'wire'}).error,'unavailable');
 const feeder=unit('feeder',64,0);feeder.id='feeder-min';m.units.push(feeder);m.unitsById.set(feeder.id,feeder);assert.equal(applyCommand(m,player,{type:'filter',unitId:feeder.id,resource:'auto'}).error,'unavailable');
});
