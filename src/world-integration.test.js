import test from 'node:test';
import assert from 'node:assert/strict';
import {withYaw,project} from './projection.js';
import {createTerrain,withTerrain,projectSurface,unprojectSurface,activeTerrain} from '../shared/simulation/terrain.js';
import {projectHeightLens,unprojectHeightLens,makeHeightField} from './height-perspective.js';
import {createProps,gameState,propId} from './world.js';
import {unit} from './factory.js';
import {restoreWorld,serializeWorld} from './save-world.js';
import {groundMesh} from './ground-mesh.js';
import {applyCommand,addPlayer,createMatch,stepMatch} from '../shared/simulation/match.js';
import {parseCommand} from '../shared/protocol/index.js';

test('seeded save restores mined resources, depleted veins and machine cargo',()=>{
  withTerrain(createTerrain(861),()=>{
    const props=createProps(),gone=props.find(p=>p.kind==='rock'),crate=unit('crate',960,1120);
    crate.ore=9;
    const scene={seed:861,position:{x:1110,y:1002},props:props.filter(p=>p!==gone),units:[crate],
      enemies:[],stock:{crate:1},depletedCaveVeins:new Set([65]),expedition:{sector:1,kills:new Set([3]),visited:new Set([9])}};
    props[0].reserve=6;
    const data=JSON.parse(JSON.stringify(serializeWorld(scene)));
    const copy={props:createProps()};
    restoreWorld(copy,data,false);
    assert.ok(!copy.props.some(p=>propId(p)===propId(gone)));
    assert.equal(copy.props[0].reserve,6);
    assert.equal(copy.units[0].ore,9);
    assert.ok(copy.depletedCaveVeins.has(65)&&copy.expedition.kills.has(3));
    assert.deepEqual(copy.position,scene.position);
    assert.equal(gameState.ore,data.bag.ore);
  });
});

test('WebGL batch vertices follow actual relief, projected grid and inverse lens in all views',()=>{
  withTerrain(createTerrain(45),()=>{
    const image={x:0,y:0,scaleX:1,scaleY:1,displayOriginX:1500,displayOriginY:1500,
      displayWidth:3000,displayHeight:3000,setPosition(){return this},setOrigin(){return this},setDisplaySize(){return this}};
    groundMesh(image,64,64,true);
    const camera={matrix:{getX:x=>x+100,getY:(x,y)=>y+100},width:500,height:500,scrollX:0,scrollY:0};
    for(const angle of [-30,60,150,240])withYaw(angle,()=>{
      const vertices=[];
      const pipe={setGameObject:()=>0,shouldFlush:()=>false,batchVert:(...args)=>vertices.push(args)};
      image.renderWebGL({pipelines:{set:()=>pipe}},image,camera);
      assert.equal(vertices.length,24);
      const p=projectSurface(32,32);
      assert.ok(Math.hypot(vertices[2][0]-100-p.x,vertices[2][1]-100-p.y)<.001);
      const f=makeHeightField(2240,1920,12,true),focus=projectSurface(1120,1010);
      for(const [x,y] of [[1216,1088],[1280,1152],[320,320],[1376,768]]){
        const a=projectSurface(x+16,y+16);
        const b=projectHeightLens(a,focus,0,f.heightAt);
        const c=unprojectHeightLens(b,focus,0,f.heightAt);
        const w=unprojectSurface(c.x,c.y);
        assert.equal(Math.floor(w.x/32)*32,x);
        assert.equal(Math.floor(w.y/32)*32,y);
      }
    });
  });
});

test('four camera views resolve the same build and shot in a live simulation',()=>{
  for(const angle of [-30,60,150,240]){
    const match=createMatch(0,51),actor=addPlayer(match,'local');
    const target={x:1200,y:1010,health:3,id:'target',attackAt:99999};
    match.enemies.push(target);
    const [cell,aim]=withTerrain(match.terrain,()=>withYaw(angle,()=>{
      const pick=(x,y)=>{const a=projectSurface(x,y);return unprojectSurface(a.x,a.y);};
      return [pick(1168,1008),pick(target.x,target.y)];
    }));
    assert.equal(applyCommand(match,actor,parseCommand({type:'build',kind:'belt',dir:1,portLane:0,id:1,
      x:Math.floor(cell.x/32)*32,y:Math.floor(cell.y/32)*32})).error,null);
    assert.equal(applyCommand(match,actor,parseCommand({type:'fire',id:2,world:true,...aim})).error,null);
    for(let i=0;i<4;i++)stepMatch(match);
    assert.equal(target.health,2);
  }
});

