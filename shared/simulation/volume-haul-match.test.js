import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,addPlayer,applyCommand,stepMatch} from './match.js';
import {parseVolumeCommand,serializeVolumeMatch} from './volume-match.js';
import {naturalMouth,starterGeologyBodies,vadd,vscale,vnorm,vlength,vsub,volumeDepth} from './planet-volume.js';
import {createVolumeHaulRoute,volumeHaulPosition} from './volume-haul-line.js';
import {stepVolumeHaulTrace,advanceVolumeHaulMatch} from './volume-haul-match.js';
import {supply,tick} from './factory.js';
import {projectMatch} from '../protocol/match-state.js';
import {readSnapshot} from '../protocol/index.js';
const setup=()=>{const match=createMatch(0,7,{volume:true}),a=addPlayer(match,'a'),b=addPlayer(match,'b'),world=match.volumeWorld,m=naturalMouth(world),iron=starterGeologyBodies(world)[0],route=createVolumeHaulRoute(world,[m.approach,...m.tunnel.slice(0,6),iron.air]);return {match,a,b,world,route};};
const actorAt=(a,point,w)=>{a.volumeActor.position=vadd(point,vscale(vnorm(point),-15));a.zone=volumeDepth(w,a.volumeActor.position)<30?'surface':'volume';};
const command=(m,p,id,action,fields={})=>applyCommand(m,p,parseVolumeCommand({type:'volume-haul',id,action,...fields}));
const build=(m,a,kind,x,y,dir=0)=>applyCommand(m,a,{type:'build',kind,x,y,dir,portLane:0});
const unlock=m=>Object.assign(m.research.volume,{deepHematiteReturned:2,deepGraphiteReturned:1,ironProduced:1,ironDelivered:1});

test('first-mine qualification gates station, trace belongs to walking actor and two peers share one capsule',()=>{
 const {match:m,a,b,route,world}=setup();actorAt(a,route.upper,world);
 assert.equal(build(m,a,'freight',3136,2944).error,'haul-unavailable');unlock(m);
 assert.equal(build(m,a,'freight',3136,2944).error,null);const [id,station]=[...m.unitsById].find(([,u])=>u.kind==='freight');
 assert.equal(build(m,a,'freight',3104,2944).error,'haul-unavailable');
 assert.equal(command(m,a,1,'begin',{stationId:id}).error,null);assert.equal(command(m,b,1,'finish').error,'haul-owner');
 for(let d=5;d<route.length;d+=5){actorAt(a,volumeHaulPosition(route,d),world);stepVolumeHaulTrace(m,a);}
 actorAt(a,route.lower,world);stepVolumeHaulTrace(m,a);assert.equal(command(m,a,2,'finish').error,null);
 assert.ok(m.volumeHaul.route.length>500);assert.equal(command(m,a,3,'call').error,null,'summon empty basket from lower endpoint');
 advanceVolumeHaulMatch(m,10000);assert.equal(m.volumeHaul.capsule.distance,0,'unpowered station cannot move cargo');
 station.powered=true;advanceVolumeHaulMatch(m,30000);assert.equal(m.volumeHaul.capsule.mode,'lower');
 a.bag.hematite=6;b.bag.hematite=9;assert.equal(command(m,b,2,'load',{resource:'hematite',quantity:6}).moved,0);assert.equal(b.bag.hematite,9);
 assert.equal(command(m,a,4,'load',{resource:'hematite',quantity:6}).moved,6);assert.equal(a.bag.hematite,0);
 assert.equal(command(m,a,5,'send').error,null);advanceVolumeHaulMatch(m,1000);assert.equal(m.volumeHaul.capsule.mode,'up');assert.ok(m.volumeHaul.capsule.distance<m.volumeHaul.route.length);
 const saved=JSON.parse(JSON.stringify(serializeVolumeMatch(m))),loaded=createMatch(0,7,{volume:true,raw:saved});addPlayer(loaded,'a');
 assert.equal(loaded.volumeHaul.capsule.distance,m.volumeHaul.capsule.distance);assert.deepEqual(loaded.volumeHaul.capsule.cargo,{hematite:6});
 const dest=[...loaded.unitsById.values()].find(u=>u.kind==='freight');dest.powered=true;advanceVolumeHaulMatch(loaded,30000);assert.equal(dest.hematite,6);assert.equal(loaded.volumeHaul.capsule.mode,'upper');assert.equal(loaded.volumeHaul.capsule.cargo.hematite,0);advanceVolumeHaulMatch(loaded,30000);assert.equal(dest.hematite,6);
 const snap=readSnapshot(projectMatch(loaded),'a');assert.ok(snap.volumeHaul.points.length>10);assert.equal(snap.volumeHaul.upperBuffer.hematite,6);assert.equal(snap.volumeHaul.mode,'upper');
});
test('fabricated path and invalid material are rejected, active cable cannot be silently dismantled',()=>{
 const {match:m,a,world,route}=setup();unlock(m);actorAt(a,route.upper,world);assert.equal(build(m,a,'freight',3136,2944).error,null);const [id]=[...m.unitsById].find(([,u])=>u.kind==='freight');
 assert.equal(parseVolumeCommand({type:'volume-haul',id:1,action:'load',resource:'iron',quantity:1}),null);assert.equal(parseVolumeCommand({type:'volume-haul',id:1,action:'load',resource:'hematite',quantity:9}),null);
 assert.equal(command(m,a,1,'begin',{stationId:id,points:route.points}).error,null);assert.equal(applyCommand(m,a,{type:'demolish',unitId:id}).error,'haul-busy');
 actorAt(a,route.lower,world);assert.equal(command(m,a,2,'finish').error,'haul-blocked');assert.equal(m.volumeHaul.route,null);
 assert.equal(command(m,a,3,'cancel').error,null);assert.equal(m.volumeHaul,null);
});

