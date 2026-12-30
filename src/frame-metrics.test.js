import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeFrames} from './frame-metrics.js';
test('frame benchmark reports percentile spikes rather than hiding them in average FPS',()=>{
 const f=summarizeFrames([...Array(95).fill(16),...Array(4).fill(35),80]);
 assert.equal(f.median,16);assert.equal(f.p95,16);assert.equal(f.p99,35);assert.equal(f.slow,5);assert.ok(f.fps<60);
 assert.equal(summarizeFrames([0,NaN]),null);
});
