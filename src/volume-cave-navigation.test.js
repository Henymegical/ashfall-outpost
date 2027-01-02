import test from 'node:test';
import assert from 'node:assert/strict';
import {recordCaveTrail,routeLength,planBasis,apertureMapPoints,caveHaulNavigation,caveTrailNavigation,restoreCaveTrail} from './volume-cave-navigation.js';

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


test('cable notebook shows only real local installed segments and uses along-cable rather than straight-line distance',()=>{
 const position=[40,0,2900],haul={mode:'upper',points:[[0,0,3072],[0,0,2950],[0,0,2900],[80,0,2900],[80,100,2900]],head:{base:[80,100,2885]}};const h=caveHaulNavigation(haul,position);assert.ok(h.nearLine);assert.ok(h.along>200&&h.remaining>100);assert.ok(h.segments.length>0&&h.segments.every(pair=>pair.every(p=>Math.abs(Math.hypot(...p)-Math.hypot(...position))<=64)));assert.ok(h.markers.some(m=>m.kind==='head'));assert.ok(h.markers.some(m=>m.kind==='lower'));
 const upper=caveHaulNavigation(haul,[0,0,3072]);assert.equal(upper.markers.length,0,'deep machinery is not a marker on the surface floor');const far=caveHaulNavigation(haul,[1000,0,2900]);assert.equal(far.nearLine,false);assert.equal(caveHaulNavigation({points:[[0,0,1],[0,0,NaN]]},position),null);
});


test('return route shows local strata only, preserves genuine full length and marks vertical transitions',()=>{
 const position=[40,0,2900],trail={surface:[0,0,3072],known:true,points:[[0,0,3072],[80,0,3072],[80,0,3000],[0,0,3000],[0,0,2900],[20,0,2900]]};const before=routeLength(trail,position),local=caveTrailNavigation(trail,position);assert.ok(local.segments.length>0&&local.crossings.some(c=>c.kind==='up'));for(const s of local.segments)for(const p of s)assert.ok(Math.abs(Math.hypot(...p)-Math.hypot(...position))<=36);assert.equal(local.entrance,null);assert.equal(routeLength(trail,position),before);assert.ok(before>300);const surface=caveTrailNavigation(trail,[0,0,3072]);assert.deepEqual(surface.entrance,trail.surface);assert.ok(surface.crossings.some(c=>c.kind==='down'));
});
test('invalid persisted cave entrance fails closed without discarding valid physical breadcrumbs',()=>{
 const raw={surface:[0,0,null],known:true,points:[[0,0,2900],[10,0,2900]]};const result=restoreCaveTrail(raw);assert.equal(result.known,false);assert.equal(result.surface,null);assert.deepEqual(result.points,raw.points);assert.equal(restoreCaveTrail({points:[[NaN,0,0]]}).points.length,0);const legit=restoreCaveTrail({...raw,surface:[0,0,3072]});assert.ok(legit.known);assert.deepEqual(legit.surface,[0,0,3072]);
});

test('next return waypoint follows the recorded order, not a tempting nearby older floor',async()=>{
 const {caveTrailReturnStep}=await import('./volume-cave-navigation.js');const position=[0,0,2900],trail={known:true,points:[[3,0,2900],[0,38,2898],[23,0,2910],[5,0,2900]]};let inspected=[];
 const step=caveTrailReturnStep(trail,position,(a,b)=>{inspected.push(b);return true;});assert.deepEqual(step.point,[23,0,2910]);assert.equal(step.kind,'up');assert.equal(step.status,'visible');assert.equal(step.known,true);assert.equal(inspected.length,1);
 const obstructed=caveTrailReturnStep(trail,position,()=>false);assert.equal(obstructed.status,'check');assert.deepEqual(obstructed.point,step.point,'do not skip a blocked waypoint for a closer but unrelated corridor');
 const unknown=caveTrailReturnStep({...trail,known:false},position,()=>true);assert.equal(unknown.known,false);
 assert.equal(caveTrailReturnStep({known:true,points:[[0,0,3000],[1,0,2900]]},position,()=>true),null,'different stratum is not a local walk target');assert.equal(caveTrailReturnStep({points:[[NaN,0,2900]]},position),null);
});

test('real cave floor backfill invalidates a previously clear body link without losing the notebook',async()=>{
 const {createPlanetVolume,naturalMouth,vadd,vsub,vscale,vnorm,backfillVolumeCave}=await import('../shared/simulation/planet-volume.js');const {raycastVolume}=await import('../shared/simulation/planet-volume-mesh.js');const {caveTrailCanPrune,caveTrailVisibleLink,caveTrailReturnStep}=await import('./volume-cave-navigation.js');
 const world=createPlanetVolume(7),m=naturalMouth(world),a=m.tunnel[2],d=vsub(m.tunnel[3],a),p=vadd(a,vscale(d,.2)),q=vadd(p,vscale(vnorm(d),14));
 const floor=x=>{const hit=raycastVolume(world,x,vscale(vnorm(x),-1),100);assert.ok(hit);return vadd(hit.point,vscale(vnorm(hit.point),1.2));};const from=floor(p),to=floor(q),trail={known:true,points:[to]};
 assert.ok(caveTrailCanPrune(world,from,to));assert.equal(caveTrailReturnStep(trail,from,(a,b)=>caveTrailCanPrune(world,a,b)).status,'visible');
 const fill=backfillVolumeCave(world,vadd(from,vscale(vsub(to,from),.5)),24,999);assert.ok(fill.changed>0);assert.ok(caveTrailVisibleLink(world,from,to),'a visual ray may still pass over the raised floor');assert.equal(caveTrailCanPrune(world,from,to),false,'body does not fit the old straight segment');
 const step=caveTrailReturnStep(trail,from,(a,b)=>caveTrailCanPrune(world,a,b));assert.equal(step.status,'check');assert.deepEqual(step.point,to);assert.deepEqual(trail.points,[to],'historical waypoint remains available');
});


test('notebook heading never reverses when the physical camera looks upward',()=>{
 const actor={frame:{up:[0,0,1]}},base={right:[0,-1,0]};
 const a=planBasis({...base,up:[.5,0,.8]},actor),b=planBasis({...base,up:[-.5,0,.8]},actor);
 assert.deepEqual(a,b);assert.ok(a.up[0]>.99);
});

test('closed physical notebook never flashes during the entry blend; open preference survives both modes',async()=>{
 const {caveNotebookDisplay}=await import('./volume-cave-navigation.js');
 for(const cut of [.1,.2,.3,.45,.6,.9,1]){const display=caveNotebookDisplay({depth:42,cut,covered:cut>.3,physicalMode:true,open:false});assert.equal(display.panel,false);assert.equal(display.notebook,false);if(cut>=.3)assert.equal(display.opener,true);}
 for(const physicalMode of [false,true]){const display=caveNotebookDisplay({depth:60,cut:.6,covered:true,physicalMode,open:true});assert.equal(display.panel,true);assert.equal(display.notebook,true);assert.equal(display.opener,false);}
 assert.equal(caveNotebookDisplay({depth:5,cut:.1,physicalMode:true,open:true}).panel,false);
});
