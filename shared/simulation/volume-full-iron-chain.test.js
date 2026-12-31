import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,addPlayer,setConnected,applyCommand} from './match.js';
import {parseVolumeCommand,reconcileVolumeSurface} from './volume-match.js';
import {parseCommand} from '../protocol/index.js';
import {naturalMouth,starterGeologyBodies,vadd,vscale,vnorm,vsub,vlength,volumeDepth} from './planet-volume.js';
import {createVolumePlayer,volumeCanOccupy} from './planet-volume-player.js';
import {createVolumeHaulRoute,createVolumeHaulCapsule,volumeHaulPosition} from './volume-haul-line.js';
import {advanceVolumeHaulMatch,stepVolumeHaulTrace} from './volume-haul-match.js';
import {unit,supply,tick} from './factory.js';
import {physicalVolumeGridGround,volumePlacementLevel,volumeDistanceToFootprint,volumeUnitCenter,volumeFootprintsOverlap} from './volume-grid.js';
test('complete real geological production: physically cut hematite and graphite, move landing, sort tailings, deliver 30 tagged iron',()=>{
const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'a'),helper=addPlayer(m,'b'),w=m.volumeWorld,mouth=naturalMouth(w),[iron,graphite]=starterGeologyBodies(w);const mk=(...d)=>({...unit(...d),volumeGrid:true});
// Terrain-legal layout scouted against the real seed. Infrastructure only is
// supplied as a fixture; neither ore nor certified automation is granted.
const rawDefs=[['freight',3200,3008,0],['machine',3072,3040,0],['belt',3264,3008,3],['belt',3264,2976,2],['crate',3200,2976,0],['furnace',3104,2976,3],['belt',3104,2944,0],['crate',3136,2944,0],['belt',3232,2912,0],['belt',3264,2912,0],['belt',3296,2912,0],['belt',3328,2912,0],['belt',3360,2912,0],['belt',3392,2912,3],['belt',3392,2880,3],['belt',3392,2848,3],['belt',3392,2816,3],['belt',3392,2784,3],['belt',3392,2752,0],['belt',3200,2912,3],['belt',3200,2880,0],['belt',3232,2880,0],['belt',3264,2880,0],['belt',3296,2880,0],['belt',3328,2880,3],['belt',3328,2848,3],['belt',3328,2816,3],['belt',3328,2784,0],['belt',3360,2784,3],['belt',3360,2752,3],['belt',3360,2720,0],['belt',3392,2720,0],['furnace',3424,2720,1],['belt',3424,2784,0],['belt',3456,2784,1],['crate',3456,2816,0]];
const fixtures=rawDefs.map(x=>mk(...x));for(let i=0;i<fixtures.length;i++){const p=fixtures[i];assert.ok(volumePlacementLevel(w,p),JSON.stringify(rawDefs[i]));assert.ok(!m.units.some(q=>volumeFootprintsOverlap(p,q)),JSON.stringify(rawDefs[i]));m.units.push(p);m.unitsById.set('fixture:'+i,p);}
reconcileVolumeSurface(m,true);supply(m.units);assert.ok(m.units.every(p=>p.powered));const station=fixtures[0],raw=fixtures[4],waste=fixtures[7],out=fixtures.at(-1),furnace=fixtures.at(-4);assert.equal(raw.hematite,0);assert.equal(raw.resonite,0);assert.equal(out.iron,0);
const hBase=[753.490004293992,176.63256165487934,2701.6751316663954],hAxis=[-0.5824386840876059,0.8003444904129717,-0.14217551105552254],gBase=[585.8820069551319,135.28383562151572,2818.41324211491],gAxis=[-0.2924643833999958,0.9561603165210365,0.01490079034319414];
const chest=p=>vadd(p,vscale(vnorm(p),15)),feet=p=>vadd(p,vscale(vnorm(p),-15)),dock=vadd(volumeUnitCenter(w,station,{accurate:true}),vscale(vnorm(volumeUnitCenter(w,station,{accurate:true})),26));
const route=createVolumeHaulRoute(w,[dock,mouth.approach,...mouth.tunnel.slice(0,6),iron.air,chest(hBase)]);assert.ok(route.ok);m.volumeHaul={x:station.x,y:station.y,stationId:'fixture:0',route,routeType:'gallery',capsule:createVolumeHaulCapsule(route),trace:null};
// Preceding manual qualification only; all automation counters start at 0.
Object.assign(m.research.volume,{haulMaterialDelivered:8,deepHematiteReturned:2,deepGraphiteReturned:1,ironProduced:1,ironDelivered:1});const bag={...a.bag};let id=1;const cmd=(type,fields={},player=a)=>{const payload={type,id:id++,...fields},parsed=parseVolumeCommand(payload)??parseCommand(payload);assert.ok(parsed,'ordinary protocol command');return applyCommand(m,player,parsed);};
function pose(p,position,tolerance=1){p.volumeActor=createVolumePlayer(w,{position});assert.ok(vlength(vsub(p.volumeActor.position,position))<tolerance,JSON.stringify({want:position,actual:p.volumeActor.position}));p.volumeActor.grounded=true;p.zone=volumeDepth(w,p.volumeActor.position)<30?'surface':'volume';}
pose(a,hBase);assert.equal(cmd('volume-haul',{action:'install-head',direction:hAxis}).error,null);const startStock=a.stock.drill;
function step(dt=100){m.time+=dt;advanceVolumeHaulMatch(m,dt);tick(m.units,dt,[],m);}
let steps=0;function run(predicate,max=30000){for(let i=0;i<max;i++){if(predicate())return i;step();steps++;}throw Error('timeout '+JSON.stringify({stage:m.research.volume,raw:{h:raw.hematite,g:raw.resonite,stone:raw.stone},out:out.iron,waste:waste.stone,head:m.volumeHaul.head?.reason,capsule:m.volumeHaul.capsule.mode}));}
run(()=>m.research.volume.autoHauled>=8&&m.research.volume.autoHematiteDelivered>=2);console.log('actual early qualification',m.research.volume.autoHauled,m.research.volume.autoHematiteDelivered);
// Craft/placement gate is exercised by real commands using a standard co-op
// player. Fixture only relocates this test actor onto nearby legal ground.
for(const [x,y,dir,filter] of [[3200,2944,3,'hematite'],[3232,2944,3,'resonite'],[3168,2976,2,'stone']]){const p=mk('feeder',x,y,dir);let pos=null;for(const [dx,dy] of [[16,-48],[16,-80],[80,16],[-48,16],[-48,-48],[80,-48]]){const q=physicalVolumeGridGround(w,x+dx,y+dy,{accurate:true});if(!q)continue;const at=vadd(q,vscale(vnorm(q),4));if(volumeCanOccupy(w,at)&&volumeDistanceToFootprint(at,p,w.radius)>16&&vlength(vsub(at,volumeUnitCenter(w,p)))<150){pos=at;break;}}
 assert.ok(pos,`near feeder ${x} ${y}`);pose(helper,pos,12);reconcileVolumeSurface(m,true);assert.equal(cmd('build',{kind:'feeder',x,y,dir,portLane:0},helper).error,null);const [uid,u]=[...m.unitsById].find(([,q])=>q.kind==='feeder'&&q.x===x&&q.y===y);assert.equal(cmd('filter',{unitId:uid,resource:filter},helper).error,null);assert.equal(u.filter,filter);}
setConnected(helper,false);supply(m.units);assert.ok(m.units.every(p=>p.powered));
run(()=>m.research.volume.autoHematiteDelivered>=60);console.log('actual hematite complete',JSON.stringify({steps,ore:m.research.volume.autoHematiteDelivered,stone:waste.stone,raw:raw.hematite,worldEdits:w.edits.size}));
assert.equal(cmd('volume-haul',{action:'head-toggle'}).error,null);run(()=>m.volumeHaul.capsule.mode==='upper'&&Object.values(m.volumeHaul.capsule.cargo).every(n=>!n)&&Object.values(m.volumeHaul.head.buffer).every(n=>!n));assert.equal(cmd('volume-haul',{action:'head-remove'}).error,null);assert.equal(a.stock.drill,startStock+1);
// Physically move the lower terminal along the already certified route.
assert.equal(cmd('volume-haul',{action:'begin-retarget'}).error,null);let closest=null;const target=chest(gBase);for(let d=0;d<=route.length;d+=3){const p=volumeHaulPosition(route,d),r=vlength(vsub(target,p));if(!closest||r<closest.r)closest={d,r,p};}
for(let d=route.length-3;d>=closest.d;d-=3){a.volumeActor.position=feet(volumeHaulPosition(route,d));stepVolumeHaulTrace(m,a);assert.equal(m.volumeHaul.trace.blocked,null);}
const last=[...m.volumeHaul.trace.last],segments=Math.ceil(vlength(vsub(target,last))/3);for(let i=1;i<=segments;i++){a.volumeActor.position=feet(vadd(last,vscale(vsub(target,last),i/segments)));stepVolumeHaulTrace(m,a);assert.equal(m.volumeHaul.trace.blocked,null);}
pose(a,gBase);assert.equal(cmd('volume-haul',{action:'finish'}).error,null);assert.equal(cmd('volume-haul',{action:'install-head',direction:gAxis}).error,null);assert.equal(a.stock.drill,startStock);
run(()=>m.research.volume.autoGraphiteDelivered>=30&&out.iron>=30&&m.research.volume.autoIronDelivered>=30,45000);console.log('Geological chain certification',JSON.stringify({steps,time:m.time,edits:w.edits.size,hematite:m.research.volume.autoHematiteDelivered,graphite:m.research.volume.autoGraphiteDelivered,iron:out.iron,verifiedIron:m.research.volume.autoIronDelivered,stoneWaste:waste.stone,rawTailings:raw.stone,routeLength:m.volumeHaul.route.length}));assert.deepEqual(a.bag,bag);assert.equal(m.powerOverride,false);assert.ok(w.edits.size>80);

assert.equal(m.research.volume.autoHematiteDelivered,60);assert.equal(m.research.volume.autoGraphiteDelivered,30);assert.equal(m.research.volume.autoIronDelivered,30);assert.ok(waste.stone>50);assert.ok(raw.stone<8);
});
