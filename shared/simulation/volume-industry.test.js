import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,sampleVolumeDensity,serializePlanetVolume,vlength,vsub} from './planet-volume.js';
import {createVolumePlayer} from './planet-volume-player.js';
import {unit,supply,tick} from './factory.js';
import {volumeDrillTarget} from './volume-industry.js';
import {VOLUME_GRID_SPAWN,volumeUnitCenter,physicalVolumeGridGround} from './volume-grid.js';
import {totalCargo} from './inventory.js';
test('an actual powered Exostratum drill removes world rock and emits only the physical finite reward',()=>{
 const world=createPlanetVolume(7),p=Object.assign(unit('drill',VOLUME_GRID_SPAWN.x+128,VOLUME_GRID_SPAWN.y+64),{volumeGrid:true}),units=[p],match={volumeWorld:world,volumeUpdates:new Set(),volumeRevision:0};
 supply(units,true);const target=volumeDrillTarget(world,p),before=sampleVolumeDensity(world,target.point);assert.ok(before>0);
 tick(units,3999,[],match);assert.equal(world.edits.size,0);tick(units,1,[],match);
 assert.ok(world.edits.size>0);assert.ok(sampleVolumeDensity(world,target.point)<0);assert.ok(totalCargo(p)>0&&totalCargo(p)<=8);
 const count=world.edits.size;tick(units,100000,[],match);assert.equal(world.edits.size,count,'full or nonempty output cannot destroy more material');
 const copy=createPlanetVolume(7,serializePlanetVolume(world));assert.equal(sampleVolumeDensity(copy,target.point),sampleVolumeDensity(world,target.point));
});
test('a stationary drill remains on its real outer support while its head cuts deeper, including reload',()=>{
 const world=createPlanetVolume(7),p=Object.assign(unit('drill',VOLUME_GRID_SPAWN.x+128,VOLUME_GRID_SPAWN.y+64),{volumeGrid:true}),units=[p],match={volumeWorld:world,volumeUpdates:new Set(),volumeRevision:0};
 const center=()=>volumeUnitCenter(world,p,{accurate:true}),head=()=>physicalVolumeGridGround(world,p.x+p.w/2,p.y+p.h/2,{accurate:true}),base=center(),before=vlength(head());supply(units,true);
 for(let i=0;i<4;i++){tick(units,4000,[],match);assert.ok(vlength(vsub(center(),base))<.05,'support does not follow shaft');for(const k of Object.keys(p))if(typeof p[k]==='number'&&['ore','stone','crystal','metal','resonite','cuprite','hematite','cassiterite','graphite','sulfur','fiber'].includes(k))p[k]=0;}
 assert.ok(world.edits.size>0);assert.ok(vlength(head())<before-8,'physical shaft actually deepens');
 const restored=createPlanetVolume(7,serializePlanetVolume(world));assert.ok(vlength(vsub(volumeUnitCenter(restored,p,{accurate:true}),base))<.05,'same foundation after save and reload');
});

