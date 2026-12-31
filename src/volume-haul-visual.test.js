import test from 'node:test';
import assert from 'node:assert/strict';
import {volumeHaulCableMesh,volumeHaulCapsuleMesh} from './volume-haul-visual.js';
import {createPlanetVolume,naturalMouth,starterGeologyBodies} from '../shared/simulation/planet-volume.js';
test('closed physical cable prisms and capsule have finite depth-writing triangles at every axis',()=>{
 const world=createPlanetVolume(7),m=naturalMouth(world),points=[m.approach,...m.tunnel.slice(0,6),starterGeologyBodies(world)[0].air];
 const cable=volumeHaulCableMesh(points);assert.ok(cable.vertices.length>0&&cable.vertices.length<10000);assert.equal(cable.vertices.length%18,0);assert.ok(cable.vertices.every(Number.isFinite));
 for(const p of [[0,3072,0],[3072,0,0],[0,0,-3072],points.at(-1)]){const empty=volumeHaulCapsuleMesh(p,false),loaded=volumeHaulCapsuleMesh(p,true);assert.ok(loaded.vertices.length>empty.vertices.length&&loaded.vertices.every(Number.isFinite));}
});
