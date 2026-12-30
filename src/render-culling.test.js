import test from 'node:test';
import assert from 'node:assert/strict';
import {nearCamera} from './render-culling.js';
test('the padded visibility check follows the current orbit anchor, not stale camera midpoint',()=>{
 const scene={cameraAnchor:{x:800,y:400},cameras:{main:{width:960,height:600,zoom:1.5,midPoint:{x:0,y:0}}}};
 assert.equal(nearCamera(scene,800,400),true);assert.equal(nearCamera(scene,800+320+179,400),true);assert.equal(nearCamera(scene,800+320+181,400),false);
 assert.equal(nearCamera(scene,800,400+200+179),true);assert.equal(nearCamera(scene,800,400+200+181),false);
});
