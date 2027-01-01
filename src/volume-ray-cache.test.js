import test from 'node:test';
import assert from 'node:assert/strict';
import {makePlanetCamera,planetTangentBasis,planetScreenRay,samePlanetRayCamera} from '../shared/simulation/planet-camera.js';
test('exact stationary ray camera equality excludes only visual metadata and rejects all optical changes',()=>{
 const origin=[0,0,3072],frame=planetTangentBasis(origin),make=(options={},at=origin)=>makePlanetCamera(at,frame,{yaw:.2,pitch:.8,distance:580,perspective:.16,zoom:1,near:3,width:1280,height:800,...options});
 const a=make(),b={...make(),fog:true,atmosphereTime:100};
 assert.notEqual(a,b);assert.ok(samePlanetRayCamera(a,b));
 assert.deepEqual(planetScreenRay(a,400,300),planetScreenRay(b,400,300));
 for(const c of [make({yaw:.200001}),make({pitch:.800001}),make({zoom:1.00001}),make({near:-50}),make({width:1281}),make({height:801}),make({perspective:.2}),make({},[.01,0,3072])])assert.equal(samePlanetRayCamera(a,c),false);
 assert.equal(samePlanetRayCamera(a,null),false);
});
