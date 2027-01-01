import test from 'node:test';
import assert from 'node:assert/strict';
import {buildingMeshEligible,buildingMeshModel,meshFootprintEligible} from './building-mesh-models.js';
import {footprints} from '../shared/simulation/factory.js';
import {CELL} from '../shared/simulation/world.js';
test('only modeled rigid structures strictly larger than four grid cells use 3D',()=>{
 const active=Object.entries(footprints).filter(([kind,[w,h]])=>buildingMeshEligible(kind,w*CELL,h*CELL,CELL)).map(([kind])=>kind);
 assert.deepEqual(active,['relay','dock','missionyard']);
 assert.equal(meshFootprintEligible(4*CELL,CELL,CELL),false);
 assert.equal(meshFootprintEligible(5*CELL,CELL,CELL),true);
 assert.equal(buildingMeshEligible('tree',128,128,CELL),false);
});
test('relay mesh contains finite geometry, depth-tested ink and shadow data',()=>{
 const m=buildingMeshModel('relay',128,128);
 assert.equal(m.vertices.length%21,0);assert.equal(m.lines.length%14,0);assert.equal(m.shadow.length%21,0);
 assert.ok(m.lines.length>0&&m.shadow.length>0&&m.vertices.length>0);
 for(const data of Object.values(m))assert.ok(data.every(Number.isFinite));
});
test('large freight dock has bounded solid cradle, guidance posts, true depth and stable shadow mesh',()=>{
 const m=buildingMeshModel('dock',96,64);assert.ok(m.vertices.length>0&&m.shadow.length>0&&m.lines.length>0);
 assert.equal(m.vertices.length%21,0);assert.equal(m.lines.length%14,0);assert.ok(Object.values(m).every(data=>data.every(Number.isFinite)));
 const heights=m.vertices.filter((_,i)=>i%7===2);assert.ok(Math.max(...heights)>=45&&Math.max(...heights)<60);
 assert.equal(buildingMeshEligible('dock',96,64,CELL),true);
});
test('conveyor is a true depth-tested model with straight and elbow paths, while production eligibility stays unchanged',()=>{
 const straight=buildingMeshModel('belt',32,32,{dir:0,inDir:0}),elbow=buildingMeshModel('belt',32,32,{dir:1,inDir:0});
 assert.ok(straight.vertices.length>0&&straight.lines.length>0);
 assert.ok(elbow.vertices.length>straight.vertices.length);
 for(const m of [straight,elbow]){const z=m.vertices.filter((_,i)=>i%7===2);assert.ok(Math.min(...z)===0&&Math.max(...z)>=6);assert.ok(z.every(Number.isFinite));}
 assert.equal(buildingMeshEligible('belt',CELL,CELL,CELL),false);
});

test('planetary basic buildings have distinct reusable geometry and no natural meshes',async()=>{
 const {volumeBuildingMeshEligible}=await import('./building-mesh-models.js');
 const {VOLUME_BASIC_BUILDINGS}=await import('../shared/simulation/factory.js');
 const active=Object.entries(footprints).filter(([kind,[w,h]])=>volumeBuildingMeshEligible(kind,w*CELL,h*CELL)).map(([kind])=>kind);
 assert.deepEqual([...active].sort(),[...VOLUME_BASIC_BUILDINGS,'freight','feeder','battery','cooler','assembler','medbay','repairbay','missionyard'].sort());
 for(const kind of active){const [w,h]=footprints[kind],mesh=buildingMeshModel(kind,w*CELL,h*CELL);assert.ok(mesh.vertices.length>0&&mesh.lines.length>0);assert.ok(Object.values(mesh).every(v=>v.every(Number.isFinite)));}
 assert.equal(volumeBuildingMeshEligible('tree',128,128),false);assert.equal(volumeBuildingMeshEligible('crystal',128,128),false);
});
test('body quarter-turn rotates the actual mesh without changing physical base dimensions',()=>{
 const a=buildingMeshModel('crate',64,32,{bodyDir:2}),b=buildingMeshModel('crate',32,64,{bodyDir:3});assert.equal(a.vertices.length,b.vertices.length);for(let i=0;i<a.vertices.length;i+=7){assert.equal(b.vertices[i],-a.vertices[i+1]);assert.equal(b.vertices[i+1],a.vertices[i]);assert.equal(b.vertices[i+2],a.vertices[i+2]);}
});

