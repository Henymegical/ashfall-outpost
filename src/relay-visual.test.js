import test from 'node:test';
import assert from 'node:assert/strict';
import {relayPodOrder} from './relay-visual.js';
import {basis} from './projection.js';

test('relay side pods are sorted behind or in front of housing for every atlas angle',()=>{
  for(let yaw=-30;yaw<330;yaw+=10){
    const [far,near]=relayPodOrder(yaw),{s,tilt}=basis(yaw);
    assert.equal(far,-near);
    assert.ok(far*s*tilt<=1e-12);
    assert.ok(near*s*tilt>=-1e-12);
  }
  assert.deepEqual([-30,60,150,240].map(relayPodOrder),[[1,-1],[-1,1],[-1,1],[1,-1]]);
});
