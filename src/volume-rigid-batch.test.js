import test from 'node:test';
import assert from 'node:assert/strict';
import {volumeRigidUploadChanged} from './volume-rigid-batch.js';

test('world-space rigid instance upload is retired only when all active records are identical',()=>{
 const a=new Float32Array(14*4),b=new Float32Array(a);a[13]=b[13]=.34;assert.equal(volumeRigidUploadChanged(a,2,b,2),false);
 b[28]=88;assert.equal(volumeRigidUploadChanged(a,2,b,2),false,'inactive capacity does not dirty the live payload');
 assert.equal(volumeRigidUploadChanged(a,2,b,3),true,'new visible instance uploads');b[0]=1;assert.equal(volumeRigidUploadChanged(a,2,b,2),true,'moving support origin uploads');b[0]=0;b[13]=.35;assert.equal(volumeRigidUploadChanged(a,2,b,2),true,'fog/fade changes upload');assert.equal(volumeRigidUploadChanged(null,0,b,2),true);
});
