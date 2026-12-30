import {test} from 'node:test';import assert from 'node:assert/strict';import {buildGridBounds} from './surface-build-grid.js';
test('build grid is local, grid-aligned, bounded and covers the visible world',()=>{
 for(const position of [{x:2,y:4},{x:1120,y:1010},{x:14037,y:16000}]){
  const b=buildGridBounds(position,16384,16384,1600);
  assert.ok([b.left,b.right,b.top,b.bottom].every(v=>v%32===0&&v>=0&&v<=16384));
  assert.ok(b.right-b.left<=4000&&b.bottom-b.top<=4000);
  assert.ok(b.left<=Math.max(0,position.x-1600)&&b.right>=Math.min(16384,position.x+1600));
 }
});
