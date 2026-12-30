import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sampledActorCoverage,surfaceOcclusionTarget,easeSurfaceOpacity} from './surface-occlusion.js';
test('foreground texture touching only a tiny part of the player does not fade, a significant overlap fades only to half opacity',()=>{
 const spans=[[-10,-30,10,0]],tip=sampledActorCoverage(spans,(x,y)=>x>8&&y< -28);
 assert.ok(tip>0&&tip<.10);assert.equal(surfaceOcclusionTarget(tip),1);
 const side=sampledActorCoverage(spans,x=>x< -5);assert.ok(side>.1&&side<.34);assert.ok(surfaceOcclusionTarget(side)<1&&surfaceOcclusionTarget(side)>.5);
 const half=sampledActorCoverage(spans,x=>x<0);assert.equal(surfaceOcclusionTarget(half),.5);
 let current=1;for(let i=0;i<5;i++){const n=easeSurfaceOpacity(current,.5,16);assert.ok(n<current&&n>.5);current=n;}
 for(let i=0;i<50;i++)current=easeSurfaceOpacity(current,1,16);assert.equal(current,1);
});
