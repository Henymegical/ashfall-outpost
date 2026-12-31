import test from 'node:test';import assert from 'node:assert/strict';
import {createMatch,addPlayer,applyCommand} from './match.js';
import {parseVolumeCommand,serializeVolumeMatch} from './volume-match.js';
import {createPlanetVolume,naturalMouth,starterGeologyBodies,vadd,vscale,vnorm,vsub,vlength,volumeDepth} from './planet-volume.js';
import {createVolumeHaulRoute,createVolumeHaulCapsule,volumeHaulPosition} from './volume-haul-line.js';
import {stepVolumeHaulTrace,advanceVolumeHaulMatch,projectVolumeHaul} from './volume-haul-match.js';
import {createVolumePlayer,stepVolumePlayer} from './planet-volume-player.js';
import {createUndergroundHead} from './volume-underground-head.js';
import {planetTangentBasis} from './planet-camera.js';
import {unit,supply,tick} from './factory.js';
import {volumePlacementLevel} from './volume-grid.js';

const feet=p=>vadd(p,vscale(vnorm(p),-15));
function placeAt(a,p,w){a.volumeActor.position=feet(p);a.volumeActor.grounded=true;a.zone=volumeDepth(w,a.volumeActor.position)<30?'surface':'volume';}
function setup(){
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'a'),b=addPlayer(m,'b'),w=m.volumeWorld,mouth=naturalMouth(w),[iron,graphite]=starterGeologyBodies(w),route=createVolumeHaulRoute(w,[mouth.approach,...mouth.tunnel.slice(0,6),iron.air]);assert.ok(route.ok);
 // Fixture only for already-earned qualification and initial infrastructure.
 // The route, every transferred voxel and every resulting shipment are real.
 const defs=[['freight',3200,3008,0],['machine',3072,3040,0],['belt',3264,3008,3],['belt',3264,2976,2],['crate',3200,2976,0]],units=defs.map(d=>({...unit(...d),volumeGrid:true}));
 for(let i=0;i<units.length;i++){assert.ok(volumePlacementLevel(w,units[i]));m.units.push(units[i]);m.unitsById.set('retarget:'+i,units[i]);}
 const [station,,,,warehouse]=units;supply(m.units);assert.ok(station.powered);
 m.volumeHaul={x:station.x,y:station.y,stationId:'retarget:0',route,routeType:'gallery',capsule:createVolumeHaulCapsule(route),trace:null};
 Object.assign(m.research.volume,{haulMaterialDelivered:8,autoHauled:8,autoHematiteDelivered:2});placeAt(a,route.lower,w);
 return {m,a,b,w,route,graphite,station,warehouse};
}
const cmd=(m,a,id,action,fields={})=>applyCommand(m,a,parseVolumeCommand({type:'volume-haul',id,action,...fields}));

function traceToGraphite(m,a,route,graphite){
 const w=m.volumeWorld,actor=createVolumePlayer(w,{position:graphite.air});for(let i=0;i<150&&!actor.grounded;i++)stepVolumePlayer(w,actor,{x:0,y:0,yaw:0},50);assert.ok(actor.grounded);
 const gp=vadd(actor.position,vscale(vnorm(actor.position),15));let best=null;
 for(let d=0;d<=route.length;d+=3){const p=volumeHaulPosition(route,d),r=vlength(vsub(p,gp));if(!best||r<best.r)best={d,p,r};}
 // Trace continuous positions over the physical old gallery and a distinct
 // checked chord. No accepted command contains client-controlled waypoints.
 for(let d=route.length-3;d>=best.d;d-=3){placeAt(a,volumeHaulPosition(route,d),w);stepVolumeHaulTrace(m,a);assert.equal(m.volumeHaul.trace.blocked,null);}
 const last=[...m.volumeHaul.trace.last],n=Math.ceil(vlength(vsub(gp,last))/3);for(let i=1;i<=n;i++){placeAt(a,vadd(last,vscale(vsub(gp,last),i/n)),w);stepVolumeHaulTrace(m,a);assert.equal(m.volumeHaul.trace.blocked,null);}
 a.volumeActor=actor;a.zone='volume';stepVolumeHaulTrace(m,a);return actor;
}