test('ground renderer transforms visible chunks instead of the entire world',()=>{
  withTerrain(createTerrain(45),()=>{
    const image={x:0,y:0,scaleX:1,scaleY:1,displayOriginX:1500,displayOriginY:1500,
      displayWidth:3000,displayHeight:3000,setPosition(){return this},setOrigin(){return this},setDisplaySize(){return this}};
    groundMesh(image,2240,1920,true);
    let transforms=0,vertices=0;
    const camera={matrix:{getX(x,y){transforms++;return x+100;},getY(x,y){transforms++;return y+100;}},width:500,height:400,scrollX:500,scrollY:0};
    const pipe={setGameObject:()=>0,shouldFlush:()=>false,batchVert:()=>vertices++};
    image.renderWebGL({pipelines:{set:()=>pipe}},image,camera);
    assert.ok(vertices>0);
    assert.ok(transforms<2*71*61,'transformed '+transforms+' coordinates');
  });
});


test('surface UVs remain in an undeformed flat plane while rendered triangles keep actual elevation at every yaw',()=>{
 withTerrain(createTerrain(45),()=>withYaw(-30,()=>{
   const image={x:0,y:0,scaleX:1,scaleY:1,displayOriginX:1000,displayOriginY:1000,displayWidth:4000,displayHeight:4000,setPosition(){return this},setOrigin(){return this},setDisplaySize(){return this}};
   groundMesh(image,2240,1920,true);
   for(const yaw of [-30,60,150,240])withYaw(yaw,()=>{
     const vertices=[],pipe={setGameObject:()=>0,shouldFlush:()=>false,batchVert:(...args)=>vertices.push(args)};
     const camera={matrix:{getX:x=>x+4000,getY:(x,y)=>y+4000},width:10000,height:10000,scrollX:0,scrollY:0};
     image.renderWebGL({pipelines:{set:()=>pipe}},image,camera);
     const flat=withYaw(-30,()=>project(1600,416)),actual=projectSurface(1600,416);
     const v=vertices.find(q=>Math.hypot(q[0]-4000-actual.x,q[1]-4000-actual.y)<1e-5);
     assert.ok(v);assert.ok(Math.abs(v[2]-(flat.x+1000)/4000)<1e-9);assert.ok(Math.abs(v[3]-(flat.y+1000)/4000)<1e-9);
   });
 }));
});

test('pre-frontier save populates appended resources but never revives old mined nature',()=>withTerrain(createTerrain(54),()=>{
 const props=createProps(),old=props.filter(p=>p.x<2240&&p.y<1920),gone=old.find(p=>p.kind==='rock'),outer=props.find(p=>p.kind==='tree'&&(p.x>=2240||p.y>=1920));
 const scene={seed:54,position:{x:1110,y:1002},props:old.filter(p=>p!==gone),units:[],enemies:[],stock:{},depletedCaveVeins:new Set(),expedition:{sector:1,kills:new Set(),visited:new Set()}};
 const data=serializeWorld(scene);delete data.surfaceFrontier;
 const copy={props:createProps()};restoreWorld(copy,data,false);
 assert.ok(!copy.props.some(p=>propId(p)===propId(gone)));
 assert.ok(copy.props.some(p=>propId(p)===propId(outer)));
 const next=serializeWorld({...scene,props:copy.props.filter(p=>propId(p)!==propId(outer))});
 const reload={props:createProps()};restoreWorld(reload,next,false);
 assert.ok(!reload.props.some(p=>propId(p)===propId(outer)));
}));

