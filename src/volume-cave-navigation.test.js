import test from 'node:test';
import assert from 'node:assert/strict';
import {recordCaveTrail,routeLength,apertureMapPoints} from './volume-cave-navigation.js';

test('backtracking map records the physical walked path, not a straight arrow through walls',()=>{
 let t=recordCaveTrail({},[0,0,3072],0);t=recordCaveTrail(t,[30,0,3050],22);t=recordCaveTrail(t,[60,0,3030],42);t=recordCaveTrail(t,[60,35,3010],62);
 assert.equal(t.known,true);assert.equal(t.points.length,4);assert.ok(routeLength(t,[60,35,3010])>100);
 const blocked=recordCaveTrail(t,[61,1,3030],42,()=>false);assert.equal(blocked.points.length,5,'nearby other floor/path cannot become shortcut through wall');
 const retraced=recordCaveTrail(t,[61,1,3030],42,()=>true);assert.ok(retraced.points.length<=t.points.length);
 const fresh=recordCaveTrail(t,[900,0,2750],290);assert.equal(fresh.known,false);assert.equal(fresh.surface,null);
});
test('navigation map only includes the real connected aperture mask, not sealed rock or arbitrary rooms',()=>{
 const mask=Uint8Array.from([0,0,0,0,1,1,0,1,0]),section={radial:[0,0,1],right:[1,0,0],forward:[0,1,0],base:2850,n:1,side:3,step:16,mask};const points=apertureMapPoints(section);assert.equal(points.length,3);assert.ok(points.every(p=>p.edge));assert.ok(points.every(p=>Math.abs(Math.hypot(...p.point)-2850)<.00001));
 assert.deepEqual(apertureMapPoints(null),[]);
});

test('world-space return chevrons use the traversed route, never a shortcut or blocked floor',async()=>{
 const {caveReturnMarks}=await import('./volume-cave-navigation.js');
 const t={known:true,surface:[0,0,3072],points:[[0,0,3072],[30,0,3040],[60,0,3020],[90,0,3000],[90,30,2990],[90,60,2980],[90,90,2970]]},position=[90,100,2969];
 const marks=caveReturnMarks(t,position);assert.ok(marks.length>=2&&marks.length<=4);
 assert.ok(marks.every(m=>m.points.length===3&&t.points.includes(m.at)));
 assert.ok(marks[0].points[1][1]<marks[0].at[1],'first return mark points along the actual bend backwards');
 assert.deepEqual(caveReturnMarks({...t,known:false},position),[]);
 assert.deepEqual(caveReturnMarks(t,position,{clear:()=>false}),[]);
 assert.deepEqual(caveReturnMarks(t,position,{floor:()=>null}),[]);
});
