import test from 'node:test';
import assert from 'node:assert/strict';
import {exteriorMistBanks,mistCenter} from './volume-atmosphere.js';
import {createPlanetVolume,VOLUME_RADIUS,vlength,vsub} from '../shared/simulation/planet-volume.js';
test('planet fog banks have stable seeded world anchors, physical height and independent drifting layers',()=>{
 const w=createPlanetVolume(7),p=[0,0,VOLUME_RADIUS],a=exteriorMistBanks(w,p),b=exteriorMistBanks(w,[18,0,VOLUME_RADIUS]);assert.ok(a.length>4&&a.length<=20);
 for(const x of a){const y=b.find(q=>q.id===x.id);if(y)assert.deepEqual(x.point,y.point);assert.ok(vlength(mistCenter(x,1000,0))>vlength(x.point)+20);assert.ok(vlength(vsub(mistCenter(x,1000,1),mistCenter(x,1000,0)))>14);assert.ok(vlength(vsub(mistCenter(x,10000),mistCenter(x,1000)))>2);}
 assert.deepEqual(exteriorMistBanks(w,p),a);
});
test('the world-oriented projected fog ellipse changes with orbit and never collapses into an edge-on card',async()=>{
 const {volumeMistQuad}=await import('./volume-atmosphere.js'),{makePlanetCamera,planetTangentBasis}=await import('../shared/simulation/planet-camera.js');
 const w=createPlanetVolume(7),p=[0,0,VOLUME_RADIUS],banks=exteriorMistBanks(w,p),b=banks[0],center=mistCenter(b,1000,0),frame=planetTangentBasis(p);
 const angles=[];for(let i=0;i<36;i++){const c=makePlanetCamera(p,frame,{yaw:i*Math.PI/18,pitch:Math.PI/4,distance:580,perspective:.16}),r=volumeMistQuad(c,b,center,0,1000);assert.ok(r&&r.breadth/r.length>=.44);assert.ok(r.quad.every(q=>Number.isFinite(q.z)&&q.z>=c.near&&q.z<=c.far));assert.ok(Math.max(...r.quad.map(q=>q.z))-Math.min(...r.quad.map(q=>q.z))>1);angles.push(Math.atan2(r.quad[1].y-r.quad[0].y,r.quad[1].x-r.quad[0].x));}
 assert.ok(Math.max(...angles)-Math.min(...angles)>1);
});
