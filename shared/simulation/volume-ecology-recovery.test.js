import test from 'node:test';import assert from 'node:assert/strict';import {volumeEcologyRecovery,volumeEcologyCalmSeconds} from './volume-ecology-recovery.js';
test('the short alarm falls toward residual baseline in a useful quiet interval; residual recovery remains slow',()=>{
 const clock=178000,interval=200000;
 assert.equal(volumeEcologyCalmSeconds(clock,interval),143);
 const after=volumeEcologyRecovery(clock,interval,143000);assert.ok(after<=50000&&after>=49000);
 assert.equal(volumeEcologyRecovery(30000,interval,10000),26500);
 assert.equal(volumeEcologyRecovery(100,interval,10000),0);
});
test('recovery produces the same result at different timestep sizes across its threshold',()=>{
 const whole=volumeEcologyRecovery(52000,200000,10000);
 let divided=52000;for(let i=0;i<200;i++)divided=volumeEcologyRecovery(divided,200000,50);
 assert.ok(Math.abs(whole-divided)<1e-6);
});
