import test from 'node:test';
import assert from 'node:assert/strict';
import {PLANET_FACE_SIZE,chartRadial,chartCell,canonicalChart,planetDistance,cellKey} from './planet-sphere.js';
import {createSphericalWorld,addSphericalPlayer,stepSphericalPlayer,serializeSphericalWorld,serializeSphericalPlayer,planetCellMaterial,sphereCellCenter,sphereReserve,mineSphericalCell,buildSphericalBeacon,sphereBagCount,SPHERE_BASE} from './spherical-world.js';
test('canonical spherical mining uses the same finite deposit for two players, persisted across reload and faces',()=>{
 const w=createSphericalWorld(17),a=addSphericalPlayer(w,'a'),b=addSphericalPlayer(w,'b');let cell;
 for(let j=0;j<20&&!cell;j++)for(let i=0;i<20;i++){const c={face:'ny',i,j};if(planetCellMaterial(c,w.seed)){cell=c;break;}}
 const id=cellKey(cell),p=sphereCellCenter(cell),material=planetCellMaterial(cell,w.seed);
 assert.equal(mineSphericalCell(w,a,id).error,'out-of-range');
 for(const q of [a,b])Object.assign(q.frame,{up:p});
 for(let i=0;i<material.reserve;i++){const q=i%2?a:b;assert.equal(mineSphericalCell(w,q,id).error,null);}
 assert.equal(sphereReserve(w,id),0);assert.equal(mineSphericalCell(w,a,id).error,'depleted');assert.equal(sphereBagCount(a)+sphereBagCount(b),material.reserve);
 const copy=createSphericalWorld(w.seed,JSON.parse(JSON.stringify(serializeSphericalWorld(w)))),pa=addSphericalPlayer(copy,'a',serializeSphericalPlayer(a));assert.equal(sphereReserve(copy,id),0);assert.equal(sphereBagCount(pa),sphereBagCount(a));assert.equal(mineSphericalCell(copy,pa,id).error,'depleted');
});
test('geodesic movement is authoritative, clamps time and builds a single stable spherical marker',()=>{
 const w=createSphericalWorld(17),a=addSphericalPlayer(w,'a'),b=addSphericalPlayer(w,'b');assert.equal(buildSphericalBeacon(w,a).error,'occupied');
 for(let i=0;i<80;i++)stepSphericalPlayer(w,a,{x:0,y:1,quick:true,yaw:0},120);
 assert.ok(planetDistance(a.frame.up,SPHERE_BASE)>1000);
 a.bag.hematite=2;b.bag.cuprite=2;b.frame=a.frame;
 const placed=buildSphericalBeacon(w,a);assert.equal(placed.error,null);assert.equal(buildSphericalBeacon(w,b).error,'occupied');assert.equal(sphereBagCount(a),0);assert.equal(sphereBagCount(b),2);
 const copy=createSphericalWorld(w.seed,serializeSphericalWorld(w));assert.ok(copy.beacons.has(placed.id));
 const old=a.travel,d=stepSphericalPlayer(w,a,{x:0,y:1,quick:false},100000);assert.ok(d<=190*.05*1.11);assert.equal(a.travel,old+d);
 assert.ok(planetDistance(a.frame.up,b.frame.up)<12);
});
