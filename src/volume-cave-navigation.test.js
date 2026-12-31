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

test('physical return route stays available in the notebook without ground arrows',async()=>{
 const {attachVolumeCaveNavigation}=await import('./volume-cave-navigation.js');
 const priorDocument=globalThis.document,priorWindow=globalThis.window,priorLocation=globalThis.location;
 const node=()=>({append(){},setAttribute(){},addEventListener(){},getContext(){return null;},remove(){}});
 try{
  globalThis.document={createElement:node,body:node()};
  globalThis.window={addEventListener(){},removeEventListener(){}};
  globalThis.location={search:'?coop=online'};
  const scene={add:{graphics(){assert.fail('the cave map must not create world-space return graphics');}},input:{keyboard:{on(){}}},events:{once(){}}};
  const state={world:{seed:3}};
  attachVolumeCaveNavigation(scene,state);
  assert.equal(typeof state.drawCaveNavigation,'function');
 }finally{globalThis.document=priorDocument;globalThis.window=priorWindow;globalThis.location=priorLocation;}
});