test('normal local power drives real regolith to ceramic and sends basalt through reject chute without jamming',()=>{
 const world=createPlanetVolume(7),u=(k,x,y)=>({...unit(k,x,y,0),volumeGrid:true});
 const units=[u('relay',2880,3040),u('machine',3072,3008),u('drill',3200,3136),u('belt',3264,3136),u('furnace',3296,3136),u('belt',3360,3136),u('crate',3392,3136)],m={volumeWorld:world,volumeUpdates:new Set(),volumeRevision:0};
 assert.ok(supply(units));assert.ok(units.every(p=>p.powered));for(let i=0;i<100;i++)tick(units,50,[],m);
 const edits=world.edits.size;assert.ok(edits>0);units[1].enabled=false;supply(units);for(let i=0;i<400;i++)tick(units,50,[],m);assert.equal(world.edits.size,edits);
 units[1].enabled=true;supply(units);for(let i=0;i<1300;i++)tick(units,50,[],m);
 const store=units.at(-1);assert.equal(store.metal,2);assert.equal(store.stone,8);assert.equal(totalCargo(store),world.mined.size);assert.ok(units.slice(2,-1).every(p=>totalCargo(p)===0));assert.equal(volumeDrillTarget(world,units[2]),null);
});
test('a remote physical copper mine needs its own generator, smelts actual cuprite, and stops when the exact cut is empty',()=>{
 const world=createPlanetVolume(7),u=(k,x,y)=>({...unit(k,x,y,0),volumeGrid:true});
 const units=[u('relay',2880,3040),u('machine',2688,2496),u('drill',2720,2400),u('belt',2784,2400),u('furnace',2816,2400),u('belt',2880,2400),u('crate',2912,2400)],m={volumeWorld:world,volumeUpdates:new Set(),volumeRevision:0};
 units[2].filter='cuprite';units[4].resonite=8;assert.equal(volumeDrillTarget(world,units[2]).material,'cuprite');
 supply(units);for(let i=0;i<1800;i++)tick(units,50,[],m);
 assert.equal(units.at(-1).copper,1);assert.equal(units[4].resonite,7);assert.equal(world.mined.size,2);assert.equal(volumeDrillTarget(world,units[2]),null);assert.equal(units[2].process,'');
 const edits=world.edits.size;for(let i=0;i<500;i++)tick(units,50,[],m);assert.equal(world.edits.size,edits);
});

test('starter can legally build a complete powered line on existing real ground with ordinary inventory',async()=>{
 const {createMatch,addPlayer,applyCommand}=await import('./match.js');
 const {physicalVolumeGridGround}=await import('./volume-grid.js');
 const {vadd,vscale,vnorm}=await import('./planet-volume.js');
 const {reconcileVolumeSurface}=await import('./volume-match.js');
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'p'),w=m.volumeWorld,p=physicalVolumeGridGround(w,3152,3104,{accurate:true});
 a.volumeActor=createVolumePlayer(w,{position:vadd(p,vscale(vnorm(p),3))});a.zone='surface';reconcileVolumeSurface(m,true);
 for(const [kind,x,y] of [['drill',3008,2976],['belt',3072,2976],['furnace',3104,2976],['belt',3168,2976],['crate',3200,2976],['machine',3072,3040]]){
  assert.equal(applyCommand(m,a,{type:'build',kind,x,y,dir:0,portLane:0}).error,null,kind);
 }
 assert.equal(m.powerOverride,false);assert.ok(m.online);assert.ok(m.units.every(p=>p.powered));
 for(let i=0;i<1300;i++)tick(m.units,50,[],m);
 assert.equal(m.units.find(p=>p.kind==='crate'&&p.x===3200).metal,2);assert.equal(a.stock.drill,4);assert.equal(a.stock.belt,3);
 assert.equal(m.research.volume.drilled,Math.min(16,w.mined.size));assert.equal(m.research.volume.smelted,2);assert.equal(m.research.volume.factoryExported,2);assert.equal(m.research.volume.storedByBelt,Math.min(8,totalCargo(m.units.find(p=>p.kind==='crate'&&p.x===3200))));
});

test('actual storage transfer across a spherical chart seam does not measure atlas padding',async()=>{
 const {createMatch,addPlayer,transferCargo}=await import('./match.js');
 const {physicalVolumeGridGround,canonicalVolumeCell,volumeGridNeighbor,volumeDistanceToFootprint}=await import('./volume-grid.js');
 const {vadd,vnorm,vscale}=await import('./planet-volume.js');
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'p'),w=m.volumeWorld,c=canonicalVolumeCell([1,0,1]),other=[0,1,2,3].map(d=>volumeGridNeighbor(c,d)).find(q=>q.face!==c.face);
 assert.ok(other);const p=physicalVolumeGridGround(w,other.x+16,other.y+16,{accurate:true}),belt={...unit('belt',c.x,c.y),volumeGrid:true,ore:1};
 a.volumeActor=createVolumePlayer(w,{position:vadd(p,vscale(vnorm(p),3))});a.zone='surface';m.unitsById.set('seam-belt',belt);
 assert.ok(volumeDistanceToFootprint(a.volumeActor.position,belt,w.radius)<50);
 assert.ok(Math.hypot(c.x-other.x,c.y-other.y)>1000);
 assert.equal(transferCargo(m,a,{unitId:'seam-belt',direction:'withdraw',resource:'ore',quantity:1}).moved,1);
 assert.equal(belt.ore,0);
});