test('safe cable relocation is gated, exclusive, restart-safe, cancellable and cannot move a loaded basket',()=>{
 const {m,a,b,w,route,graphite,station}=setup();m.research.volume.autoHauled=7;assert.equal(cmd(m,a,1,'begin-retarget').error,'haul-retarget-unavailable');m.research.volume.autoHauled=8;
 m.volumeHaul.capsule.cargo={hematite:1};m.volumeHaul.capsule.autoCargo={hematite:1};assert.equal(cmd(m,a,2,'begin-retarget').error,'haul-retarget-busy');m.volumeHaul.capsule.cargo={};m.volumeHaul.capsule.autoCargo={};
 station.hematite=3;station.volumeAutoWitness={hematite:2};const original=[...route.lower];assert.equal(cmd(m,a,3,'begin-retarget').error,null);assert.equal(cmd(m,b,1,'cancel').error,'haul-owner');assert.equal(cmd(m,b,2,'call').error,'haul-owner');
 const snap=projectVolumeHaul(m);assert.equal(snap.mode,'trace');assert.equal(snap.relocating,true);assert.equal(m.volumeHaul.route,route);advanceVolumeHaulMatch(m,10000);assert.equal(m.volumeHaul.capsule.mode,'upper');assert.equal(station.hematite,3);
 for(let d=route.length-4;d>=route.length-72;d-=4){placeAt(a,volumeHaulPosition(route,d),w);stepVolumeHaulTrace(m,a);assert.equal(m.volumeHaul.trace.blocked,null);}
 const saved=JSON.parse(JSON.stringify(serializeVolumeMatch(m))),loaded=createMatch(0,7,{volume:true,raw:saved}),pa=addPlayer(loaded,'a');assert.ok(loaded.volumeHaul.relocating);assert.deepEqual(loaded.volumeHaul.route.lower,original);assert.deepEqual(loaded.volumeHaul.trace.last,m.volumeHaul.trace.last);assert.equal(cmd(loaded,pa,1,'cancel').error,null);assert.equal(loaded.volumeHaul.relocating,false);assert.deepEqual(loaded.volumeHaul.route.lower,original);assert.equal(loaded.units.find(p=>p.kind==='freight').hematite,3);assert.equal(loaded.units.find(p=>p.kind==='freight').volumeAutoWitness.hematite,2);
 const invalid=JSON.parse(JSON.stringify(saved));invalid.haul.trace.points[0]=[0,0,0];const rejected=createMatch(0,7,{volume:true,raw:invalid});assert.equal(rejected.volumeHaul.trace,null);assert.deepEqual(rejected.volumeHaul.route.lower,original);
 assert.equal(cmd(m,a,4,'cancel').error,null);placeAt(a,route.lower,w);assert.equal(cmd(m,a,5,'begin-retarget').error,null);placeAt(a,graphite.air,w);assert.equal(cmd(m,a,6,'finish').error,'haul-blocked');assert.equal(m.volumeHaul.trace.blocked,'discontinuous-player-path');assert.deepEqual(m.volumeHaul.route.lower,original);
});

test('a re-routed actual graphite landing installs a real supported head and sends its newly cut graphite through the same cable and belts',()=>{
 const {m,a,w,route,graphite,station,warehouse}=setup();const bag={...a.bag};assert.equal(cmd(m,a,1,'begin-retarget').error,null);const actor=traceToGraphite(m,a,route,graphite);
 assert.equal(cmd(m,a,2,'finish').error,null);const newRoute=m.volumeHaul.route;assert.ok(newRoute.length<route.length-80);assert.ok(vlength(vsub(newRoute.lower,route.lower))>100);assert.equal(m.volumeHaul.capsule.mode,'upper');assert.equal(m.volumeHaul.relocating,false);
 const frame=planetTangentBasis(actor.position),choices=[];for(let i=0;i<24;i++)for(const slope of [-.5,-.25,0,.25,.5]){const angle=i*Math.PI/12,direction=vnorm(vadd(vadd(vscale(frame.forward,Math.cos(angle)),vscale(frame.right,Math.sin(angle))),vscale(frame.up,slope))),h=createUndergroundHead(w,actor.position,direction);if(h.ok&&h.material==='resonite')choices.push(direction);}assert.ok(choices.length,'real graphite wall reached');
 const before=a.stock.drill;assert.equal(cmd(m,a,3,'install-head',{direction:choices[Math.min(3,choices.length-1)]}).error,null);assert.equal(a.stock.drill,before-1);const originalBase=[...m.volumeHaul.head.base];
 for(let i=0;i<10000&&warehouse.resonite<8;i++){advanceVolumeHaulMatch(m,100);tick(m.units,100,[],m);}
 assert.ok(warehouse.resonite>=8,'actually mined graphite must arrive in the warehouse');assert.ok(m.research.volume.autoGraphiteDelivered>=8);assert.ok(w.edits.size>0);assert.deepEqual(a.bag,bag);assert.deepEqual(m.volumeHaul.head.base,originalBase);assert.ok(warehouse.volumeAutoWitness.resonite>=8);assert.equal(m.powerOverride,false);
});
