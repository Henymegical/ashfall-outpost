import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSphereGroundMesh,sphereStoneColor} from './spherical-ground-renderer.js';
import {chartRadial,spherePoint} from '../shared/simulation/planet-sphere.js';
test('spherical GPU buffer preserves exact physical vertices and same soil palette as Canvas',()=>{
 const n=chartRadial('px',400,800),corners=[[384,768],[448,768],[448,832],[384,832]].map(([x,y])=>({h:12,p:spherePoint(chartRadial('px',x,y),12)})),cell={n,h:12,hash:1234,corners};
 const data=buildSphereGroundMesh([cell],7);assert.equal(data.length,36);const color=sphereStoneColor(cell,7).map(v=>Math.fround(v/255));
 for(const [j,i] of [0,1,2,0,2,3].entries()){assert.deepEqual([...data.slice(j*6,j*6+3)],corners[i].p.map(Math.fround));assert.deepEqual([...data.slice(j*6+3,j*6+6)],color);}
});