test('all animated planetary details are real finite local geometry, not screen-space graphics',async()=>{
 const {buildingMechanismModel}=await import('./building-mesh-models.js');
 for(const k of ['relay','machine','drill','furnace','crate','lamp','turret','feeder']){
  const [w,h]=footprints[k],m=buildingMechanismModel(k,w*CELL,h*CELL,2,{powered:true,active:true,beacon:true,lift:7,spin:1.2,phase:1.4,aim:.8,shot:true});
  assert.ok(m.vertices.length>0&&m.vertices.length%21===0&&m.lines.length%14===0);
  assert.ok(Object.values(m).every(v=>v.every(Number.isFinite)));
 }
 assert.equal(buildingMechanismModel('belt',32,32),null);
});
test('side-mounted crate detail and actual casing rotate together; turret head stays aligned to chart aim',async()=>{
 const {buildingMechanismModel}=await import('./building-mesh-models.js');
 const a=buildingMechanismModel('crate',64,32,2,{powered:true}),b=buildingMechanismModel('crate',32,64,3,{powered:true});
 assert.equal(a.vertices.length,b.vertices.length);for(let i=0;i<a.vertices.length;i+=7){assert.equal(b.vertices[i],-a.vertices[i+1]);assert.equal(b.vertices[i+1],a.vertices[i]);assert.equal(b.vertices[i+2],a.vertices[i+2]);}
 const t=buildingMechanismModel('turret',64,64,2,{aim:0}),u=buildingMechanismModel('turret',64,64,3,{aim:0});
 for(let i=0;i<t.vertices.length;i+=7)for(let k=0;k<3;k++)assert.ok(Math.abs(t.vertices[i+k]-u.vertices[i+k])<.001);
 const low=buildingMechanismModel('drill',64,64,2,{lift:0,spin:0}),raised=buildingMechanismModel('drill',64,64,2,{lift:19,spin:2});
 assert.ok(Math.min(...low.vertices.filter((_,i)=>i%7===2))<Math.min(...raised.vertices.filter((_,i)=>i%7===2)));
});

test('spherical battery has real bounded casing and charge-dependent mounted geometry',async()=>{
 const {volumeBuildingMeshEligible,buildingMechanismModel}=await import('./building-mesh-models.js');assert.equal(volumeBuildingMeshEligible('battery',64,64),true);assert.equal(buildingMeshEligible('battery',64,64),false);const body=buildingMeshModel('battery',64,64),empty=buildingMechanismModel('battery',64,64,2,{charge:0,mode:'empty'}),full=buildingMechanismModel('battery',64,64,2,{charge:3,mode:'full'});assert.ok(body.vertices.length>0&&body.lines.length>0&&body.shadow.length>0);assert.notDeepEqual(empty.vertices,full.vertices);assert.ok(Math.max(...body.vertices.filter((_,i)=>i%7===2))<54);
});

test('liquid radiator is a real finned body with mounted coolant and mode indicators',async()=>{
 const {volumeBuildingMeshEligible,buildingMechanismModel}=await import('./building-mesh-models.js');assert.equal(volumeBuildingMeshEligible('cooler',64,64),true);assert.equal(buildingMeshEligible('cooler',64,64),false);
 const body=buildingMeshModel('cooler',64,64),dry=buildingMechanismModel('cooler',64,64,2,{charge:0,mode:'dry'}),wet=buildingMechanismModel('cooler',64,64,2,{charge:4,mode:'cooling'});assert.ok(body.vertices.length>1500&&body.lines.length>0&&body.shadow.length>0);assert.notDeepEqual(dry.vertices,wet.vertices);assert.ok(Math.max(...body.vertices.filter((_,i)=>i%7===2))<=50.1);
});

 test('assembly workshop is rigid and its bounded mounted head and actual component tint animate',async()=>{const {volumeBuildingMeshEligible,buildingMechanismModel}=await import('./building-mesh-models.js');assert.equal(volumeBuildingMeshEligible('assembler',64,64),true);assert.equal(buildingMeshEligible('assembler',64,64),false);const body=buildingMeshModel('assembler',64,64),rest=buildingMechanismModel('assembler',64,64,2,{powered:true,active:false,process:'wire'}),work=buildingMechanismModel('assembler',64,64,2,{powered:true,active:true,phase:.5,process:'wire'});assert.ok(body.vertices.length>1500&&body.lines.length>0&&body.shadow.length>0);assert.notDeepEqual(rest.vertices,work.vertices);assert.ok(Math.max(...body.vertices.filter((_,i)=>i%7===2))<=57.1);assert.ok(Math.max(...work.vertices.filter((_,i)=>i%7===2))<=57.1);});