test('workshop unlock expands a real drill only within its foundation, stays finite and caches idle geological searches',async()=>{
 const {advanceVolumeDrill}=await import('./volume-industry.js');
 const world=createPlanetVolume(7),p={...unit('drill',4000,3552),volumeGrid:true,powered:true,filter:'resonite'},base=volumeUnitCenter(world,p,{accurate:true});
 const m={volumeWorld:world,volumeUpdates:new Set(),volumeRevision:0,research:{volume:{ironDelivered:0,copperDelivered:0}}};
 let drained=0;const clear=()=>{drained+=totalCargo(p);for(const k of ['ore','stone','crystal','hematite','cuprite','resonite','cassiterite','sulfur','ice'])p[k]=0;};
 const cut=()=>{const before=world.edits.size;const ok=advanceVolumeDrill(p,4000,m);if(ok){assert.ok(world.edits.size>=before);assert.ok(totalCargo(p)<=8);assert.ok(vlength(vsub(volumeUnitCenter(world,p,{accurate:true}),base))<.05);clear();}return ok;};
 for(let i=0;i<30&&volumeDrillTarget(world,p);i++)cut();
 assert.equal(volumeDrillTarget(world,p),null);const central=drained;
 assert.ok(!advanceVolumeDrill(p,4000,m));m.research.volume.ironDelivered=1;m.research.volume.copperDelivered=4;
 const next=volumeDrillTarget(world,p,{expanded:true});assert.ok(next);assert.equal(volumeDrillTarget(world,p,{expanded:true}),next,'unchanged idle search is cached');
 for(let i=0;i<150&&volumeDrillTarget(world,p,{expanded:true});i++)cut();
 assert.ok(drained>central,'real side cuts supply additional finite material');assert.equal(world.mined.size,drained);
 assert.equal(volumeDrillTarget(world,p,{expanded:true}),null);const edits=world.edits.size;assert.ok(!advanceVolumeDrill(p,4000,m));assert.equal(world.edits.size,edits);
 const restored=createPlanetVolume(7,serializePlanetVolume(world));assert.equal(volumeDrillTarget(restored,p,{expanded:true}),null);assert.ok(vlength(vsub(volumeUnitCenter(restored,p,{accurate:true}),base))<.05);
});

test('expanded drill foundations stay stationary on legal terrain across varied planet seeds',async()=>{
 const {volumePlacementLevel}=await import('./volume-grid.js'),{advanceVolumeDrill}=await import('./volume-industry.js'),{MATERIALS}=await import('./materials.js');
 let count=0,cuts=0;
 for(const seed of [0,1,7,17,42,151,1000,1234567]){
  const world=createPlanetVolume(seed);
  for(const dx of [-128,-64,64,128])for(const dy of [-128,64,128]){
   const p={...unit('drill',3072+dx,3072+dy),volumeGrid:true,powered:true,filter:'auto'};
   if(!volumePlacementLevel(world,p))continue;
   const base=volumeUnitCenter(world,p,{accurate:true}),m={volumeWorld:world,volumeUpdates:new Set(),volumeRevision:0,research:{volume:{ironDelivered:1,copperDelivered:4}}};
   for(let i=0;i<150&&volumeDrillTarget(world,p,{expanded:true});i++){
    if(!advanceVolumeDrill(p,4000,m))break;
    assert.ok(vlength(vsub(volumeUnitCenter(world,p,{accurate:true}),base))<.25,'support remains visually fixed through real excavation');
    for(const k of Object.keys(MATERIALS))p[k]=0;cuts++;
   }
   count++;
  }
 }
 assert.ok(count>=20&&cuts>=500);
});
