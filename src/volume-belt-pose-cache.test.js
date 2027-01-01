import test from 'node:test';
import assert from 'node:assert/strict';
import {createVolumeBeltPoseCache,beginVolumeBeltPoseFrame,reusableVolumeBeltWorldPose,rememberVolumeBeltWorldPose} from './volume-belt-pose-cache.js';
test('exact belt support remains reusable across camera, cargo or direction changes, but never after terrain edits or moving the footprint',()=>{
 const p={x:100,y:200,w:32,h:32,dir:0},point=[0,0,3072],axes={chartX:[1,0,0],chartY:[0,1,0],up:[0,0,1]};
 assert.equal(reusableVolumeBeltWorldPose(p,0),null);
 const c=rememberVolumeBeltWorldPose(p,0,point,axes);
 p.dir=1;p.elapsed=500;p.powered=false;
 assert.equal(reusableVolumeBeltWorldPose(p,0),c);assert.equal(c.point,point);assert.equal(c.axes,axes);
 assert.equal(reusableVolumeBeltWorldPose(p,1),null);
 for(const [key,value] of [['x',132],['y',232],['w',64],['h',64]]){const before=p[key];p[key]=value;assert.equal(reusableVolumeBeltWorldPose(p,0),null);p[key]=before;}
 const moved=[15,0,3072];assert.equal(rememberVolumeBeltWorldPose(p,1,moved,axes),c);assert.equal(reusableVolumeBeltWorldPose(p,1).point,moved);
 const metrics=createVolumeBeltPoseCache();metrics.worldHits=1024;metrics.worldMisses=10;beginVolumeBeltPoseFrame(metrics);assert.deepEqual(metrics,{worldHits:0,worldMisses:0});
});