import {createSurfaceEcology,saveSurfaceEcology} from '../shared/simulation/surface-ecology.js';
test('new expedition save keeps medical cargo and per-depth progress; legacy bag never inherits newer resources',()=>withTerrain(createTerrain(54),()=>{
 const oldBag={...gameState};try{
  const props=createProps(),crate=unit('crate',960,1120),eco=createSurfaceEcology(createTerrain(54));crate.medgel=2;eco.activated.add('frontier:0');eco.rest['frontier:0']=30000;
  Object.assign(gameState,{medgel:3,alloy:7});
  const levels={1:{kills:new Set([3]),visited:new Set([9]),depleted:new Set([32])},2:{kills:new Set([7]),visited:new Set([72]),depleted:new Set([42])},3:{kills:new Set([8]),visited:new Set([90]),depleted:new Set([55])}};
  const scene={seed:54,position:{x:1110,y:1002},props,units:[crate],enemies:[],stock:{},ecology:eco,surfaceFinds:[{id:'sample-0',collected:true}],depletedCaveVeins:new Set([55]),expedition:{sector:3,kills:levels[3].kills,visited:levels[3].visited,levels,scanner:1,sample:{stage:'installed'},rocketModules:2}};
  const data=JSON.parse(JSON.stringify(serializeWorld(scene))),copy={props:createProps()};restoreWorld(copy,data,false);
  assert.equal(gameState.medgel,3);assert.equal(copy.units[0].medgel,2);assert.equal(copy.expedition.rocketModules,2);assert.equal(copy.expedition.sample.stage,'open');assert.ok(copy.expedition.levels[3].kills.has(8));assert.ok(copy.expedition.levels[2].depleted.has(42));
  assert.equal(data.surfaceFinds[0],'sample-0');assert.equal(saveSurfaceEcology(createSurfaceEcology(createTerrain(54),data.surfaceEcology)).rest['frontier:0'],30000);
  delete data.bag.medgel;delete data.bag.alloy;restoreWorld(copy,data,false);assert.equal(gameState.medgel,0);assert.equal(gameState.alloy,0);
 }finally{Object.assign(gameState,oldBag);}
}));
test('version two surface saves receive only new far nature and deposits; version three preserves a mined far object',()=>withTerrain(createTerrain(54),()=>{
 const all=createProps(),old=all.filter(p=>p.x<5120&&p.y<4480),far=all.find(p=>p.x>8192&&p.kind==='rock'),ore=all.find(p=>p.x>8192&&p.kind==='deposit');assert.ok(far&&ore);
 const scene={seed:54,position:{x:1110,y:1002},props:old,units:[],enemies:[],stock:{},depletedCaveVeins:new Set(),expedition:{sector:1,kills:new Set(),visited:new Set()}};
 const v2=serializeWorld(scene);v2.surfaceFrontier=2;v2.surfaceSurveyCols=80;const restored={props:createProps(),seed:54};restoreWorld(restored,v2,false);
 assert.ok(restored.props.some(p=>propId(p)===propId(far)));assert.equal(restored.props.find(p=>propId(p)===propId(ore)).reserve,48);
 const v3=serializeWorld({...scene,props:restored.props.filter(p=>propId(p)!==propId(far))});const again={props:createProps(),seed:54};restoreWorld(again,v3,false);
 assert.ok(!again.props.some(p=>propId(p)===propId(far)));assert.equal(again.props.find(p=>propId(p)===propId(ore)).reserve,48);
}));
test('adjacent relief mesh projects its actual world translation, with unchanged local material coordinates through orbit',()=>{
 withYaw(-30,()=>{
  const image={x:0,y:0,scaleX:1,scaleY:1,displayOriginX:1000,displayOriginY:1000,displayWidth:2000,displayHeight:2000,setPosition(){return this},setOrigin(){return this},setDisplaySize(){return this}};
  const relief={height:(x,y)=>x*.13-y*.08},offset={x:200,y:-120,z:-100},origin={x:32,y:64};
  groundMesh(image,64,64,relief,origin,{padding:0,worldOffset:offset});
  const local={x:64,y:96},flat=project(local.x,local.y);
  for(const yaw of [-30,60,150,240])withYaw(yaw,()=>{
   const vertices=[],pipe={setGameObject:()=>0,shouldFlush:()=>false,batchVert:(...args)=>vertices.push(args)},camera={matrix:{getX:x=>x+1000,getY:(x,y)=>y+1000},width:2000,height:2000,scrollX:0,scrollY:0};
   image.renderWebGL({pipelines:{set:()=>pipe}},image,camera);const p=project(local.x+offset.x,local.y+offset.y);p.y-=relief.height(local.x,local.y)+offset.z;
   const v=vertices.find(q=>Math.hypot(q[0]-1000-p.x,q[1]-1000-p.y)<1e-6);assert.ok(v,'translated neighbouring tile rendered in correct position');
   assert.ok(Math.abs(v[2]-(flat.x+1000)/2000)<1e-9);assert.ok(Math.abs(v[3]-(flat.y+1000)/2000)<1e-9);
  });
 });
});

