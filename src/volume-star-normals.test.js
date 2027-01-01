import test from 'node:test';import assert from 'node:assert/strict';
import {volumeBodyNormals} from './volume-star-normals.js';
import {buildingMeshModel} from './building-mesh-models.js';
test('triangle normals match winding and static body vertex count',()=>{const v=new Float32Array([0,0,0,0,0,0,1,1,0,0,0,0,0,1,0,1,0,0,0,0,1]);assert.deepEqual([...volumeBodyNormals(v)],[0,0,1,0,0,1,0,0,1]);const model=buildingMeshModel('relay',96,96),n=volumeBodyNormals(model.vertices);assert.equal(n.length,model.vertices.length/7*3);for(let i=0;i<n.length;i+=3){const len=Math.hypot(n[i],n[i+1],n[i+2]);assert.ok(len===0||Math.abs(len-1)<1e-6);}});
