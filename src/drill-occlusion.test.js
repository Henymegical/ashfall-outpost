import test from 'node:test';
import assert from 'node:assert/strict';
import {drillForegroundSide,mergeRows,uncoveredSpans,withDrillMask} from './drill-occlusion.js';
import {PixelBrush} from './pixel-brush.js';
test('the foreground rail is nearest for every drill atlas yaw',()=>{
 for(let yaw=-30;yaw<330;yaw+=10)assert.ok(drillForegroundSide(yaw)*Math.sin(yaw*Math.PI/180)>=-1e-12);
 assert.deepEqual([-30,60,150,240].map(drillForegroundSide),[-1,1,1,-1]);
});
test('clipping removes only the covered animation pixels and keeps remaining gaps',()=>{
 const rows=mergeRows(new Map([[0,[[2,5],[4,7],[9,10]]],[1,[[0,3]]]]));
 assert.deepEqual(uncoveredSpans(0,12,rows.get(0)),[[0,2],[7,9],[10,12]]);
 const hits=[];const g=new PixelBrush({fillStyle(){},fillRect(x,y,w,h){hits.push([x,y,w,h]);}},1);
 const original=g.span;
 withDrillMask(g,rows,()=>g.fillRect(0,0,12,2));
 assert.deepEqual(hits,[[0,0,2,1],[7,0,2,1],[10,0,2,1],[3,1,9,1]]);
 assert.equal(g.span,original);
});