test('field treatment station is a solid body with a mounted charge indicator',async()=>{const {volumeBuildingMeshEligible,buildingMechanismModel}=await import('./building-mesh-models.js');const body=buildingMeshModel('medbay',64,64),empty=buildingMechanismModel('medbay',64,64,2,{powered:true,charge:0}),full=buildingMechanismModel('medbay',64,64,2,{powered:true,charge:3});assert.ok(volumeBuildingMeshEligible('medbay',64,64)&&!buildingMeshEligible('medbay',64,64));assert.ok(body.vertices.length>1500&&body.lines.length>0&&body.shadow.length>0);assert.notDeepEqual(empty.vertices,full.vertices);assert.ok(Math.max(...body.vertices.filter((_,i)=>i%7===2))<=42.1);});

test('civil expedition yard reserves one reusable rigid body and five bounded stage silhouettes',async()=>{const {buildingMechanismModel,volumeBuildingMeshEligible}=await import('./building-mesh-models.js');const base=buildingMeshModel('missionyard',128,128);assert.ok(volumeBuildingMeshEligible('missionyard',128,128)&&base.vertices.length>1500&&base.shadow.length>0&&base.lines.length>0);let last=0;for(let stage=0;stage<=4;stage++){const m=buildingMechanismModel('missionyard',128,128,2,{powered:true,stage,mode:'idle'});assert.ok(Object.values(m).every(a=>a.every(Number.isFinite)));assert.ok(m.vertices.length>last&&m.vertices.length<25000);assert.ok(Math.max(...m.vertices.filter((_,i)=>i%7===2))<=128);last=m.vertices.length;}});

test('planetary maintenance station has finite solid casing and actual supply and activity indicators',async()=>{const {volumeBuildingMeshEligible,buildingMechanismModel}=await import('./building-mesh-models.js');const body=buildingMeshModel('repairbay',64,64),empty=buildingMechanismModel('repairbay',64,64,2,{powered:true,charge:0}),working=buildingMechanismModel('repairbay',64,64,2,{powered:true,charge:2,active:true});assert.ok(volumeBuildingMeshEligible('repairbay',64,64)&&body.vertices.length>1500&&body.shadow.length>0&&body.lines.length>0);assert.notDeepEqual(empty.vertices,working.vertices);assert.ok(Object.values(working).every(a=>a.every(Number.isFinite)));});

test('civil departure art lifts only the assembled silhouette and leaves bounded static gantry markers after departure',async()=>{const {buildingMechanismModel}=await import('./building-mesh-models.js');const ready=buildingMechanismModel('missionyard',128,128,2,{stage:4,visible:true,mode:'qualified',powered:true}),rising=buildingMechanismModel('missionyard',128,128,2,{stage:4,visible:true,mode:'departing',powered:true,lift:160}),empty=buildingMechanismModel('missionyard',128,128,2,{stage:4,visible:false,mode:'departed',powered:true});assert.equal(ready.vertices.length,rising.vertices.length);assert.ok(Math.max(...rising.vertices.filter((_,i)=>i%7===2))>Math.max(...ready.vertices.filter((_,i)=>i%7===2))+150);assert.ok(empty.vertices.length<ready.vertices.length);assert.ok(Object.values(rising).every(a=>a.every(Number.isFinite)));});

test('civil departure has bounded finer draw heights; the yard markers remain stationary',async()=>{
 const {buildingMechanismModel}=await import('./building-mesh-models.js');
 const {missionDepartureVisual}=await import('../shared/simulation/volume-mission-yard.js');
 let previous=-1;const steps=new Set();
 for(let elapsed=2000;elapsed<=9000;elapsed+=25){
  const v=missionDepartureVisual({missionStage:4,process:'departing',elapsed});
  assert.ok(v.lift>=previous&&v.lift>=0&&v.lift<=320&&Math.abs(v.lift-v.smoothLift)<=4.0001);
  previous=v.lift;steps.add(v.lift);
 }
 assert.equal(steps.size,41);assert.equal(previous,320);
 const view={stage:4,visible:true,mode:'departing',powered:true};
 const base=buildingMechanismModel('missionyard',128,128,2,view);
 const raised=buildingMechanismModel('missionyard',128,128,2,{...view,lift:40});
 assert.equal(base.vertices.length,raised.vertices.length);
 assert.ok(Math.max(...raised.vertices.filter((_,i)=>i%7===2))>Math.max(...base.vertices.filter((_,i)=>i%7===2))+39);
 assert.deepEqual(base.vertices.slice(-42),raised.vertices.slice(-42));
});