import {createRemoteWorld,reconcileRemoteWorld} from '../shared/simulation/remote-world.js';
import {initSoloRemoteSurface} from './remote-surface-state.js';
test('the 65k solo save stores sparse remote tombstones and reserves, not the untouched streamed geography',()=>withTerrain(createTerrain(10000),()=>{
 const terrain=activeTerrain,deposit=terrain.remoteDeposits.find(d=>d.x>40000),p={x:deposit.x+16,y:deposit.y+16},world=createRemoteWorld(terrain),remote=reconcileRemoteWorld(world,[p]).added;
 const natural=remote.find(q=>q.kind!=='deposit'),ore=remote.find(q=>q.kind==='deposit');assert.ok(natural&&ore);natural.hp=0;ore.reserve=11;
 const scene={seed:10000,position:p,props:createProps().concat(remote),units:[],enemies:[],stock:{},remoteWorld:world,depletedCaveVeins:new Set(),expedition:{sector:1,kills:new Set(),visited:new Set()}};
 const data=JSON.parse(JSON.stringify(serializeWorld(scene))),nid=propId(natural),oid=propId(ore);
 assert.equal(data.remoteState.natural[nid],0);assert.equal(data.remoteState.reserves[oid],11);assert.ok(!Object.hasOwn(data.resources,nid)&&!Object.hasOwn(data.resources,oid));assert.equal(data.surfaceSurveyCell,256);
 const restored={seed:10000,props:createProps(),units:[],enemies:[],oreCells:[]};restoreWorld(restored,data,false);restored.oreCells=restored.props.filter(q=>q.kind==='deposit');initSoloRemoteSurface(restored,data);
 assert.ok(!restored.props.some(q=>propId(q)===nid));assert.equal(restored.oreCells.find(q=>propId(q)===oid).reserve,11);
}));

test('solo save retains physical in-flight payload, dock route and research without duplication',()=>{
 withTerrain(createTerrain(10000),()=>{
  const a=unit('dock',160,192),b=unit('dock',1120,192);a.routeTo='dock:1120:192';a.filter='hematite';b.hematite=2;
  const scene={seed:10000,position:{x:1110,y:1002},props:createProps(),units:[a,b],enemies:[],stock:{dock:3},research:{surfaceFreight:8},depletedCaveVeins:new Set(),expedition:{sector:1,scanner:0,kills:new Set(),visited:new Set()},
    surfaceTransport:{nextId:1,carriers:[{id:'surface-cargo:1',source:'dock:160:192',target:'dock:1120:192',x:600,y:224,resource:'hematite',count:6,status:'outbound',returning:false}]}};
  const data=JSON.parse(JSON.stringify(serializeWorld(scene))),copy={props:createProps()};restoreWorld(copy,data,false);
  assert.equal(copy.units[0].routeTo,a.routeTo);assert.equal(copy.units[0].filter,'hematite');assert.equal(copy.units[1].hematite,2);
  assert.deepEqual(copy.surfaceTransport,scene.surfaceTransport);assert.equal(copy.research.surfaceFreight,8);
  assert.equal(copy.units.reduce((n,u)=>n+(u.hematite??0),0)+copy.surfaceTransport.carriers[0].count,8);
 });
});
