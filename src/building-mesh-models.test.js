import test from 'node:test';
import assert from 'node:assert/strict';
import {buildingMeshEligible,buildingMeshModel,meshFootprintEligible} from './building-mesh-models.js';
import {footprints} from '../shared/simulation/factory.js';
import {CELL} from '../shared/simulation/world.js';
test('only modeled rigid structures strictly larger than four grid cells use 3D',()=>{
 const active=Object.entries(footprints).filter(([kind,[w,h]])=>buildingMeshEligible(kind,w*CELL,h*CELL,CELL)).map(([kind])=>kind);
 assert.deepEqual(active,['relay','dock']);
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
 assert.deepEqual([...active].sort(),[...VOLUME_BASIC_BUILDINGS].sort());
 for(const kind of active){const [w,h]=footprints[kind],mesh=buildingMeshModel(kind,w*CELL,h*CELL);assert.ok(mesh.vertices.length>0&&mesh.lines.length>0);assert.ok(Object.values(mesh).every(v=>v.every(Number.isFinite)));}
 assert.equal(volumeBuildingMeshEligible('tree',128,128),false);assert.equal(volumeBuildingMeshEligible('crystal',128,128),false);
});
test('body quarter-turn rotates the actual mesh without changing physical base dimensions',()=>{
 const a=buildingMeshModel('crate',64,32,{bodyDir:2}),b=buildingMeshModel('crate',32,64,{bodyDir:3});assert.equal(a.vertices.length,b.vertices.length);for(let i=0;i<a.vertices.length;i+=7){assert.equal(b.vertices[i],-a.vertices[i+1]);assert.equal(b.vertices[i+1],a.vertices[i]);assert.equal(b.vertices[i+2],a.vertices[i+2]);}
});