test('engineered radial shaft is physically excavated by normal mining commands and sends its actual ore into the surface factory',async()=>{
 const {createVolumePlayer}=await import('./planet-volume-player.js');
 const {planetSurfaceRadius}=await import('./planet-volume.js');
 const {volumePlacementLevel,volumeUnitCenter}=await import('./volume-grid.js');
 const {createVolumeHaulShaftRoute}=await import('./volume-haul-line.js');
 const {match:m,a,world,route:gallery}=setup();unlock(m);
 // The fixture only puts the actor on the remote surface exploration site;
 // from this point every metre, voxel, bag and shipment is ordinary authority.
 const n=vnorm(starterGeologyBodies(world)[0].air);a.volumeActor=createVolumePlayer(world,{position:vscale(n,planetSurfaceRadius(world,n)+4)});a.zone='surface';
 for(const [kind,x,y,dir] of [['freight',3200,2176,0],['machine',3072,2176,0],['belt',3264,2176,0],['crate',3296,2176,0]])assert.equal(build(m,a,kind,x,y,dir).error,null);
 const [id,station]=[...m.unitsById].find(([,u])=>u.kind==='freight');const center=volumeUnitCenter(world,station,{accurate:true}),dock=vadd(center,vscale(vnorm(center),26));
 assert.equal(createVolumeHaulShaftRoute(world,dock,starterGeologyBodies(world)[0].air).reason,'rock-in-cable-path');
 let seq=1;assert.equal(command(m,a,seq++,'begin',{stationId:id}).error,null);let stopped=false,settled=false;
 for(let i=0;i<1200;i++){
  if(!stopped&&!a.volumeMine&&i%6===0)applyCommand(m,a,parseVolumeCommand({type:'volume-mine',id:seq++,direction:vscale(n,-1)}));stepMatch(m,50);
  if(!stopped&&volumeDepth(world,a.volumeActor.position)>=180){stopped=true;applyCommand(m,a,parseVolumeCommand({type:'volume-mine-stop',id:seq++}));}
  if(stopped&&a.volumeActor.grounded){settled=true;break;}
 }
 assert.ok(settled&&world.edits.size>50&&a.health>0);assert.ok(a.bag.hematite>=8,'ore came from the actual cut');assert.ok(volumePlacementLevel(world,station),'shaft did not cut the station support');
 assert.equal(command(m,a,seq++,'finish-shaft').error,null);assert.equal(m.volumeHaul.routeType,'shaft');assert.ok(m.volumeHaul.route.length<gallery.length*.55,'engineered shaft is substantially shorter than the natural gallery');
 assert.equal(command(m,a,seq++,'call').error,null);for(let i=0;i<800&&m.volumeHaul.capsule.mode!=='lower';i++)stepMatch(m,50);assert.equal(m.volumeHaul.capsule.mode,'lower');
 const before=a.bag.hematite;assert.equal(command(m,a,seq++,'load',{resource:'hematite',quantity:8}).moved,8);assert.equal(a.bag.hematite,before-8);assert.equal(command(m,a,seq++,'send').error,null);
 const destination=m.units.find(p=>p.kind==='crate'&&p.x===3296);for(let i=0;i<800&&destination.hematite<8;i++)stepMatch(m,50);assert.equal(destination.hematite,8);assert.equal(m.research.volume.haulMaterialDelivered,8);assert.equal(m.volumeHaul.capsule.mode,'upper');assert.ok(volumeDepth(world,a.volumeActor.position)>180&&a.health>0);assert.equal(a.bag.hematite,before-8);assert.equal(m.powerOverride,false);
 const saved=JSON.parse(JSON.stringify(serializeVolumeMatch(m))),loaded=createMatch(0,7,{volume:true,raw:saved});assert.equal(loaded.volumeHaul.routeType,'shaft');assert.equal(loaded.volumeHaul.route.length,m.volumeHaul.route.length);
});
