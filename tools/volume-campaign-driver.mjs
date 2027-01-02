import {VOLUME_HAUL_RAW,VOLUME_HAUL_CAPACITY} from '../shared/simulation/volume-haul-line.js';
import {unit,outputCell,feederConnection,volumeOutputRouteDetails,volumeCargoRouteTerminal} from '../shared/simulation/factory.js';
import {volumeBuildSuggestionCells} from '../src/volume-placement-suggestion.js';
import {volumePowerPlan,volumePowerInRange} from '../shared/simulation/volume-power.js';
import {volumeHaulFactoryGuidance} from '../src/volume-haul-guidance.js';
import {volumeTerraformGuard} from '../shared/simulation/volume-leveling.js';
import {createUndergroundHead,undergroundHeadTarget} from '../shared/simulation/volume-underground-head.js';
// Continue a genuine solo save using the same fixed-tick authoritative
// commands as the worker/server. No invented stock, materials, evidence,
// teleport, test power or direct changes to simulation state.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';
import {createMatch,addPlayer,applyCommand,stepMatch} from '../shared/simulation/match.js';
import {parseCommand} from '../shared/protocol/index.js';
import {parseVolumeCommand,serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {vlength,vsub,vscale,vadd,vdot,vnorm,volumeDepth,starterGeologyBodies,volumeIceDistrict,planetSurfaceRadius,manualVolumeDigPlan,VOLUME_DIG_REACH,volumeGeology,sampleVolumeDensity,sampleVolumeDensityAfterCut,volumeBrushSurfaceRadius} from '../shared/simulation/planet-volume.js';
import {physicalVolumeGridGround,radialToVolumeGrid,volumePlacementLevel,volumeFootprintsOverlap,volumeUnitCenter,volumeDistanceToFootprint,createVolumeFootprintIndex,volumeFootprintCells,volumeGridNeighbor,validVolumeFootprint,gridFaceAt,canonicalVolumeCell} from '../shared/simulation/volume-grid.js';
import {VOLUME_MISSION_STAGES} from '../shared/simulation/volume-mission-yard.js';
import {volumeProgrammeStages} from '../shared/simulation/volume-programme.js';
import {volumeCopperSurvey} from '../shared/simulation/volume-copper-survey.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {lineClearVolume} from '../shared/simulation/volume-combat.js';
import {volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
const [source,dest,stage='return-surface']=process.argv.slice(2);if(!source||!dest)throw Error('Use actual checkpoint input and separate output path');
const raw=JSON.parse(await readFile(source,'utf8'));assert.equal(raw.version,2);assert.ok(!raw.powerOverride,'ordinary save only');
const match=createMatch(0,raw.seed,{volume:true,raw}),player=addPlayer(match,'local'),world=match.volumeWorld,actor=player.volumeActor;
let seq=player.volumeMove.seq,id=Math.max(0,player.volumeLastAction)+1,ticks=0,lastShot=-Infinity;
const report=()=>({time:match.time,phase:match.phase,core:match.coreHealth,health:player.health,position:actor.position,depth:volumeDepth(world,actor.position),grid:radialToVolumeGrid(actor.position),bag:player.bag,programme:{iron:match.research.volume.ironDelivered,haul:match.research.volume.haulMaterialDelivered,auto:match.research.volume.autoHauled,autoHematite:match.research.volume.autoHematiteDelivered,autoGraphite:match.research.volume.autoGraphiteDelivered,autoIron:match.research.volume.autoIronDelivered}});
const command=(type,fields={})=>{const data={type,id:id++,...fields},parsed=parseVolumeCommand(data)??parseCommand(data);assert.ok(parsed,'real command '+type);return applyCommand(match,player,parsed);};
function defend(){if(match.time-lastShot<450)return;const here=vadd(actor.position,vscale(actor.frame.up,13));const enemy=[...match.volumeCombat.enemies.values()].filter(e=>e.health>0&&(e.raid||['chase','windup','attack','charge','pursuit'].includes(e.phase))&&e.kind!=='lamellid').map(e=>({e,at:vadd(e.actor.position,vscale(e.actor.frame.up,9)),d:vlength(vsub(e.actor.position,actor.position))})).filter(e=>e.d<110&&lineClearVolume(world,here,e.at)).sort((a,b)=>a.d-b.d)[0];if(enemy){const r=command('volume-fire',{direction:vnorm(vsub(enemy.at,here))});if(!r.error)lastShot=match.time;}}
function tick(move={x:0,y:0,yaw:0,jump:false}){if(player.health<=65&&player.bag.medgel>0)command('medgel-use');defend();const prior=[...actor.position];const result=applyCommand(match,player,parseVolumeCommand({type:'volume-move',seq:++seq,...move}));assert.equal(result.error,null);stepMatch(match,50);ticks++;if(match.phase==='lost')throw Error('base genuinely lost '+JSON.stringify(report()));if(vlength(vsub(actor.position,prior))>150)throw Error('actor teleported/died during ordinary traversal '+JSON.stringify(report()));if(player.health<18)throw Error('unsafe health; halt and recover '+JSON.stringify(report()));}
function walk(goal,tol=12){let stalled=0;for(let i=0;i<420;i++){const d=vsub(goal,actor.position),flat=vsub(d,vscale(actor.frame.up,vdot(d,actor.frame.up))),distance=vlength(flat);if(distance<tol){tick();return true;}if(distance<.01)return false;const dir=vnorm(flat),yaw=Math.atan2(-vdot(dir,actor.frame.right),vdot(dir,actor.frame.forward));const before=[...actor.position],offset=stalled>=14?(Math.floor(stalled/10)%2?1:-1)*.52:0,jump=actor.grounded&&stalled>=9&&stalled%10===9;tick({x:0,y:1,yaw:yaw+offset,jump});if(vlength(vsub(actor.position,before))<1)stalled++;else stalled=Math.max(0,stalled-1);if(stalled>50)break;}return false;}
function segment(from,to,tol=12){const n=Math.max(1,Math.ceil(vlength(vsub(to,from))/30));for(let i=1;i<=n;i++){const goal=vadd(from,vscale(vsub(to,from),i/n));assert.ok(walk(goal,tol),'physical path blocked '+JSON.stringify({goal,...report()}));}}
const grid=(x,y)=>physicalVolumeGridGround(world,x,y,{accurate:true});
// Local physical worksite route for the QA driver. Surface samples and
// occupied footprints only propose waypoints; every step still goes through
// the authoritative movement and combat clock.
function worksiteWalk(tx,ty){
 const size=16,blocked=new Set(),cache=new Map(),key=(x,y)=>x+','+y,goal=[Math.round(tx/size)*size,Math.round(ty/size)*size],offsets=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
 const point=(x,y)=>{const k=key(x,y);if(cache.has(k))return cache.get(k);const q=grid(x,y);cache.set(k,q);return q;};
 const occupied=(x,y)=>match.props.some(u=>u.hp>0&&!['belt','deposit'].includes(u.kind)&&Math.hypot(Math.max(u.x-x,0,x-u.x-u.w),Math.max(u.y-y,0,y-u.y-u.h))<15);
 for(let attempt=0;attempt<18;attempt++){
  const here=radialToVolumeGrid(actor.position),start=[Math.round(here.x/size)*size,Math.round(here.y/size)*size],h=(x,y)=>Math.hypot(x-goal[0],y-goal[1]);const open=[{x:start[0],y:start[1],g:0,f:h(...start),path:[]}],best=new Map([[key(...start),0]]);let route=null;
  for(let n=0;open.length&&n<18000;n++){
   open.sort((a,b)=>a.f-b.f);const v=open.shift(),k=key(v.x,v.y);if(v.g!==best.get(k))continue;if(h(v.x,v.y)<size+1){route=v.path;break;}
   const at=point(v.x,v.y);for(const [dx,dy] of offsets){const x=v.x+dx*size,y=v.y+dy*size,nk=key(x,y);if(x<Math.min(start[0],goal[0])-240||x>Math.max(start[0],goal[0])+240||y<Math.min(start[1],goal[1])-240||y>Math.max(start[1],goal[1])+240||blocked.has(nk)||occupied(x,y))continue;const q=point(x,y),d=vlength(vsub(q,at)),rise=Math.abs(vlength(q)-vlength(at));if(rise>size*.70||d>size*2.2)continue;const g=v.g+d+rise*2;if(g>=(best.get(nk)??Infinity))continue;best.set(nk,g);open.push({x,y,g,f:g+h(x,y),path:[...v.path,[x,y]]});}
  }
  if(!route)break;
  let failed=false;for(const [x,y] of route){if(walk(point(x,y),10)){if(volumeDepth(world,actor.position)>40)throw Error('surface worksite route entered cave');continue;}for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)blocked.add(key(x+dx*size,y+dy*size));failed=true;console.log('WORKSITE_REPLAN',JSON.stringify({x,y,at:radialToVolumeGrid(actor.position),tx,ty}));break;}
  if(!failed&&walk(grid(tx,ty),18))return true;
 }
 return false;
}
const unitAt=(kind,x,y)=>match.units.find(u=>u.kind===kind&&u.x===x&&u.y===y);
function actualHaulStore(){const h=match.volumeHaul,station=h&&unitAt('freight',h.x,h.y);if(!station)return null;const index=createVolumeFootprintIndex(match.units),seen=new Set();let current=station;for(let i=0;i<32&&!seen.has(current);i++){seen.add(current);const next=index.at(outputCell(current),p=>p.hp!==0&&p!==current);if(!next)return null;if(next.kind==='crate')return next;if(next.kind!=='belt')return null;current=next;}return null;}

const build=(kind,x,y,dir=0)=>{const r=command('build',{kind,x,y,dir,portLane:0});assert.equal(r.error,null,JSON.stringify({kind,x,y,r,...report()}));const p=unitAt(kind,x,y);assert.ok(p);return p;};
const unitId=p=>[...match.unitsById].find(([,u])=>u===p)?.[0];
const transfer=(p,resource,direction,quantity)=>command('transfer',{unitId:unitId(p),resource,direction,quantity});
function waitFor(pred,max=3000,label='physical process'){for(let i=0;i<max;i++){if(pred())return;tick();}throw Error('timed out '+label+' '+JSON.stringify(report()));}

async function save(){await mkdir(dirname(dest),{recursive:true});await writeFile(dest,JSON.stringify(serializeVolumeMatch(match)));}
console.log('CAMPAIGN_DRIVER_START',JSON.stringify({stage,...report()}));
if(stage==='fresh-first-mine'||stage==='fresh-first-mine-survey'){
 // A new campaign from the real spawn, not a prepared inventory or actor.
 assert.equal(match.research.volume.handMined,0);assert.equal(match.research.volume.ironDelivered,0);assert.ok(volumeDepth(world,actor.position)<25);
 const mouth=world.mouth,[iron,graphite]=starterGeologyBodies(world);assert.ok(iron&&graphite);
 const route=goal=>{const from=[...actor.position],steps=Math.max(1,Math.ceil(vlength(vsub(goal,from))/42));for(let i=1;i<=steps;i++){const q=vadd(from,vscale(vsub(goal,from),i/steps));assert.ok(walk(q,20),'fresh first mine route blocked '+JSON.stringify({goal:q,...report()}));}};
 const seek=body=>{const head=vadd(actor.position,vscale(actor.frame.up,16)),choices=[];for(const dx of [0,-12,12,-24,24])for(const dy of [0,-12,12])for(const dz of [0,-12,12]){const goal=vadd(body.contact,vadd(vadd(vscale(actor.frame.right,dx),vscale(actor.frame.forward,dy)),vscale(actor.frame.up,dz))),direction=vnorm(vsub(goal,head)),hit=raycastVolume(world,head,direction,VOLUME_DIG_REACH);if(!hit||hit.material!==body.material)continue;const plan=manualVolumeDigPlan(world,hit);if(vlength(vsub(plan.center,actor.position))>VOLUME_DIG_REACH)continue;choices.push({direction,d:vlength(vsub(hit.point,body.contact))});}return choices.sort((a,b)=>a.d-b.d)[0];};
 const collect=(body,qty)=>{const before=player.bag[body.material]??0;for(let i=0;i<8&&(player.bag[body.material]??0)<before+qty;i++){const h=seek(body);assert.ok(h,'actual reachable '+body.material+' body');const count=player.bag[body.material]??0;assert.equal(command('volume-mine',{direction:h.direction}).error,null);for(let t=0;t<45&&(player.bag[body.material]??0)===count&&player.volumeMine;t++)tick();assert.equal(command('volume-mine-stop').error,null);console.log('FRESH_CUT',JSON.stringify({material:body.material,count:player.bag[body.material],depth:volumeDepth(world,actor.position)}));}assert.ok((player.bag[body.material]??0)>=before+qty,'actual mined '+body.material);};
 assert.ok(walk(mouth.approach,24),'reach natural cave entrance');for(const q of mouth.tunnel.slice(1,4))route(q);route(graphite.air);collect(graphite,1);for(const q of mouth.tunnel.slice(4,6))route(q);route(iron.air);collect(iron,2);assert.ok(volumeDepth(world,actor.position)>180);console.log('FRESH_MINE_CARRIED',JSON.stringify(report()));
 for(const q of [...mouth.tunnel.slice(1,6).reverse(),mouth.approach])route(q);assert.ok(volumeDepth(world,actor.position)<25);assert.ok(match.research.volume.deepHematiteReturned>=2&&match.research.volume.deepGraphiteReturned>=1,'real returned resources');
 if(stage==='fresh-first-mine-survey')console.log('FRESH_SEED_SURVEY_PASS',JSON.stringify(report()));else{
 assert.ok(walk(grid(3184,3088),10));const furnace=build('furnace',3104,2976);build('belt',3168,2976);const output=build('crate',3200,2976);build('machine',3072,3040);
 assert.equal(transfer(furnace,'hematite','deposit',2).moved,2);assert.equal(transfer(furnace,'resonite','deposit',1).moved,1);waitFor(()=>output.iron>=1&&match.research.volume.ironDelivered>=1,1600,'first real iron delivered by belt');assert.ok(!match.powerOverride);console.log('FRESH_FIRST_MINE_PASS',JSON.stringify(report()));}
}else if(stage==='fresh-haul'){
 assert.ok(match.research.volume.ironDelivered>=1&&volumeDepth(world,actor.position)<25&&player.bag.hematite>=8);const mouth=world.mouth,[iron]=starterGeologyBodies(world),around=[[3312,2920],[3312,3040],[3290,3040]];
 for(const [x,y] of [[3296,3088],[3296,2912]])assert.ok(walk(grid(x,y),14)||worksiteWalk(x,y),'reach freight construction');assert.ok(walk(mouth.approach,15),'reach mouth');
 const station=build('freight',3200,3008,0),store=unitAt('crate',3200,2976);build('belt',3264,3008,3);build('belt',3264,2976,2);
 for(const [x,y] of [[3312,3040],[3312,3200],[3040,3200]])assert.ok(walk(grid(x,y),14)||worksiteWalk(x,y),'surface defense path');for(const [x,y] of [[3008,3072],[2944,3232],[3072,3104]])assert.ok(build('turret',x,y).powered);for(const [x,y] of [[3312,3200],[3312,3040],[3290,3040]])assert.ok(walk(grid(x,y),14)||worksiteWalk(x,y));
 assert.ok(station.powered&&store.powered);assert.equal(command('volume-haul',{action:'begin',stationId:unitId(station)}).error,null);assert.ok(match.volumeHaul.trace);
 const traceRoute=goal=>{const from=[...actor.position],steps=Math.max(1,Math.ceil(vlength(vsub(goal,from))/42));for(let i=1;i<=steps;i++){const q=vadd(from,vscale(vsub(goal,from),i/steps));assert.ok(walk(q,18),'physical trace path blocked '+JSON.stringify({goal:q,...report()}));assert.ok(!match.volumeHaul.trace.blocked,'physical trace blocked '+JSON.stringify(match.volumeHaul.trace));}};
 for(const [x,y] of around.slice(0,-1).reverse())assert.ok(walk(grid(x,y),10));assert.ok(walk(mouth.approach,12));for(const q of mouth.tunnel.slice(1,6))traceRoute(q);traceRoute(iron.air);
 const f=command('volume-haul',{action:'finish'});assert.equal(f.error,null,JSON.stringify({f,...report()}));const h=match.volumeHaul;assert.ok(h.route.length>500&&h.capsule.mode==='upper');console.log('FRESH_HAUL_LINE',JSON.stringify({length:h.route.length,points:h.route.points.length,depth:volumeDepth(world,actor.position)}));
 assert.equal(command('volume-haul',{action:'call'}).error,null);waitFor(()=>h.capsule.mode==='lower',1200,'physical capsule descends');const before=player.bag.hematite,stored=store.hematite;assert.equal(command('volume-haul',{action:'load',resource:'hematite',quantity:8}).moved,8);assert.equal(player.bag.hematite,before-8);assert.equal(command('volume-haul',{action:'send'}).error,null);assert.equal(h.capsule.mode,'up');await writeFile(dest+'.mid.json',JSON.stringify(serializeVolumeMatch(match)));waitFor(()=>h.capsule.mode==='upper'&&store.hematite>=stored+8&&match.research.volume.haulMaterialDelivered>=8,1800,'physical capsule unloads via two belts');assert.ok(volumeDepth(world,actor.position)>180);console.log('FRESH_HAUL_DELIVERED',JSON.stringify(report()));
}else if(stage==='fresh-haul-flex'){
 // A real alternate foundation rather than relaxing the heavy machine's
 // grade guard. Directly adjacent storage receives the physical capsule.
 assert.ok(match.research.volume.ironDelivered>=1&&volumeDepth(world,actor.position)<25&&VOLUME_HAUL_RAW.reduce((n,k)=>n+(player.bag[k]??0),0)>=VOLUME_HAUL_CAPACITY);const mouth=world.mouth,[iron]=starterGeologyBodies(world),requested={x:3200,y:3008};
 const valid=p=>volumePlacementLevel(world,p)&&!match.props.some(q=>q.kind!=='deposit'&&q.kind!=='cave'&&q.hp!==0&&volumeFootprintsOverlap(p,q));let selected=null;
 for(const c of [requested,...volumeBuildSuggestionCells(requested,'freight',64,64)]){for(let dir=0;dir<4&&!selected;dir++){const s=unit('freight',c.x,c.y,dir);if(!valid(s))continue;const out=outputCell(s);for(const x of [out.x,out.x-32]){const store=unit('crate',x,out.y,2);if(!valid(store)||volumeFootprintsOverlap(s,store))continue;selected={station:s,store};break;}}if(selected)break;}
 assert.ok(selected,'real adjacent freight and storage pad');const {station:s,store:out}=selected,positions=[[s.x+s.w/2,s.y+s.h+28],[s.x-28,s.y+s.h/2],[s.x+s.w+28,s.y+s.h/2],[s.x+s.w/2,s.y-28]];
 let pad=null;for(const [x,y] of positions){const at=grid(x,y);if([s,out].some(u=>volumeDistanceToFootprint(at,u,world.radius)<14))continue;if(worksiteWalk(x,y)&&volumeDistanceToFootprint(actor.position,s,world.radius)<=42){pad=[x,y];break;}}
 assert.ok(pad,'physical build pad outside planned footprints');const station=build('freight',s.x,s.y,s.dir),store=build('crate',out.x,out.y,out.dir);assert.ok(station.powered&&store.powered);assert.equal(volumeFootprintsOverlap(station,store),false);const port=outputCell(station);assert.ok(port.x>=store.x&&port.x<store.x+store.w&&port.y>=store.y&&port.y<store.y+store.h);console.log('FLEX_FREIGHT_PAD',JSON.stringify({seed:match.volumeWorld.seed,requested,station:{x:station.x,y:station.y,dir:station.dir},store:{x:store.x,y:store.y},pad}));
 assert.equal(command('volume-haul',{action:'begin',stationId:unitId(station)}).error,null);const goal=radialToVolumeGrid(mouth.approach);assert.ok(worksiteWalk(goal.x,goal.y),'actual path to the entrance');assert.ok(walk(mouth.approach,12));assert.ok(!match.volumeHaul.trace.blocked,JSON.stringify({trace:match.volumeHaul.trace,...report()}));
 const traceRoute=target=>{const from=[...actor.position],steps=Math.max(1,Math.ceil(vlength(vsub(target,from))/42));for(let i=1;i<=steps;i++){const q=vadd(from,vscale(vsub(target,from),i/steps));assert.ok(walk(q,18),'physical trace path blocked '+JSON.stringify({q,...report()}));assert.ok(!match.volumeHaul.trace.blocked,'physical trace blocked '+JSON.stringify(report()));}};
 for(const q of mouth.tunnel.slice(1,6))traceRoute(q);traceRoute(iron.air);assert.equal(command('volume-haul',{action:'finish'}).error,null);const h=match.volumeHaul;assert.ok(h.route.length>500&&h.capsule.mode==='upper');assert.equal(command('volume-haul',{action:'call'}).error,null);waitFor(()=>h.capsule.mode==='lower',1200,'physical capsule descends');const manifest={},before={},stored={};let remaining=VOLUME_HAUL_CAPACITY;for(const resource of ['hematite','stone',...VOLUME_HAUL_RAW.filter(k=>!['hematite','stone'].includes(k))]){const n=Math.min(remaining,player.bag[resource]??0);if(!n)continue;manifest[resource]=n;before[resource]=player.bag[resource];stored[resource]=store[resource]??0;assert.equal(command('volume-haul',{action:'load',resource,quantity:n}).moved,n);assert.equal(player.bag[resource],before[resource]-n);remaining-=n;if(!remaining)break;}assert.equal(remaining,0);assert.equal(command('volume-haul',{action:'send'}).error,null);await mkdir(dirname(dest),{recursive:true});await writeFile(dest+'.in-motion.json',JSON.stringify(serializeVolumeMatch(match)));waitFor(()=>h.capsule.mode==='upper'&&Object.entries(manifest).every(([k,n])=>store[k]>=stored[k]+n)&&match.research.volume.haulMaterialDelivered>=VOLUME_HAUL_CAPACITY,1800,'physical new station delivers mixed cargo to adjacent storage');for(const [k,n] of Object.entries(manifest)){assert.equal(store[k],stored[k]+n);assert.equal(player.bag[k],before[k]-n);}assert.ok(match.coreHealth>0&&player.health>0);console.log('FLEX_HAUL_DELIVERY',JSON.stringify({route:h.route.length,points:h.route.points.length,received:VOLUME_HAUL_CAPACITY,manifest,core:match.coreHealth,health:player.health,ticks}));
}else if(stage==='resume-fresh-haul'){
 const h=match.volumeHaul,store=actualHaulStore();assert.ok(h?.route&&store&&h.capsule.mode==='up'&&volumeDepth(world,actor.position)>180,'real saved in-motion capsule');const manifest=Object.fromEntries(VOLUME_HAUL_RAW.filter(k=>(h.capsule.cargo[k]??0)>0).map(k=>[k,h.capsule.cargo[k]])),total=Object.values(manifest).reduce((a,b)=>a+b,0);assert.equal(total,VOLUME_HAUL_CAPACITY);const bag=structuredClone(player.bag),stored=Object.fromEntries(Object.keys(manifest).map(k=>[k,store[k]??0]));waitFor(()=>h.capsule.mode==='upper'&&Object.entries(manifest).every(([k,n])=>store[k]>=stored[k]+n)&&match.research.volume.haulMaterialDelivered>=total,1800,'saved mixed capsule arrives');for(const [k,n] of Object.entries(manifest))assert.equal(store[k],stored[k]+n);assert.deepEqual(player.bag,bag);console.log('FRESH_HAUL_RELOAD_PASS',JSON.stringify({...report(),manifest}));
}else if(stage==='fresh-head'){
 assert.ok(match.research.volume.haulMaterialDelivered>=8&&match.volumeHaul?.route&&!match.volumeHaul.head&&volumeDepth(world,actor.position)>180);const h=match.volumeHaul,store=actualHaulStore(),frame=actor.frame,choices=[];assert.ok(store,'actual cargo path to storage');for(let i=0;i<48;i++)for(let slope=-.6;slope<=.55;slope+=.15){const a=i*Math.PI/24,direction=vnorm(vadd(vadd(vscale(frame.forward,Math.cos(a)),vscale(frame.right,Math.sin(a))),vscale(frame.up,slope))),head=createUndergroundHead(world,actor.position,direction);if(head.ok&&head.material==='hematite')choices.push({direction,head});}
 assert.ok(choices.length,'real supported hematite sidewall');const before=structuredClone(player.bag),baseline=store.hematite,stock=player.stock.drill;assert.equal(command('volume-haul',{action:'install-head',direction:choices[0].direction}).error,null);assert.equal(player.stock.drill,stock-1);assert.equal(h.head.material,'hematite');
 for(const d of [frame.right,vscale(frame.right,-1),frame.forward,vscale(frame.forward,-1)]){const q=vadd(h.head.base,vscale(d,32));if(volumeCanOccupy(world,q)&&walk(q,8))break;}
 waitFor(()=>match.research.volume.autoHauled>=8&&match.research.volume.autoHematiteDelivered>=2&&store.hematite>=baseline+2,3000,'real automatic cargo reaching upper store');assert.deepEqual(player.bag,before);assert.ok(volumeDepth(world,actor.position)>180);console.log('FRESH_HEAD_DELIVERED',JSON.stringify(report()));
}else if(['return-surface','return-surface-flex'].includes(stage)){
 assert.ok(match.research.volume.autoHauled>=8&&match.research.volume.autoHematiteDelivered>=2);
 const mouth=world.mouth,[iron,graphite]=starterGeologyBodies(world),deep=volumeDepth(world,actor.position)>190;let current=[...actor.position];
 const ascent=deep?[iron.air,...mouth.tunnel.slice(1,6).reverse(),mouth.approach]:[graphite.air,...mouth.tunnel.slice(1,5).reverse(),mouth.approach];for(const goal of ascent){segment(current,goal,14);current=goal;console.log('CAMPAIGN_RETURN_WAYPOINT',JSON.stringify({depth:volumeDepth(world,actor.position),position:actor.position,core:match.coreHealth,health:player.health}));}
 assert.ok(volumeDepth(world,actor.position)<25,'actual physical ascent');
 if(stage==='return-surface-flex'){
  const store=actualHaulStore();assert.ok(store);let reached=false;
  for(const [x,y] of [[store.x+store.w/2,store.y-32],[store.x+store.w/2,store.y+store.h+32],[store.x-32,store.y+store.h/2],[store.x+store.w+32,store.y+store.h/2]]){
   if(worksiteWalk(x,y)&&volumeDistanceToFootprint(actor.position,store,world.radius)<=42){reached=true;break;}
  }
  assert.ok(reached,'physically reach actual haul store after ascent');console.log('FLEX_RETURN_SURFACE',JSON.stringify({store:[store.x,store.y],core:match.coreHealth,health:player.health,ticks}));
 }else for(const [x,y] of [[3232,2936],[3256,2944],[3280,2944],[3296,2960],[3296,2984],[3296,3008],[3296,3032],[3296,3056]])assert.ok(walk(grid(x,y),12),'surface waypoint '+x+','+y);
 }else if(stage==='fresh-auto-layout'){
 assert.ok(volumeDepth(world,actor.position)<25&&match.research.volume.autoHauled>=8);const rawStore=actualHaulStore(),h=match.volumeHaul,station=unitAt('freight',h.x,h.y);assert.ok(rawStore&&station);
 const face=gridFaceAt(rawStore.x,rawStore.y).face,terrain=new Map(),valid=(p,planned=[],allowGrade=false)=>{const key=[p.kind,p.x,p.y,p.w,p.h,allowGrade].join(':');if(!terrain.has(key)){const q=volumeUnitCenter(world,p,{accurate:true}),grade=allowGrade&&q&&world.entrances.every(m=>vlength(vsub(m.surface,q))>170&&vlength(vsub(m.tunnel[1],q))>150);terrain.set(key,gridFaceAt(p.x,p.y)?.face===face&&validVolumeFootprint(p)&&(volumePlacementLevel(world,p)||grade)&&match.units.some(u=>u.kind==='machine'&&u.hp>0&&u.enabled&&volumePowerInRange(u,p)));}return terrain.get(key)&&!match.props.some(q=>q.kind!=='deposit'&&q.kind!=='cave'&&q.hp!==0&&volumeFootprintsOverlap(q,p))&&!planned.some(q=>volumeFootprintsOverlap(q,p));};
 const contains=(p,q)=>volumeFootprintCells(p).some(c=>c.x===q.x&&c.y===q.y);
 let chosen=null;
 outer:for(const allowGrade of [false,true])for(const cell of volumeFootprintCells(rawStore))for(let dir=0;dir<4;dir++){
  const adjacent=volumeGridNeighbor(cell,dir);if(!adjacent||contains(rawStore,adjacent))continue;
  const feeder=unit('feeder',adjacent.x,adjacent.y,adjacent.dir);if(!valid(feeder))continue;const hole=outputCell(feeder);
  for(const dx of [0,32])for(const dy of [0,32])for(let fdir=0;fdir<4;fdir++){
   const furnace=unit('furnace',hole.x-dx,hole.y-dy,fdir);if(!valid(furnace,[feeder],allowGrade)||!contains(furnace,hole))continue;const out=outputCell(furnace);
   for(let bdir=0;bdir<4;bdir++){if(bdir===(fdir+2)%4)continue;const belt=unit('belt',out.x,out.y,bdir);if(!valid(belt,[feeder,furnace]))continue;const end=outputCell(belt);
    for(let cdir=0;cdir<2;cdir++)for(const offset of [0,32]){const store=unit('crate',end.x-(cdir===0?offset:0),end.y-(cdir===1?offset:0),cdir);const planned=[feeder,furnace,belt,store];if(!valid(store,planned.slice(0,3))||!contains(store,end))continue;const units=[...match.units,...planned],power=volumePowerPlan(units);if(!planned.every(p=>power.assignments.get(p)?.powered))continue;const connection=feederConnection(feeder,units);if(connection.source!==rawStore||connection.destination!==furnace)continue;chosen=planned;break outer;}
   }
  }
 }
 assert.ok(chosen,'real legal powered compact manufacturing layout');
 console.log('FLEX_AUTO_LAYOUT',JSON.stringify({seed:match.volumeWorld.seed,rawStore:[rawStore.x,rawStore.y],planned:chosen.map(p=>[p.kind,p.x,p.y,p.dir])}));
 const pad=chosen[1];
 if(!volumePlacementLevel(world,pad)){
  const center=()=>volumeUnitCenter(world,pad,{accurate:true}),before=player.bag.stone,prior=world.edits.size;let standing=false;
  for(const [x,y] of [[pad.x+32,pad.y+144],[pad.x+152,pad.y+32],[pad.x-88,pad.y+32],[pad.x+32,pad.y-88]]){
   if(worksiteWalk(x,y)&&vlength(vsub(center(),actor.position))>=78&&vlength(vsub(center(),actor.position))<=135&&!volumeTerraformGuard(world,{center:center(),radius:72,targetRadius:vlength(center())},actor.position,match.props)){standing=true;break;}
  }
  assert.ok(standing,'physical brush position outside pad and entrance');
  const locations=[[pad.x+32,pad.y+32],[pad.x+16,pad.y+16],[pad.x+48,pad.y+16],[pad.x+16,pad.y+48],[pad.x+48,pad.y+48]];
  const points=()=>locations.map(([x,y])=>{const p=grid(x,y);return vscale(vnorm(p),volumeBrushSurfaceRadius(world,p));});
  const sample=points().sort((a,b)=>vlength(a)-vlength(b))[0];const stroke=player.volumeLastAction+1,brush=(p,sample)=>{const cell=canonicalVolumeCell(p),direction=vnorm(vsub(p,vadd(actor.position,vscale(actor.frame.up,16))));return command('volume-level',{x:cell.x,y:cell.y,direction,point:p,stroke,radius:72,sample});};
  let r=brush(sample,true);assert.ok(!r.error||r.error==='already-level',JSON.stringify({r,sample,actor:actor.position}));let pulses=r.moved?1:0;
  for(let i=0;i<18&&!volumePlacementLevel(world,pad);i++){for(let j=0;j<9;j++)tick();const point=points()[i%5];r=brush(point,false);if(r.moved)pulses++;else if(r.error!=='already-level')console.log('AUTO_PAD_PULSE',JSON.stringify({i,r,stone:player.bag.stone}));}
  assert.ok(volumePlacementLevel(world,pad),'ordinary brush levels the real furnace pad');console.log('FLEX_AUTO_PAD_GRADED',JSON.stringify({pad:[pad.x,pad.y],pulses,stoneBefore:before,stoneAfter:player.bag.stone,editNodes:world.edits.size-prior}));
  terrain.clear();assert.ok(chosen.every((p,i)=>valid(p,chosen.slice(0,i))),'leveling leaves all planned geometry buildable');
 }
 const completed=[];for(const p of chosen){
  let reached=false;for(const [x,y] of [[p.x+p.w/2,p.y-32],[p.x+p.w/2,p.y+p.h+32],[p.x-32,p.y+p.h/2],[p.x+p.w+32,p.y+p.h/2]]){
   const q=grid(x,y);if(chosen.some(u=>volumeDistanceToFootprint(q,u,world.radius)<14))continue;
   if(worksiteWalk(x,y)&&vlength(vsub(volumeUnitCenter(world,p,{accurate:true}),actor.position))<=155){reached=true;break;}
  }
  assert.ok(reached,'physically approach planned '+p.kind);const built=build(p.kind,p.x,p.y,p.dir);assert.ok(built.powered);completed.push(built);
 }
 const [feeder,furnace,belt,store]=completed;let nearFeeder=volumeDistanceToFootprint(actor.position,feeder,world.radius)<=112;
 for(const [x,y] of [[feeder.x+16,feeder.y-32],[feeder.x+16,feeder.y+64],[feeder.x-32,feeder.y+16],[feeder.x+64,feeder.y+16]])if(!nearFeeder&&worksiteWalk(x,y)&&volumeDistanceToFootprint(actor.position,feeder,world.radius)<=112){nearFeeder=true;break;}
 assert.ok(nearFeeder);assert.equal(command('filter',{unitId:unitId(feeder),resource:'auto'}).error,null);assert.equal(feeder.filter,'auto');
 assert.match(volumeHaulFactoryGuidance(station,match.units,match.research.volume),/Цепочка подключена/);assert.equal(volumeOutputRouteDetails(furnace,match.units).belts,1);
 // A manual graphite deposit cannot be certified as automatic. The chain
 // is prepared now, before the next physical head relocation to graphite.
 console.log('FLEX_AUTO_LAYOUT_PASS',JSON.stringify({feeder:[feeder.x,feeder.y],furnace:[furnace.x,furnace.y],belt:[belt.x,belt.y],output:[store.x,store.y],hematite:rawStore.hematite,autoHematite:match.research.volume.autoHematiteDelivered,core:match.coreHealth,health:player.health,ticks}));
 }else if(stage==='fresh-auto-sustain-flex'){
 assert.ok(volumeDepth(world,actor.position)<25&&match.volumeHaul?.head);const rawStore=actualHaulStore(),h=match.volumeHaul,station=unitAt('freight',h.x,h.y),feeder=match.units.find(p=>p.kind==='feeder'&&p.filter==='auto'&&feederConnection(p,match.units).source===rawStore),furnace=feederConnection(feeder,match.units).destination,output=volumeCargoRouteTerminal(furnace,match.units);assert.ok(rawStore&&station&&feeder&&furnace&&output?.kind==='crate'&&volumeOutputRouteDetails(furnace,match.units).belts>0);
 const core=match.units.find(p=>p.kind==='relay'),service=p=>{const current=volumeDistanceToFootprint(actor.position,p,world.radius);if(current<=105&&volumeDepth(world,actor.position)<25)return true;for(const [x,y] of [[p.x+p.w/2,p.y-40],[p.x+p.w/2,p.y+p.h+40],[p.x-40,p.y+p.h/2],[p.x+p.w+40,p.y+p.h/2]])if(worksiteWalk(x,y)&&volumeDistanceToFootprint(actor.position,p,world.radius)<=105)return true;return false;};
 const pickSite=(kind,anchor,wanted)=>{const pads=[];for(let dx=-wanted;dx<=wanted;dx++)for(let dy=-wanted;dy<=wanted;dy++){const p=unit(kind,anchor.x+dx*32,anchor.y+dy*32,0);if(!validVolumeFootprint(p)||!match.units.some(u=>u.kind==='machine'&&u.hp>0&&u.enabled&&volumePowerInRange(u,p)))continue;if(match.props.some(q=>q.kind!=='deposit'&&q.kind!=='cave'&&q.hp!==0&&volumeFootprintsOverlap(q,p)))continue;pads.push({p,d:Math.hypot(dx,dy)});}pads.sort((a,b)=>a.d-b.d);for(const {p} of pads){if(!volumePlacementLevel(world,p))continue;const q=volumeUnitCenter(world,p,{accurate:true});if(vlength(vsub(actor.position,q))>150&&!service(p))continue;const r=command('build',{kind,x:p.x,y:p.y,dir:p.dir,portLane:0});if(!r.error){const u=unitAt(kind,p.x,p.y);if(u?.powered)return u;}}return null;};
 // Real defensive and maintenance structures protect the ordinary base
 // before long production. Dedicated service locations are not teleports.
 const repair=match.units.find(p=>p.kind==='repairbay'&&volumeDistanceToFootprint(volumeUnitCenter(world,rawStore),p,world.radius)<180)??pickSite('repairbay',rawStore,6);assert.ok(repair,'real powered local maintenance');
 if(service(repair)&&player.bag.stone>=5)assert.equal(transfer(repair,'stone','deposit',5).moved,5);
 const baseRepair=match.units.find(p=>p.kind==='repairbay'&&volumeDistanceToFootprint(volumeUnitCenter(world,core),p,world.radius)<130)??pickSite('repairbay',core,6);assert.ok(baseRepair,'core maintenance');if(service(baseRepair)&&player.bag.stone>0)transfer(baseRepair,'stone','deposit',Math.min(5,player.bag.stone));
 if(!match.units.some(p=>p.kind==='drill'&&p.powered&&p.hp>0)){const drill=pickSite('drill',{x:3200,y:3072},6);assert.ok(drill,'physical surface drill');}
 for(const anchor of [{x:2880,y:2976},{x:2944,y:3200},{x:3232,y:3168},{x:3264,y:2944}]){if(player.stock.turret<1)break;const u=pickSite('turret',anchor,4);assert.ok(u,'real powered defensive structure');}
 console.log('FLEX_AUTO_DEFENSE_READY',JSON.stringify({turrets:match.units.filter(p=>p.kind==='turret'&&p.powered).length,repair:[repair.x,repair.y],baseRepair:[baseRepair.x,baseRepair.y],core:match.coreHealth,health:player.health,ticks}));
 assert.ok(service(rawStore),'return to raw warehouse');
 const progress=match.research.volume,prior=progress.autoHematiteDelivered;let last=prior,staleAt=0,cleared=0;
 for(let i=0;i<14500;i++){
  if(i%20===0){
   if(match.phase==='wave'){const active=[...match.volumeCombat.enemies.values()].filter(e=>e.raid&&e.health>0).sort((a,b)=>vlength(vsub(a.actor.position,actor.position))-vlength(vsub(b.actor.position,actor.position)));const q=active[0];if(q&&vlength(vsub(q.actor.position,actor.position))>95){const d=vsub(q.actor.position,actor.position);walk(vadd(actor.position,vscale(vnorm(d),Math.min(60,vlength(d)-65))),20);}if(match.coreHealth<140&&player.bag.stone>=6)command('repair');}
   else if(volumeDistanceToFootprint(actor.position,rawStore,world.radius)>110)assert.ok(service(rawStore),'return to store after defense');
   for(const k of ['stone','ore','crystal','cuprite','cassiterite','sulfur','ice'])if((rawStore[k]??0)>=8){const r=transfer(rawStore,k,'withdraw',Math.min(rawStore[k],24));cleared+=r.moved??0;}
   for(const p of [repair,baseRepair])if(volumeDistanceToFootprint(actor.position,p,world.radius)<=110&&p.stone<3&&player.bag.stone>=3)transfer(p,'stone','deposit',Math.min(8-p.stone,player.bag.stone));
  }
  tick();assert.ok([rawStore,station,feeder,furnace,output].every(p=>match.units.includes(p)&&p.hp>0),'industry survives');
  if(progress.autoHematiteDelivered!==last){last=progress.autoHematiteDelivered;staleAt=i;console.log('FLEX_AUTO_HEMATITE_PROGRESS',JSON.stringify({ticks,time:match.time,hematite:last,store:rawStore.hematite,head:h.head.reason,core:match.coreHealth}));}
  if(last>=60||i-staleAt>2600&&['vein-exhausted-or-out-of-reach','foundation-protected','foundation-lost'].includes(h.head.reason)&&h.capsule.mode==='upper')break;
 }
 assert.ok(progress.autoHematiteDelivered>prior,'real tagged hematite continues');console.log('FLEX_AUTO_HEMATITE_PASS',JSON.stringify({hematite:progress.autoHematiteDelivered,head:h.head.reason,store:rawStore.hematite,cleared,core:match.coreHealth,health:player.health,ticks}));
 }else if(stage==='fresh-auto-drain-flex'){
 assert.ok(volumeDepth(world,actor.position)<25&&match.volumeHaul?.head);const rawStore=actualHaulStore(),h=match.volumeHaul,station=unitAt('freight',h.x,h.y),feeder=match.units.find(p=>p.kind==='feeder'&&p.filter==='auto'&&feederConnection(p,match.units).source===rawStore),furnace=feederConnection(feeder,match.units).destination,output=volumeCargoRouteTerminal(furnace,match.units);assert.ok(rawStore&&station&&feeder&&furnace&&output?.kind==='crate'&&volumeOutputRouteDetails(furnace,match.units).belts>0);
 const service=p=>{if(volumeDistanceToFootprint(actor.position,p,world.radius)<=105&&volumeDepth(world,actor.position)<25)return true;for(const [x,y] of [[p.x+p.w/2,p.y-40],[p.x+p.w/2,p.y+p.h+40],[p.x-40,p.y+p.h/2],[p.x+p.w+40,p.y+p.h/2]])if(worksiteWalk(x,y)&&volumeDistanceToFootprint(actor.position,p,world.radius)<=105)return true;return false;};
 assert.ok(service(furnace),'reach actual furnace');assert.equal(command('filter',{unitId:unitId(furnace),resource:'iron'}).error,null);assert.equal(furnace.filter,'iron');assert.ok(service(rawStore),'reach actual raw warehouse');const progress=match.research.volume,key=h.head.material==='hematite'?'autoHematiteDelivered':'autoGraphiteDelivered',desired=key==='autoHematiteDelivered'?60:30,prior=progress[key],priorIron=progress.autoIronDelivered;let last=[progress[key],progress.autoIronDelivered].join(':'),lastAt=0,cleared=0;
 for(let i=0;i<15000;i++){
  if(i%20===0){
   if(match.phase==='wave'){const active=[...match.volumeCombat.enemies.values()].filter(e=>e.raid&&e.health>0).sort((a,b)=>vlength(vsub(a.actor.position,actor.position))-vlength(vsub(b.actor.position,actor.position)));const q=active[0];if(q&&vlength(vsub(q.actor.position,actor.position))>95){const d=vsub(q.actor.position,actor.position);walk(vadd(actor.position,vscale(vnorm(d),Math.min(60,vlength(d)-65))),20);}if(match.coreHealth<140&&player.bag.stone>=6)command('repair');}
   else if(volumeDistanceToFootprint(actor.position,rawStore,world.radius)>110)assert.ok(service(rawStore),'return to raw store after defense');
   for(const k of ['stone','ore','crystal','cuprite','cassiterite','sulfur','ice'])if((rawStore[k]??0)>=8){const r=transfer(rawStore,k,'withdraw',Math.min(rawStore[k],24));cleared+=r.moved??0;}
   for(const p of match.units.filter(p=>p.kind==='repairbay'&&p.hp>0&&p.powered))if(volumeDistanceToFootprint(actor.position,p,world.radius)<=110&&p.stone<3&&player.bag.stone>=3)transfer(p,'stone','deposit',Math.min(8-p.stone,player.bag.stone));
  }
  tick();assert.ok([rawStore,station,feeder,furnace,output].every(p=>match.units.includes(p)&&p.hp>0),'industry survives');
  const signature=[progress[key],progress.autoIronDelivered].join(':');if(signature!==last){last=signature;lastAt=i;console.log('FLEX_AUTO_DRAIN_PROGRESS',JSON.stringify({ticks,hematite:progress.autoHematiteDelivered,graphite:progress.autoGraphiteDelivered,iron:progress.autoIronDelivered,head:h.head.reason,core:match.coreHealth}));}
  const exhausted=['vein-exhausted-or-out-of-reach','foundation-protected','foundation-lost'].includes(h.head.reason)&&h.capsule.mode==='upper'&&VOLUME_HAUL_RAW.every(k=>!(h.head.buffer[k]??0)&&!(h.capsule.cargo[k]??0));if(exhausted&&i-lastAt>400||progress[key]>=desired&&progress.autoIronDelivered>=30)break;
 }
 assert.ok(progress[key]>prior||progress.autoIronDelivered>priorIron,'real automatic production continues');console.log('FLEX_AUTO_DRAIN_PASS',JSON.stringify({material:h.head.material,hematite:progress.autoHematiteDelivered,graphite:progress.autoGraphiteDelivered,iron:progress.autoIronDelivered,head:h.head.reason,raw:{hematite:rawStore.hematite,resonite:rawStore.resonite},cleared,core:match.coreHealth,health:player.health,ticks}));
 }else if(stage==='fresh-remount-graphite'){
 const material='resonite',haul=match.volumeHaul,head=haul?.head,rawStore=actualHaulStore();assert.ok(head&&haul.route&&haul.capsule.mode==='upper'&&VOLUME_HAUL_RAW.every(k=>!(head.buffer[k]??0)&&!(haul.capsule.cargo[k]??0)));const base=[...head.base],mouth=world.mouth,[iron,graphite]=starterGeologyBodies(world);
 const at=radialToVolumeGrid(mouth.approach);assert.ok(worksiteWalk(at.x,at.y),'physical approach to cave');assert.ok(walk(mouth.approach,16));let cur=[...actor.position];
 for(const q of [...mouth.tunnel.slice(1,6),iron.air]){segment(cur,q,14);cur=q;}
 const delta=vsub(base,actor.position),safe=vadd(actor.position,vscale(vnorm(delta),Math.max(0,vlength(delta)-26)));segment(actor.position,safe,14);if(vlength(vsub(base,actor.position))>=40)walk(base,22);
 for(let i=0;i<35&&!actor.grounded;i++)tick();assert.ok(vlength(vsub(base,actor.position))<40&&actor.grounded,'actual old head approach');if(head.enabled)assert.equal(command('volume-haul',{action:'head-toggle'}).error,null);assert.equal(command('volume-haul',{action:'head-remove'}).error,null);
 assert.ok(walk(vadd(haul.route.lower,vscale(vnorm(haul.route.lower),-15)),9));for(let i=0;i<35&&!actor.grounded;i++)tick();assert.ok(actor.grounded);assert.equal(command('volume-haul',{action:'begin-retarget'}).error,null);
 cur=[...actor.position];for(const q of [iron.air,mouth.tunnel[5],mouth.tunnel[4],graphite.air]){segment(cur,q,14);cur=q;}
 const preview=()=>{const options=[];for(let i=0;i<48;i++){const angle=i*Math.PI/24;for(const slope of [-.5,-.3,-.15,0,.15,.3,.5]){const direction=vnorm(vadd(vadd(vscale(actor.frame.right,Math.cos(angle)),vscale(actor.frame.forward,Math.sin(angle))),vscale(actor.frame.up,slope))),h=createUndergroundHead(world,actor.position,direction);if(!h.ok||h.material!==material)continue;const target=undergroundHeadTarget(world,h);if(!target.error&&target.material===material)options.push({direction,target});}}return options.sort((a,b)=>a.target.distance-b.target.distance)[0];};
 let found=preview();const origin=[...actor.position],frame=actor.frame;if(!found){for(const [x,y] of [[12,0],[-12,0],[0,12],[0,-12],[24,0],[-24,0],[0,24],[0,-24],[20,20],[-20,20],[20,-20],[-20,-20],[32,0],[-32,0],[0,32],[0,-32],[44,0],[-44,0],[0,44],[0,-44]]){const q=vadd(origin,vadd(vscale(frame.right,x),vscale(frame.forward,y)));if(!walk(q,10))continue;for(let i=0;i<20&&!actor.grounded;i++)tick();if(actor.grounded&&(found=preview()))break;}}
 assert.ok(found,'actual remaining graphite exposure');assert.ok(!match.volumeHaul.trace.blocked,'retarget preserves genuinely clear cable');assert.equal(command('volume-haul',{action:'finish'}).error,null);assert.equal(command('volume-haul',{action:'install-head',direction:found.direction}).error,null);assert.equal(match.volumeHaul.head.material,material);const route=match.volumeHaul.route.length;
 for(const d of [frame.right,vscale(frame.right,-1),frame.forward,vscale(frame.forward,-1)]){const q=vadd(match.volumeHaul.head.base,vscale(d,32));if(volumeCanOccupy(world,q)&&walk(q,8))break;}
 waitFor(()=>match.research.volume.autoGraphiteDelivered>=2&&match.research.volume.autoIronDelivered>=1,4500,'first real graphite and automatic iron via the already built feeder, furnace, belt and store');
 console.log('FLEX_REMOUNT_GRAPHITE_PASS',JSON.stringify({route,head:match.volumeHaul.head.base,hematite:match.research.volume.autoHematiteDelivered,graphite:match.research.volume.autoGraphiteDelivered,iron:match.research.volume.autoIronDelivered,core:match.coreHealth,health:player.health,ticks}));
 }else if(stage==='priority-probe'){
 assert.ok(match.volumeHaul?.head&&match.volumeHaul.head.material==='hematite');
 const prior=match.research.volume.autoHematiteDelivered;let observed=false;
 for(let t=0;t<4000;t++){const h=match.volumeHaul,mode=h.capsule.mode,available=h.head.buffer[h.head.material]??0;tick();if((mode==='lower'||mode==='down')&&available>0&&h.capsule.mode==='up'){assert.ok((h.capsule.cargo[h.head.material]??0)>0,'mounted material loads before byproducts');observed=true;console.log('CAMPAIGN_PRIORITY_CARGO',JSON.stringify({cargo:h.capsule.cargo,tags:h.capsule.autoCargo,time:match.time}));}if(observed&&match.research.volume.autoHematiteDelivered>prior)break;}
 assert.ok(observed&&match.research.volume.autoHematiteDelivered>prior,'actual recovered automatic mineral reaches surface');
 }else if(stage==='surface-industry'){
 assert.ok(volumeDepth(world,actor.position)<25&&match.research.volume.autoHauled>=8);
 const drill=unitAt('drill',3200,3072)??build('drill',3200,3072),furnace=unitAt('furnace',3136,3040)??build('furnace',3136,3040);
 assert.equal(command('filter',{unitId:unitId(drill),resource:'ore'}).error,null);assert.ok(drill.powered&&furnace.powered);
 for(let cycles=0;player.bag.ore<8&&cycles<12;cycles++){for(let t=0;t<240&&!(drill.ore+drill.stone+drill.resonite+drill.crystal>0);t++)tick();if(!(drill.ore+drill.stone+drill.resonite+drill.crystal>0))break;assert.equal(transfer(drill,'all','withdraw',null).error,null);}
 assert.ok(player.bag.ore>=4,'acquired regolith');const qty=Math.min(8,player.bag.ore);assert.equal(transfer(furnace,'ore','deposit',qty).moved,qty);waitFor(()=>furnace.metal>=qty,2500,'actual ceramic production');assert.equal(transfer(furnace,'metal','withdraw',qty).moved,qty);assert.equal(command('craft',{kind:'belt',quantity:qty}).moved,2*qty);
 console.log('CAMPAIGN_SURFACE_INDUSTRY',JSON.stringify({qty,stock:player.stock.belt,drilled:match.research.volume.drilled,smelted:match.research.volume.smelted}));
 }else if(stage==='connect-sorter'){
 assert.ok(player.stock.belt>=2&&match.research.volume.autoHauled>=8);const furnace=unitAt('furnace',3104,2976),belt=unitAt('belt',3168,2976);assert.ok(furnace&&belt);
 assert.equal(command('demolish',{unitId:unitId(belt)}).error,null);for(let turn=0;furnace.dir!==3&&turn<4;turn++)assert.equal(command('rotate',{unitId:unitId(furnace),body:true}).error,null);assert.equal(furnace.dir,3);if(furnace.portLane!==0)assert.equal(command('rotate',{unitId:unitId(furnace)}).error,null);
 const feeder=build('feeder',3168,2976,2);assert.equal(feeder.filter,'hematite');
 for(const [x,y] of [[3296,3032],[3296,3008],[3296,2984],[3296,2960],[3280,2944],[3256,2944],[3232,2936],[3216,2920],[3192,2920]])assert.ok(walk(grid(x,y),13),'around factory');
 build('belt',3104,2944,2);const output=build('crate',3040,2944,0);assert.ok(feeder.powered&&furnace.powered&&output.powered);waitFor(()=>furnace.hematite>=2&&(furnace.volumeAutoWitness?.hematite??0)>=2,1200,'automatic minerals reach furnace via feeder');
 console.log('CAMPAIGN_SORTER_PASS',JSON.stringify({verified:furnace.volumeAutoWitness?.hematite,received:furnace.hematite,core:match.coreHealth}));
 }else if(stage==='prepare-auto-refining'){
 const rawStore=unitAt('crate',3200,2976),feeder=unitAt('feeder',3168,2976),furnace=unitAt('furnace',3104,2976);assert.ok(rawStore&&feeder&&furnace&&match.volumeHaul?.head);assert.equal(command('filter',{unitId:unitId(feeder),resource:'auto'}).error,null);const repair=unitAt('repairbay',3040,2976)??build('repairbay',3040,2976);assert.ok(repair.powered);assert.ok(walk(grid(3120,2920),12));
 let cleared=0;for(let i=0;i<3000;i++){if(i%20===0){for(const k of ['stone','ore','crystal','cuprite','cassiterite','sulfur'])if((rawStore[k]??0)>=8)cleared+=transfer(rawStore,k,'withdraw',Math.min(rawStore[k],24)).moved??0;if((repair.stone??0)<3&&player.bag.stone>=3)transfer(repair,'stone','deposit',Math.min(8-(repair.stone??0),player.bag.stone));}tick();const h=match.volumeHaul;if(match.research.volume.autoHematiteDelivered>=60||['vein-exhausted-or-out-of-reach','foundation-protected','foundation-lost'].includes(h.head.reason)&&Object.values(h.head.buffer).every(n=>!n)&&h.capsule.mode==='upper')break;}
 assert.ok(match.research.volume.autoHematiteDelivered>=2,'actual tagged ore produced');console.log('AUTO_REFINING_PREPARED',JSON.stringify({cleared,head:match.volumeHaul.head.reason,buffer:match.volumeHaul.head.buffer,store:rawStore.hematite,furnace:furnace.hematite,programme:report().programme,core:match.coreHealth}));
 }else if(stage==='auto-first-iron'){
 const rawStore=unitAt('crate',3200,2976),feeder=unitAt('feeder',3168,2976),furnace=unitAt('furnace',3104,2976);assert.ok(rawStore&&feeder&&furnace);
 assert.equal(command('filter',{unitId:unitId(feeder),resource:'auto'}).error,null);assert.equal(feeder.filter,'auto');
 const repair=unitAt('repairbay',3040,2976)??build('repairbay',3040,2976);assert.ok(repair.powered);assert.ok(walk(grid(3120,2920),12),'reach repair supply route');
 const prevCore=match.coreHealth;let cleared=0,supplied=0;
 for(let i=0;i<2400;i++){
  if(i%20===0){for(const k of ['stone','ore','crystal','cuprite','cassiterite','sulfur'])if((rawStore[k]??0)>=12){const r=transfer(rawStore,k,'withdraw',Math.min(rawStore[k],24));cleared+=r.moved??0;}if((repair.stone??0)<3&&player.bag.stone>=3){const n=Math.min(8-(repair.stone??0),player.bag.stone),r=transfer(repair,'stone','deposit',n);supplied+=r.moved??0;}}
  tick();if(match.research.volume.autoIronDelivered>=1&&match.coreHealth>=Math.min(145,prevCore+1))break;
 }
 assert.ok(match.research.volume.autoIronDelivered>=1,'real tagged hematite and graphite produced and delivered automatic iron');assert.ok(match.coreHealth>=prevCore,'actual repair with finite tailings');console.log('CAMPAIGN_AUTO_FIRST_IRON',JSON.stringify({autoIron:match.research.volume.autoIronDelivered,coreBefore:prevCore,core:match.coreHealth,cleared,supplied,head:match.volumeHaul.head.reason}));
 }else if(stage==='fortify'){
 assert.ok(volumeDepth(world,actor.position)<25&&match.coreHealth>0);const at=radialToVolumeGrid(actor.position);if(at.x>3240){for(const [x,y] of [[3296,3032],[3296,3008],[3296,2984],[3296,2960],[3280,2944],[3256,2944],[3232,2936],[3216,2920],[3192,2920]])assert.ok(walk(grid(x,y),14),'service walkway');}for(const [x,y] of [[3120,2920],[3088,2920],[3040,2920],[3008,2920],[2976,2920],[2944,2920],[2912,2920]])assert.ok(walk(grid(x,y),14),'approach vulnerable north side');
 const tryPads=(kind,pads)=>{for(const [x,y] of pads){const p={...unit(kind,x,y,0),volumeGrid:true};if(!volumePlacementLevel(world,p)||match.units.some(u=>volumeFootprintsOverlap(u,p)))continue;const r=command('build',{kind,x,y,dir:0,portLane:0});if(r.error)console.log('FORTIFY_PAD_REJECTED',JSON.stringify({kind,x,y,error:r.error,position:radialToVolumeGrid(actor.position)}));if(!r.error){console.log('FORTIFY_BUILT',JSON.stringify({kind,x,y}));return unitAt(kind,x,y);}}return null;};
 const west=tryPads('turret',[[2816,3008],[2816,2976],[2848,3200],[2816,2944],[2816,3200]]);assert.ok(west,'legally protected western approach');
 const north=tryPads('turret',[[2976,2976],[2816,2976],[2816,2944]]);assert.ok(north,'legally protected northern approach');
 const reserve=tryPads('machine',[[2816,2944],[2848,3200],[2816,3200],[2816,3232],[2816,3264],[2688,3040]]);assert.ok(reserve,'independent powered generator backup');
 for(const [x,y] of [[2944,2920],[2976,2920],[3008,2920],[3040,2920],[3088,2920],[3120,2920]])assert.ok(walk(grid(x,y),14),'return service walkway');const repair=unitAt('repairbay',3040,2976);assert.ok(repair&&repair.powered);if(player.bag.stone>=8&&(repair.stone??0)<8){const result=transfer(repair,'stone','deposit',Math.min(8-(repair.stone??0),player.bag.stone));console.log('FORTIFY_MAINTENANCE',JSON.stringify({x:repair.x,y:repair.y,moved:result.moved,error:result.error}));}
 assert.ok(west.powered&&north.powered&&reserve.powered);await save();console.log('CAMPAIGN_FORTIFY_PASS',JSON.stringify({core:match.coreHealth,health:player.health,turrets:match.units.filter(p=>p.kind==='turret'&&p.hp>0).length,generators:match.units.filter(p=>p.kind==='machine'&&p.hp>0).length}));
 }else if(stage==='electronics'){
 assert.ok(match.research.volume.tinDelivered>=4&&match.research.volume.siliconDelivered>=2&&player.bag.metal>=2);if(player.bag.resonite<2){assert.ok(worksiteWalk(3120,2920),'approach remaining graphite stock');const stock=unitAt('furnace',3104,2976);assert.ok(stock&&stock.resonite>=2-player.bag.resonite);assert.equal(transfer(stock,'resonite','withdraw',2-player.bag.resonite).error,null);}assert.ok(player.bag.resonite>=2);const freight=unitAt('freight',3200,3008);if(freight?.enabled)assert.equal(command('power',{unitId:unitId(freight)}).error,null);
 assert.ok(worksiteWalk(3120,2920),'approach delivered metal stock');const north=unitAt('crate',3040,2944);assert.ok(north);
 for(const [k,n] of [['copper',2],['tin',2],['silicon',2]])assert.equal(transfer(north,k,'withdraw',n).moved,n);
 assert.ok(worksiteWalk(3264,3072),'reach real assembly workshop');const a=unitAt('assembler',3136,3040),out=unitAt('crate',3136,3136);assert.ok(a&&out);if(!a.enabled)assert.equal(command('power',{unitId:unitId(a)}).error,null);assert.ok(a.powered);
 assert.equal(transfer(out,'wire','withdraw',2).moved,2);
 const service=[[3296,3056],[3296,3032],[3296,3008],[3296,2984],[3296,2960],[3280,2944],[3256,2944],[3232,2936],[3216,2920],[3192,2920],[3120,2920],[3088,2920],[3040,2920],[3008,2920],[2976,2920],[2944,2920],[2912,2920],[2880,2920],[2880,2960],[2880,3000]];
 const route=points=>{for(const [x,y] of points){if(!walk(grid(x,y),16))assert.ok(worksiteWalk(x,y),'reachable service route '+JSON.stringify({x,y,at:radialToVolumeGrid(actor.position)}));}};
 const guard=()=>{route(service);for(let t=0;t<2000&&match.phase==='wave';t++){if(match.coreHealth<120&&player.bag.stone>=6)command('repair');if(t%50===0){const active=[...match.volumeCombat.enemies.values()].filter(e=>e.raid&&e.health>0).sort((a,b)=>vlength(vsub(a.actor.position,actor.position))-vlength(vsub(b.actor.position,actor.position)));const q=active[0];if(q&&vlength(vsub(q.actor.position,actor.position))>95){const d=vsub(q.actor.position,actor.position);walk(vadd(actor.position,vscale(vnorm(d),Math.min(60,vlength(d)-65))),20);}}tick();}assert.ok(match.phase!=='wave','survive actual active raid');route(service.slice().reverse());assert.ok(worksiteWalk(3264,3072),'return to workshop');};
 const operation=(process,ingredients,proof,key,qty)=>{if(match.phase==='wave')guard();assert.equal(command('assembly-process',{unitId:unitId(a),process}).error,null);for(const [k,n] of ingredients)assert.equal(transfer(a,k,'deposit',n).moved,n);for(let t=0;t<2200&&(match.research.volume[proof]<qty||out[key]<qty);t++){if(match.phase==='wave')guard();tick();}assert.ok(match.research.volume[proof]>=qty&&out[key]>=qty,'actual '+process+' batch delivered');};
 operation('contact',[['copper',2],['tin',2]],'contactDelivered','contact',4);assert.equal(transfer(out,'contact','withdraw',4).moved,4);
 operation('circuit',[['silicon',2],['wire',2],['contact',2]],'circuitDelivered','circuit',2);
 operation('cell',[['sulfur',2],['resonite',2],['contact',2],['metal',2]],'cellDelivered','cell',2);
 assert.ok(match.research.volume.cellDelivered>=2&&match.research.volume.circuitDelivered>=2);
 console.log('CAMPAIGN_ELECTRONICS',JSON.stringify({contact:match.research.volume.contactDelivered,circuit:match.research.volume.circuitDelivered,cell:match.research.volume.cellDelivered,core:match.coreHealth,health:player.health}));
 }else if(stage==='fortify-industry'){
 assert.ok(match.coreHealth>100&&volumeDepth(world,actor.position)<25);
 const freight=unitAt('freight',3200,3008);assert.ok(freight);assert.ok(worksiteWalk(3296,2960),'reach working lift');if(freight.enabled)assert.equal(command('power',{unitId:unitId(freight)}).error,null);
 // Pause industrial disturbance while gathering the actual materials for two
 // replacement defense installations. Existing stations and inventory remain.
 const seek=material=>{const eye=vadd(actor.position,vscale(actor.frame.up,16)),choices=[];for(let i=0;i<32;i++)for(const slope of [-1.4,-1,-.65,-.4,-.2]){const direction=vnorm(vadd(vadd(vscale(actor.frame.right,Math.cos(i*Math.PI/16)),vscale(actor.frame.forward,Math.sin(i*Math.PI/16))),vscale(actor.frame.up,slope))),hit=raycastVolume(world,eye,direction,78);if(!hit||hit.material!==material||vlength(vsub(hit.point,actor.position))>VOLUME_DIG_REACH)continue;const plan=manualVolumeDigPlan(world,hit),d=vlength(vsub(plan.center,actor.position));if(d<35||d>VOLUME_DIG_REACH)continue;let n=0;const lo=plan.center.map(x=>Math.floor((x-plan.radius)/16)),hi=plan.center.map(x=>Math.ceil((x+plan.radius)/16));for(let z=lo[2];z<hi[2];z++)for(let y=lo[1];y<hi[1];y++)for(let x=lo[0];x<hi[0];x++){const q=[(x+.5)*16,(y+.5)*16,(z+.5)*16];if(vlength(vsub(q,plan.center))<=plan.radius&&!world.mined.has([x,y,z].join(':'))&&volumeGeology(world,q)===material&&sampleVolumeDensity(world,q)>0&&sampleVolumeDensityAfterCut(world,q,plan.center,plan.radius)<=0)n++;}if(n)choices.push({direction,n});}return choices.sort((a,b)=>b.n-a.n)[0];};
 const collect=(material,qty)=>{for(let i=0;i<8&&player.bag[material]<qty;i++){const choice=seek(material);if(!choice)break;const before=player.bag[material];assert.equal(command('volume-mine',{direction:choice.direction}).error,null);for(let t=0;t<45&&player.bag[material]===before&&player.volumeMine;t++)tick();assert.equal(command('volume-mine-stop').error,null);console.log('FORTIFY_SURFACE_CUT',JSON.stringify({material,amount:player.bag[material],expected:choice.n,core:match.coreHealth,health:player.health}));}};
 for(const [x,y] of [[3392,2848],[3360,2720],[3296,2720],[3136,2688],[3072,2848],[3040,2848],[2944,2880]]){if(player.bag.ore>=10&&player.bag.crystal>=2)break;if(!worksiteWalk(x,y))continue;collect('crystal',2);collect('ore',10);}

 assert.ok(player.bag.ore>=10&&player.bag.crystal>=2,'actual finite resources for new defenses');
 assert.ok(worksiteWalk(3120,2920),'return to raw processing');const f=unitAt('furnace',3104,2976),out=unitAt('crate',3040,2944);assert.ok(f&&out&&f.powered);
 let fed=0;
 for(let t=0;t<2600&&player.bag.metal<10;t++){if(t%20===0){const n=Math.min(player.bag.ore,10-fed,8-(f.ore??0));if(n>0)fed+=transfer(f,'ore','deposit',n).moved??0;if(out.metal>0)transfer(out,'metal','withdraw',Math.min(out.metal,10-player.bag.metal));}tick();}
 assert.ok(player.bag.metal>=10&&fed>=10,'actual ceramic output for defenses');assert.equal(command('craft',{kind:'turret',quantity:2}).moved,2);
 const place=async(target,pads)=>{for(const [x,y] of pads){const p={...unit('turret',x,y),volumeGrid:true};if(!volumePlacementLevel(world,p)||match.units.some(u=>volumeFootprintsOverlap(u,p)))continue;if(!worksiteWalk(x+80,y+32))continue;const r=command('build',{kind:'turret',x,y,dir:0,portLane:0});if(!r.error){const q=unitAt('turret',x,y);if(q.powered)return q;}}return null;};
 const a=await place('industry',[[3136,3040],[3136,3072],[3136,3104],[3104,3104],[3072,3136],[3200,3072],[3200,3136],[3136,3200],[3072,3200]]);
 assert.ok(a,'additional actual powered local defense');
 const b=await place('core',[[2816,3200],[2848,3200],[2816,3232],[2880,3200],[2944,3200],[3008,3200],[3008,3136],[2944,3136]]);
 assert.ok(b,'additional actual powered core defense');
 assert.ok(worksiteWalk(3120,2920),'service repair stocks');for(const p of match.units.filter(u=>u.kind==='repairbay'&&u.hp>0)){if(p.stone<8&&player.bag.stone>=3){if(transfer(p,'stone','deposit',Math.min(8-p.stone,player.bag.stone)).error==='out-of-range'){if(worksiteWalk(p.x+p.w+16,p.y+p.h/2))transfer(p,'stone','deposit',Math.min(8-p.stone,player.bag.stone));}}}
 assert.ok(worksiteWalk(3296,2960),'resume lift');if(!freight.enabled)assert.equal(command('power',{unitId:unitId(freight)}).error,null);assert.ok(freight.powered&&a.powered&&b.powered);
 assert.ok(worksiteWalk(3120,2920),'return service route');
 console.log('CAMPAIGN_FORTIFY_INDUSTRY',JSON.stringify({a:[a.x,a.y],b:[b.x,b.y],health:player.health,core:match.coreHealth}));
 }else if(stage==='recover-industry'){
 assert.ok(match.volumeHaul?.head&&match.coreHealth>100&&volumeDepth(world,actor.position)<25);
 if(match.phase==='wave'){assert.ok(worksiteWalk(3296,2960),'approach actual remaining industry raiders');for(let t=0;t<1000&&match.phase==='wave';t++){if(t%30===0){const enemy=[...match.volumeCombat.enemies.values()].filter(e=>e.raid&&e.health>0).sort((a,b)=>vlength(vsub(a.actor.position,actor.position))-vlength(vsub(b.actor.position,actor.position)))[0];if(enemy){const d=vsub(enemy.actor.position,actor.position);if(vlength(d)>80)walk(vadd(actor.position,vscale(vnorm(d),Math.min(50,vlength(d)-50))),18);}}tick();}assert.ok(match.phase!=='wave','clear actual raid at worksite before rebuilding');}
 assert.ok(worksiteWalk(3192,2920),'approach lost raw-processing line');
 const furnace=unitAt('furnace',3104,2976)??build('furnace',3104,2976,3),feeder=unitAt('feeder',3168,2976)??build('feeder',3168,2976,2),store=unitAt('crate',3200,2976)??build('crate',3200,2976,0);
 assert.equal(command('filter',{unitId:unitId(feeder),resource:'auto'}).error,null);assert.ok(furnace.powered&&store.powered&&feeder.powered);
 assert.ok(worksiteWalk(3296,2960),'approach freight landing');
 const freight=unitAt('freight',3200,3008)??build('freight',3200,3008,0),b1=unitAt('belt',3264,3008)??build('belt',3264,3008,3),b2=unitAt('belt',3264,2976)??build('belt',3264,2976,2);assert.ok(freight.powered&&b1.powered&&b2.powered);
 let repair=unitAt('repairbay',3072,3104);
 assert.ok(worksiteWalk(3264,3072),'reach southern maintenance site');
 const pads=[];for(let x=3072;x<=3424;x+=32)for(let y=2848;y<=3136;y+=32)pads.push([x,y]);pads.sort((a,b)=>Math.hypot(a[0]-3264,a[1]-3008)-Math.hypot(b[0]-3264,b[1]-3008));
 for(const [x,y] of repair?[]:pads){
  const p={...unit('repairbay',x,y,0),volumeGrid:true};
  if(!volumePlacementLevel(world,p)||match.units.some(u=>volumeFootprintsOverlap(u,p)))continue;
  if(x===3136&&y===3040||x===3136&&y===3072||x===3136&&y===3104||x===3104&&y===3104)continue;
  if(!worksiteWalk(x+80,y+32))continue;
  const r=command('build',{kind:'repairbay',x,y,dir:0,portLane:0});
  if(!r.error){repair=unitAt('repairbay',x,y);break;}
  console.log('RECOVERY_PAD_REJECTED',JSON.stringify({x,y,error:r.error}));
 }
 assert.ok(repair&&repair.powered,'additional repair at industrial site, not core');
 assert.ok(worksiteWalk(repair.x+repair.w+16,repair.y+repair.h/2),'approach actual maintenance node');
 const supply=transfer(repair,'stone','deposit',8);assert.ok(supply.moved>=3,'real finite patch stock');
 assert.ok(worksiteWalk(3296,2960),'return freight access');
 const before=match.research.volume.autoHauled;let cleared=0;const actualArrival=()=>[store,freight,b1,b2,feeder,furnace].some(p=>Object.values(p.volumeAutoWitness??{}).some(n=>n>0));
 for(let i=0;i<3200&&!actualArrival();i++){if(i%40===0){for(const k of ['stone','ore','crystal','cuprite','cassiterite','sulfur','ice'])if((store[k]??0)>=8)cleared+=transfer(store,k,'withdraw',Math.min(store[k],24)).moved??0;}tick();}
 console.log('RECOVERY_FINAL',JSON.stringify({haul:match.volumeHaul.capsule.mode,buffer:match.volumeHaul.head.buffer,head:match.volumeHaul.head.reason,units:[store,freight,b1,b2,feeder,furnace,repair].map(p=>({kind:p.kind,x:p.x,y:p.y,hp:p.hp,powered:p.powered,hematite:p.hematite,stone:p.stone,tag:p.volumeAutoWitness})),actualArrival:actualArrival()}));
 assert.ok(actualArrival(),'restored physical automatic delivery');
 assert.ok([furnace,feeder,store,freight,b1,b2,repair].every(p=>match.units.includes(p)&&p.hp>0),'rebuilt structures remain intact');
 console.log('CAMPAIGN_INDUSTRY_RECOVERY',JSON.stringify({before,after:match.research.volume.autoHauled,repair:[repair.x,repair.y,repair.stone],cleared,core:match.coreHealth,health:player.health}));
 }else if(stage==='restore-haul'){
 assert.ok(match.volumeHaul?.head&&match.coreHealth>100);
 assert.ok(worksiteWalk(3296,2960),'approach lost freight station');
 const store=unitAt('crate',3200,2976)??build('crate',3200,2976,0),freight=unitAt('freight',3200,3008)??build('freight',3200,3008,0),belt1=unitAt('belt',3264,3008)??build('belt',3264,3008,3),belt2=unitAt('belt',3264,2976)??build('belt',3264,2976,2);if(!freight.enabled)assert.equal(command('power',{unitId:unitId(freight)}).error,null);assert.ok(store.powered&&freight.powered&&belt1.powered&&belt2.powered);
 let collected=0;for(let i=0;i<3200&&player.bag.resonite<8;i++){if(i%20===0){const waste=store.stone??0;if(waste>=8)transfer(store,'stone','withdraw',Math.min(waste,24));if(store.resonite>0){const r=transfer(store,'resonite','withdraw',store.resonite);collected+=r.moved??0;}}tick();}
 console.log('CAMPAIGN_RESTORED_HAUL',JSON.stringify({collected,graphite:player.bag.resonite,core:match.coreHealth,head:match.volumeHaul.head.reason,buffer:match.volumeHaul.head.buffer}));
 assert.ok(player.bag.resonite>=2,'actual graphite from restored physical freight');
 }else if(stage==='quartz-and-tin'){
 assert.ok(player.bag.cassiterite>=8&&player.bag.sulfur>=4&&match.coreHealth>100);const freight=unitAt('freight',3200,3008);if(freight?.enabled){assert.ok(worksiteWalk(3296,2960),'reach lift for temporary quiet');assert.equal(command('power',{unitId:unitId(freight)}).error,null);}
 const seek=()=>{const eye=vadd(actor.position,vscale(actor.frame.up,16)),choices=[];for(let i=0;i<32;i++)for(const slope of [-1.4,-1,-.65,-.4,-.2]){const direction=vnorm(vadd(vadd(vscale(actor.frame.right,Math.cos(i*Math.PI/16)),vscale(actor.frame.forward,Math.sin(i*Math.PI/16))),vscale(actor.frame.up,slope))),hit=raycastVolume(world,eye,direction,78);if(!hit||hit.material!=='crystal')continue;const plan=manualVolumeDigPlan(world,hit),d=vlength(vsub(plan.center,actor.position));if(d<35||d>VOLUME_DIG_REACH)continue;let n=0;const lo=plan.center.map(x=>Math.floor((x-plan.radius)/16)),hi=plan.center.map(x=>Math.ceil((x+plan.radius)/16));for(let z=lo[2];z<hi[2];z++)for(let y=lo[1];y<hi[1];y++)for(let x=lo[0];x<hi[0];x++){const q=[(x+.5)*16,(y+.5)*16,(z+.5)*16];if(vlength(vsub(q,plan.center))<=plan.radius&&!world.mined.has([x,y,z].join(':'))&&volumeGeology(world,q)==='crystal'&&sampleVolumeDensity(world,q)>0&&sampleVolumeDensityAfterCut(world,q,plan.center,plan.radius)<=0)n++;}if(n)choices.push({direction,n});}return choices.sort((a,b)=>b.n-a.n)[0];};
 for(const [x,y] of [[3264,2784],[3296,2720],[3360,2720],[3392,2848],[3136,2688],[3072,2848]]){if(player.bag.crystal>=8)break;if(!worksiteWalk(x,y))continue;for(let i=0;i<8&&player.bag.crystal<8;i++){const choice=seek();if(!choice)break;const before=player.bag.crystal;assert.equal(command('volume-mine',{direction:choice.direction}).error,null);for(let t=0;t<45&&player.bag.crystal===before&&player.volumeMine;t++)tick();assert.equal(command('volume-mine-stop').error,null);console.log('QUARTZ_CUT',JSON.stringify({crystal:player.bag.crystal,expected:choice.n,core:match.coreHealth,health:player.health}));}}
 assert.ok(player.bag.crystal>=5,'actual quartz for silicon and later scientific component');
 assert.ok(worksiteWalk(3120,2920),'return to physical process line');const f=unitAt('furnace',3104,2976),out=unitAt('crate',3040,2944);assert.ok(f&&out);if(!f.enabled)assert.equal(command('power',{unitId:unitId(f)}).error,null);assert.ok(f.powered);
 assert.ok(f.cuprite>=0);if(f.cuprite)transfer(f,'cuprite','withdraw',f.cuprite);assert.ok(player.bag.resonite>=8);
 const budget={cassiterite:12,crystal:4,resonite:8},fed={cassiterite:0,crystal:0,resonite:0};
 for(let i=0;i<2400&&(match.research.volume.tinDelivered<6||match.research.volume.siliconDelivered<2);i++){if(i%20===0){for(const k of Object.keys(budget)){const n=Math.min(player.bag[k]-(k==='crystal'?1:0),8-(f[k]??0),budget[k]-fed[k]);if(n>0)fed[k]+=transfer(f,k,'deposit',n).moved??0;}}tick();}
 console.log('TIN_SILICON_FINAL',JSON.stringify({tin:match.research.volume.tinDelivered,silicon:match.research.volume.siliconDelivered,core:match.coreHealth,phase:match.phase,furnace:{hp:f.hp,powered:f.powered,process:f.process,cassiterite:f.cassiterite,crystal:f.crystal,resonite:f.resonite,tin:f.tin,silicon:f.silicon},out:{hp:out.hp,tin:out.tin,silicon:out.silicon},bag:player.bag}));
 assert.ok(match.research.volume.tinDelivered>=4&&match.research.volume.siliconDelivered>=2,'actual fresh tin and silicon delivered');
 console.log('CAMPAIGN_TIN_SILICON',JSON.stringify({tin:match.research.volume.tinDelivered,silicon:match.research.volume.siliconDelivered,core:match.coreHealth,health:player.health,quartz:player.bag.crystal}));
 }else if(stage==='departure-ready'){
 const yard=unitAt('missionyard',3616,2656);assert.ok(yard&&yard.missionStage===4&&yard.process==='assembled'&&yard.powered&&match.coreHealth>=100);
 assert.ok(worksiteWalk(3120,2920),'return to main maintenance point');const north=unitAt('crate',3040,2944);if(!unitAt('cooler',2944,3296)&&player.bag.water<4)assert.equal(transfer(north,'water','withdraw',4-player.bag.water).error,null);const repair=unitAt('repairbay',3040,2976);if(repair&&repair.stone<8){const qty=8-repair.stone;assert.equal(transfer(repair,'stone','deposit',qty).moved,qty);}
 // Keep the existing quiet industry state while the actual ecological
 // accumulator falls, rather than resetting it or granting raid immunity.
 waitFor(()=>match.phase==='prepare'&&match.volumeCombat.raidClock<=55000,8000,'quiet ecological recovery before final certification');
 assert.ok(worksiteWalk(3008,3360),'restore cooler partner at its original physical pad');if(!unitAt('machine',3008,3264)&&player.stock.machine>0){const generator=build('machine',3008,3264);assert.ok(generator.powered);}const furnace=unitAt('furnace',2944,3232)??build('furnace',2944,3232,3);if(furnace.ore>0)transfer(furnace,'ore','withdraw',furnace.ore);if(!furnace.enabled)assert.equal(command('power',{unitId:unitId(furnace)}).error,null);assert.ok(furnace.powered);
 assert.ok(worksiteWalk(3040,3360),'stand outside actual cooler pad');const cooler=unitAt('cooler',2944,3296)??build('cooler',2944,3296,0);if(cooler.water<4)assert.equal(transfer(cooler,'water','deposit',4-cooler.water).error,null);assert.ok(cooler&&cooler.powered&&cooler.water===4);waitFor(()=>['standby','cooling'].includes(cooler.process),500,'actual thaw and closed-loop standby');if(cooler.hp<100&&player.bag.stone>=6)command('repair');
 let drill=match.units.find(p=>p.kind==='drill'&&p.hp>0);if(drill){assert.ok(worksiteWalk(drill.x+32,drill.y+80),'reach real existing shallow drill');if(!drill.enabled)assert.equal(command('power',{unitId:unitId(drill)}).error,null);}else{assert.ok(worksiteWalk(2912,2920),'reach real shallow ore pad');drill=build('drill',2816,2944);}assert.ok(drill.powered);assert.equal(command('filter',{unitId:unitId(drill),resource:'ore'}).error,null);
 assert.ok(worksiteWalk(3296,2960),'restore physical freight power');const freight=unitAt('freight',3200,3008);assert.ok(freight);if(!freight.enabled)assert.equal(command('power',{unitId:unitId(freight)}).error,null);assert.ok(freight.powered);
 assert.ok(worksiteWalk(3584,2784),'return to assembled yard');const stages=volumeProgrammeStages(match.research.volume,match.units,{powerOverride:match.powerOverride}),done=stages.filter(s=>s.done).length;console.log('DEPARTURE_READINESS',JSON.stringify({done,total:stages.length,missing:stages.filter(s=>!s.done).map(s=>[s.name,s.requirements.filter(r=>!r.done).map(r=>r.label)]),core:match.coreHealth,yard:yard.hp,cooler:cooler.process,clock:match.volumeCombat.raidClock}));
 assert.equal(done,stages.length-1,'all actual programme requirements except departure');assert.ok(match.phase==='prepare'&&match.coreHealth>=100&&yard.hp>=80&&yard.powered&&['standby','cooling'].includes(cooler.process));
 }else if(stage==='fresh-departure'){
 const yard=unitAt('missionyard',3616,2656);assert.ok(yard&&yard.missionStage===4&&yard.process==='assembled'&&yard.powered);assert.equal(match.research.volume.firstDeparture,0);waitFor(()=>match.units.some(u=>u.kind==='cooler'&&u.hp>0&&u.powered&&u.water>=4&&['cooling','standby'].includes(u.process)),500,'actual cooling resumes after ordinary save reload');
 const stages=volumeProgrammeStages(match.research.volume,match.units,{powerOverride:match.powerOverride});assert.equal(stages.filter(s=>s.done).length,stages.length-1,'complete actual prerequisites');
 assert.equal(command('mission-yard',{unitId:unitId(yard),action:'depart'}).error,'unavailable');assert.equal(command('mission-yard',{unitId:unitId(yard),action:'qualify'}).error,null);waitFor(()=>yard.process==='qualified',1000,'actual stable game certification');assert.equal(match.research.volume.firstDeparture,0);
 assert.equal(command('mission-yard',{unitId:unitId(yard),action:'depart'}).error,null);for(let i=0;i<80;i++)tick();assert.equal(yard.process,'departing');assert.equal(match.research.volume.firstDeparture,0);await writeFile(dest+'.mid.json',JSON.stringify(serializeVolumeMatch(match)));waitFor(()=>yard.process==='departed'&&match.research.volume.firstDeparture===1,1000,'actual game expedition departure');assert.equal(command('mission-yard',{unitId:unitId(yard),action:'depart'}).error,'unavailable');const final=volumeProgrammeStages(match.research.volume,match.units,{powerOverride:match.powerOverride});assert.ok(final.every(s=>s.done));console.log('FRESH_CAMPAIGN_DEPARTED',JSON.stringify({stages:final.length,core:match.coreHealth,health:player.health,firstDeparture:match.research.volume.firstDeparture}));
 }else if(stage==='fresh-departure-resume'){
 const yard=unitAt('missionyard',3616,2656);assert.ok(yard&&yard.process==='departing'&&yard.elapsed>0);assert.equal(match.research.volume.firstDeparture,0);waitFor(()=>yard.process==='departed'&&match.research.volume.firstDeparture===1,1000,'restore actual departure in progress');assert.equal(command('mission-yard',{unitId:unitId(yard),action:'depart'}).error,'unavailable');assert.ok(volumeProgrammeStages(match.research.volume,match.units,{powerOverride:match.powerOverride}).every(s=>s.done));console.log('FRESH_CAMPAIGN_DEPARTURE_RELOAD',JSON.stringify({elapsed:yard.elapsed,core:match.coreHealth,health:player.health,firstDeparture:match.research.volume.firstDeparture}));
 }else if(stage==='assemble-yard'){
 const yard=unitAt('missionyard',3616,2656),out=unitAt('crate',3136,3136);assert.ok(yard&&yard.powered&&yard.missionStage===0&&out);
 const parts={};for(const s of VOLUME_MISSION_STAGES)for(const [k,n] of Object.entries(s.input))parts[k]=(parts[k]??0)+n;for(const [k,n] of Object.entries(parts)){if(k==='steel')continue;assert.equal(transfer(out,k,'withdraw',n).moved,n);}
 assert.ok(worksiteWalk(3120,2920),'approach remaining structural metal stock');const north=unitAt('crate',3040,2944);assert.equal(transfer(north,'steel','withdraw',parts.steel).moved,parts.steel);
 assert.ok(worksiteWalk(3584,2784),'physically carry component lots to expedition yard');
 for(const [k,n] of Object.entries(parts))assert.equal(transfer(yard,k,'deposit',n).moved,n);
 for(let i=0;i<VOLUME_MISSION_STAGES.length;i++){assert.equal(command('mission-yard',{unitId:unitId(yard),action:'start'}).error,null);waitFor(()=>yard.missionStage===i+1,1800,'playable expedition section '+(i+1));console.log('YARD_STAGE_PASS',JSON.stringify({stage:yard.missionStage,core:match.coreHealth,yard:yard.hp,powered:yard.powered,phase:match.phase}));await writeFile(dest+'.stage-'+(i+1)+'.json',JSON.stringify(serializeVolumeMatch(match)));}
 assert.equal(yard.process,'assembled');assert.equal(yard.missionStage,4);console.log('CAMPAIGN_YARD_ASSEMBLY_PASS',JSON.stringify({stage:yard.missionStage,yard:yard.hp,core:match.coreHealth,health:player.health}));
 }else if(['final-components','final-components-resume'].includes(stage)){
 const resume=stage==='final-components-resume';assert.ok(match.units.some(p=>p.kind==='missionyard'&&p.powered&&p.hp>0));const north=unitAt('crate',3040,2944);assert.ok(north);
 if(!resume)for(const [k,n] of [['steel',16],['iron',24],['metal',16],['copper',11],['tin',5],['silicon',1]])assert.equal(transfer(north,k,'withdraw',n).moved,n);
 if(!resume&&player.bag.metal<21){assert.ok(worksiteWalk(3040,3360),'southern ceramic stock');const f=unitAt('furnace',2944,3232);assert.ok(f&&f.metal>=21-player.bag.metal);assert.equal(transfer(f,'metal','withdraw',21-player.bag.metal).error,null);}
 assert.ok(worksiteWalk(3264,3072),'reach physical workshop');const a=unitAt('assembler',3136,3040),out=unitAt('crate',3136,3136);assert.ok(a&&out);if(!a.enabled)assert.equal(command('power',{unitId:unitId(a)}).error,null);assert.ok(a.powered);
 const service=[[3296,3056],[3296,3032],[3296,3008],[3296,2984],[3296,2960],[3280,2944],[3256,2944],[3232,2936],[3216,2920],[3192,2920],[3120,2920],[3088,2920],[3040,2920],[3008,2920],[2976,2920],[2944,2920],[2912,2920],[2880,2920],[2880,2960],[2880,3000]];
 const route=points=>{for(const [x,y] of points)if(!walk(grid(x,y),16))assert.ok(worksiteWalk(x,y),'reachable service route');};
 const guard=()=>{route(service);for(let t=0;t<2200&&match.phase==='wave';t++){if(match.coreHealth<120&&player.bag.stone>=6)command('repair');if(t%50===0){const active=[...match.volumeCombat.enemies.values()].filter(e=>e.raid&&e.health>0).sort((a,b)=>vlength(vsub(a.actor.position,actor.position))-vlength(vsub(b.actor.position,actor.position)));const q=active[0];if(q&&vlength(vsub(q.actor.position,actor.position))>95){const d=vsub(q.actor.position,actor.position);walk(vadd(actor.position,vscale(vnorm(d),Math.min(60,vlength(d)-65))),20);}}tick();}assert.ok(match.phase!=='wave','survive real raid');route(service.slice().reverse());assert.ok(worksiteWalk(3264,3072),'return to workshop');};
 const calmWorkshop=()=>{if(a.enabled)assert.equal(command('power',{unitId:unitId(a)}).error,null);assert.ok(worksiteWalk(2848,3104),'core service during workshop standby');assert.equal(command('industry-hold',{hold:true}).error,null);for(let t=0;t<12000&&(match.volumeCombat.raidClock>20000||match.phase==='wave');t++){if(match.coreHealth<140&&player.bag.stone>=6)command('repair');if(t%50===0&&match.phase==='wave'){const enemy=[...match.volumeCombat.enemies.values()].filter(e=>e.raid&&e.health>0).sort((a,b)=>vlength(vsub(a.actor.position,actor.position))-vlength(vsub(b.actor.position,actor.position)))[0];if(enemy){const d=vsub(enemy.actor.position,actor.position);if(vlength(d)>80&&match.coreHealth>=120)walk(vadd(actor.position,vscale(vnorm(d),Math.min(50,vlength(d)-50))),18);}}tick();}assert.ok(match.phase==='prepare'&&match.volumeCombat.raidClock<=20000);assert.ok(worksiteWalk(3264,3072),'return to workshop');assert.ok(match.units.includes(a)&&match.units.includes(out));if(!a.enabled)assert.equal(command('power',{unitId:unitId(a)}).error,null);};
 calmWorkshop();
 const operation=async(process,ingredients,key,qty)=>{if(match.phase==='wave')guard();const before=out[key]??0,remaining={...ingredients};assert.equal(command('assembly-process',{unitId:unitId(a),process}).error,null);for(let t=0;t<6500&&(out[key]??0)<before+qty;t++){if(match.phase==='wave')guard();if(t%100===0&&match.volumeCombat.raidClock>120000)calmWorkshop();assert.ok(match.units.includes(a)&&match.units.includes(out)&&unitAt('belt',3136,3104),'physical workshop line remains intact');if(t%20===0){for(const k of Object.keys(remaining)){const n=Math.min(remaining[k],player.bag[k],8-(a[k]??0));if(n>0){const r=transfer(a,k,'deposit',n);remaining[k]-=r.moved??0;}}if(t%400===0)console.log('FINAL_COMPONENT_PROGRESS',JSON.stringify({process,stored:out[key],target:before+qty,remaining,core:match.coreHealth}));}tick();}assert.ok((out[key]??0)>=before+qty,'actual '+process+' batch delivered');console.log('FINAL_COMPONENT_BATCH',JSON.stringify({process,qty,storage:out[key],core:match.coreHealth}));await writeFile(dest+'.'+process+'.json',JSON.stringify(serializeVolumeMatch(match)));};
 if(!resume){await operation('wire',{copper:8},'wire',16);assert.equal(transfer(out,'wire','withdraw',13).moved,13);
 await operation('mechanism',{iron:24,metal:12,wire:12},'mechanism',12);}assert.equal(transfer(out,'mechanism','withdraw',8).moved,8);
 await operation('structuralFrame',{steel:16,mechanism:8},'structuralFrame',8);
 await operation('insulation',{metal:8,fiber:4},'insulation',4);
 await operation('seal',{tin:2,membrane:2},'seal',2);
 await operation('contact',{copper:3,tin:3},'contact',6);assert.equal(transfer(out,'contact','withdraw',2).moved,2);
 await operation('circuit',{silicon:1,wire:1,contact:1},'circuit',1);
 await operation('cell',{sulfur:1,resonite:1,contact:1,metal:1},'cell',1);
 assert.ok(out.structuralFrame>=10&&out.mechanism>=4&&out.insulation>=6&&out.seal>=4&&out.wire>=4&&out.contact>=4&&out.circuit>=2&&out.cell>=2&&out.scienceKit>=1);
 console.log('FINAL_COMPONENTS_PASS',JSON.stringify({frame:out.structuralFrame,mechanism:out.mechanism,insulation:out.insulation,seal:out.seal,wire:out.wire,contact:out.contact,circuit:out.circuit,cell:out.cell,science:out.scienceKit,core:match.coreHealth,health:player.health}));
 }else if(stage==='station-components'){
 assert.equal(match.research.volume.firstDeparture,1);assert.ok(!match.research.volume.testAccess);
 assert.ok(worksiteWalk(3120,2920),'reach north storage');const north=unitAt('crate',3040,2944),f=unitAt('furnace',3104,2976);assert.ok(north&&f);
 for(const [k,n] of [['iron',5],['metal',1],['copper',2]])assert.equal(transfer(north,k,'withdraw',n).moved,n);
 assert.ok(worksiteWalk(3192,2920),'reach raw store');assert.equal(transfer(unitAt('crate',3200,2976),'iron','withdraw',1).moved,1);
 assert.ok(worksiteWalk(3040,3360),'reach southern stock');assert.equal(transfer(unitAt('furnace',2944,3232),'iron','withdraw',2).moved,2);
 assert.ok(worksiteWalk(3120,2920),'return to refining line');assert.equal(command('filter',{unitId:unitId(f),resource:'tin'}).error,null);if(!f.enabled)assert.equal(command('power',{unitId:unitId(f)}).error,null);
 assert.equal(transfer(f,'cassiterite','deposit',2).moved,2);assert.equal(transfer(f,'resonite','deposit',1).moved,1);waitFor(()=>north.tin>=1,1600,'ordinary tin');assert.equal(transfer(north,'tin','withdraw',1).moved,1);if(f.enabled)assert.equal(command('power',{unitId:unitId(f)}).error,null);
 assert.ok(worksiteWalk(3264,3072),'reach workshop');const a=unitAt('assembler',3136,3040),out=unitAt('crate',3136,3136);assert.ok(a&&out);if(!a.enabled)assert.equal(command('power',{unitId:unitId(a)}).error,null);
 const operation=(process,ingredients,key,qty)=>{const before=out[key]??0;assert.equal(command('assembly-process',{unitId:unitId(a),process}).error,null);for(const [k,n] of Object.entries(ingredients))assert.equal(transfer(a,k,'deposit',n).moved,n);waitFor(()=>out[key]>=before+qty,2200,'station component '+process);assert.equal(transfer(out,key,'withdraw',qty).moved,qty);console.log('STATION_COMPONENT',JSON.stringify({process,qty,core:match.coreHealth}));};
 operation('wire',{copper:1},'wire',2);operation('mechanism',{iron:4,metal:2,wire:2},'mechanism',2);operation('contact',{copper:1,tin:1},'contact',1);operation('cell',{sulfur:1,resonite:1,contact:1,metal:1},'cell',1);
 for(const [k,n] of Object.entries({iron:4,metal:2,mechanism:2,cell:1}))assert.ok(player.bag[k]>=n,'paid stock '+k);
 assert.ok(worksiteWalk(3584,2784),'return to actual departure yard');
 }else if(stage==='final-tin-processing'){
 assert.ok(player.bag.cassiterite>=6&&player.bag.resonite>=3);
 assert.ok(worksiteWalk(3120,2920),'approach processing site');const f=unitAt('furnace',3104,2976),out=unitAt('crate',3040,2944);assert.ok(f&&out);if(!f.enabled)assert.equal(command('power',{unitId:unitId(f)}).error,null);assert.ok(f.powered);const before=out.tin;
 assert.equal(command('filter',{unitId:unitId(f),resource:'tin'}).error,null);const tinOre=6-(f.cassiterite??0),carbon=3-(f.resonite??0);if(tinOre>0)assert.equal(transfer(f,'cassiterite','deposit',tinOre).moved,tinOre);if(carbon>0)assert.equal(transfer(f,'resonite','deposit',carbon).moved,carbon);
 waitFor(()=>out.tin>=before+3,2000,'fresh actual tin delivered');assert.equal(command('power',{unitId:unitId(f)}).error,null);assert.equal(f.enabled,false);
 console.log('FINAL_TIN_PASS',JSON.stringify({tin:out.tin,core:match.coreHealth,health:player.health,graphite:player.bag.resonite}));
 }else if(stage==='final-refining'){
 assert.ok(player.bag.ore>=14&&player.bag.hematite>=48&&player.bag.cuprite>=20&&player.bag.resonite>=35&&player.bag.crystal>=2);
 const f=unitAt('furnace',3104,2976),out=unitAt('crate',3040,2944);assert.ok(f&&out);assert.equal(command('filter',{unitId:unitId(f),resource:'auto'}).error,null);if(!f.enabled)assert.equal(command('power',{unitId:unitId(f)}).error,null);assert.ok(f.powered);
 const plan={ore:14,hematite:48,cuprite:20,crystal:2,resonite:35},target={metal:14,iron:24,copper:10,silicon:1},before=Object.fromEntries(Object.keys(target).map(k=>[k,out[k]??0]));
 const route=[[3088,2920],[3040,2920],[3008,2920],[2976,2920],[2944,2920],[2912,2920],[2880,2920],[2880,2960],[2880,3000]];
 const guard=()=>{for(const [x,y] of route)if(!walk(grid(x,y),16))assert.ok(worksiteWalk(x,y),'guard route');for(let t=0;t<2200&&match.phase==='wave';t++){if(match.coreHealth<120&&player.bag.stone>=6)command('repair');if(t%50===0){const active=[...match.volumeCombat.enemies.values()].filter(e=>e.raid&&e.health>0).sort((a,b)=>vlength(vsub(a.actor.position,actor.position))-vlength(vsub(b.actor.position,actor.position)));const q=active[0];if(q&&vlength(vsub(q.actor.position,actor.position))>95){const d=vsub(q.actor.position,actor.position);walk(vadd(actor.position,vscale(vnorm(d),Math.min(60,vlength(d)-65))),20);}}tick();}assert.ok(match.phase!=='wave','real raid survived');for(const [x,y] of [...route.slice().reverse(),[3120,2920]])if(!walk(grid(x,y),16))assert.ok(worksiteWalk(x,y),'return process service');};
 const done=()=>Object.entries(target).every(([k,n])=>(out[k]??0)>=before[k]+n);
 const calm=()=>{if(f.enabled)assert.equal(command('power',{unitId:unitId(f)}).error,null);assert.ok(worksiteWalk(2848,3104),'core service during mill standby');assert.equal(command('industry-hold',{hold:true}).error,null);for(let t=0;t<12000&&(match.volumeCombat.raidClock>20000||match.phase==='wave');t++){if(match.coreHealth<140&&player.bag.stone>=6)command('repair');if(t%50===0&&match.phase==='wave'){const enemy=[...match.volumeCombat.enemies.values()].filter(e=>e.raid&&e.health>0).sort((a,b)=>vlength(vsub(a.actor.position,actor.position))-vlength(vsub(b.actor.position,actor.position)))[0];if(enemy){const d=vsub(enemy.actor.position,actor.position);if(vlength(d)>80&&match.coreHealth>=120)walk(vadd(actor.position,vscale(vnorm(d),Math.min(50,vlength(d)-50))),18);}}tick();}assert.ok(match.phase==='prepare'&&match.volumeCombat.raidClock<=20000);assert.ok(worksiteWalk(3120,2920),'return to refining line');assert.ok(match.units.includes(f)&&match.units.includes(out));if(!f.enabled)assert.equal(command('power',{unitId:unitId(f)}).error,null);};
 calm();
 for(const [product,ingredients] of [['metal',{ore:14}],['iron',{hematite:48,resonite:24}],['copper',{cuprite:20,resonite:10}],['silicon',{crystal:2,resonite:1}]]){
  assert.equal(command('filter',{unitId:unitId(f),resource:product}).error,null);const remaining={...ingredients};
  for(let i=0;i<12000&&(out[product]??0)<before[product]+target[product];i++){if(match.phase==='wave')guard();if(i%100===0&&match.volumeCombat.raidClock>120000)calm();assert.ok(match.units.includes(f)&&match.units.includes(out)&&unitAt('belt',3104,2944),'actual physical output intact');if(i%20===0){for(const k of Object.keys(remaining)){const n=Math.min(remaining[k],player.bag[k],8-(f[k]??0));if(n>0)remaining[k]-=transfer(f,k,'deposit',n).moved??0;}const repair=unitAt('repairbay',3040,2976);if(repair&&repair.stone<3&&player.bag.stone>=6)transfer(repair,'stone','deposit',6);}tick();}
  assert.ok((out[product]??0)>=before[product]+target[product],'actual selected product delivered');console.log('FINAL_SELECTED_BATCH',JSON.stringify({product,qty:out[product]-before[product],core:match.coreHealth,health:player.health}));await writeFile(dest+'.'+product+'.json',JSON.stringify(serializeVolumeMatch(match)));
 }
 assert.ok(done(),'all real final refining batches delivered');
 console.log('FINAL_REFINING_PASS',JSON.stringify({iron:out.iron,metal:out.metal,copper:out.copper,silicon:out.silicon,core:match.coreHealth,health:player.health}));
 }else if(stage==='final-surface-supply'){
 assert.ok(player.bag.hematite>=48&&player.bag.resonite>=36&&player.bag.cuprite>=20&&match.coreHealth>100);
 const seek=material=>{const eye=vadd(actor.position,vscale(actor.frame.up,16)),choices=[];for(let i=0;i<32;i++)for(const slope of [-1.4,-1,-.65,-.4,-.2]){const direction=vnorm(vadd(vadd(vscale(actor.frame.right,Math.cos(i*Math.PI/16)),vscale(actor.frame.forward,Math.sin(i*Math.PI/16))),vscale(actor.frame.up,slope))),hit=raycastVolume(world,eye,direction,78);if(!hit||hit.material!==material||vlength(vsub(hit.point,actor.position))>VOLUME_DIG_REACH)continue;const plan=manualVolumeDigPlan(world,hit),d=vlength(vsub(plan.center,actor.position));if(d<35||d>VOLUME_DIG_REACH)continue;let n=0;const lo=plan.center.map(x=>Math.floor((x-plan.radius)/16)),hi=plan.center.map(x=>Math.ceil((x+plan.radius)/16));for(let z=lo[2];z<hi[2];z++)for(let y=lo[1];y<hi[1];y++)for(let x=lo[0];x<hi[0];x++){const q=[(x+.5)*16,(y+.5)*16,(z+.5)*16];if(vlength(vsub(q,plan.center))<=plan.radius&&!world.mined.has([x,y,z].join(':'))&&volumeGeology(world,q)===material&&sampleVolumeDensity(world,q)>0&&sampleVolumeDensityAfterCut(world,q,plan.center,plan.radius)<=0)n++;}if(n)choices.push({direction,n});}return choices.sort((a,b)=>b.n-a.n)[0];};
 const collect=(material,qty)=>{for(let i=0;i<8&&player.bag[material]<qty;i++){const choice=seek(material);if(!choice)break;const before=player.bag[material];assert.equal(command('volume-mine',{direction:choice.direction}).error,null);for(let t=0;t<45&&player.bag[material]===before&&player.volumeMine;t++)tick();assert.equal(command('volume-mine-stop').error,null);console.log('FINAL_SURFACE_CUT',JSON.stringify({material,amount:player.bag[material],expected:choice.n,core:match.coreHealth,health:player.health}));}};
 for(const [x,y] of [[3392,2848],[3360,2720],[3296,2720],[3136,2688],[3072,2848],[3040,2848],[2944,2880]]){if(player.bag.ore>=14&&player.bag.crystal>=2)break;if(!worksiteWalk(x,y))continue;collect('crystal',2);collect('ore',14);}
 assert.ok(player.bag.ore>=12&&player.bag.crystal>=2&&player.bag.fiber>=4,'physical surface supply for final component lots');assert.ok(worksiteWalk(3120,2920),'return to industrial storage');
 console.log('FINAL_SUPPLY_PASS',JSON.stringify({ore:player.bag.ore,quartz:player.bag.crystal,fiber:player.bag.fiber,graphite:player.bag.resonite,hematite:player.bag.hematite,cuprite:player.bag.cuprite,core:match.coreHealth,health:player.health}));
 }else if(stage==='place-yard'){
 assert.equal(player.stock.missionyard,1);assert.ok(match.coreHealth>100);
 assert.ok(worksiteWalk(3520,2752),'approach naturally suitable expedition yard shelf');
 const generator=build('machine',3552,2688);assert.ok(generator.powered);assert.ok(worksiteWalk(3584,2784),'stand clear of yard footprint');
 const yard=build('missionyard',3616,2656,0);assert.ok(yard.powered);
 assert.ok(worksiteWalk(3584,2848),'approach remote maintenance pad');const repair=build('repairbay',3648,2784);assert.ok(repair.powered);assert.equal(transfer(repair,'stone','deposit',8).moved,8);
 console.log('CAMPAIGN_YARD_PLACED',JSON.stringify({x:yard.x,y:yard.y,hp:yard.hp,powered:yard.powered,core:match.coreHealth,health:player.health}));
 }else if(stage==='gather-fiber'||stage==='station-medical-supplies'){
 assert.ok(match.coreHealth>100&&volumeDepth(world,actor.position)<25);
 for(let i=0;i<12&&player.bag.fiber<4;i++){
  const trees=[...match.natureById.entries()].filter(([,p])=>p.kind==='tree'&&p.hp>0).map(([id,p])=>({id,p,point:volumeUnitCenter(world,p)})).filter(t=>t.point).sort((a,b)=>vlength(vsub(a.point,actor.position))-vlength(vsub(b.point,actor.position)));
  let done=false;for(const {id,p,point} of trees.slice(0,20)){const pads=[[p.x-32,p.y+16],[p.x+64,p.y+16],[p.x+16,p.y-32],[p.x+16,p.y+64]];for(const [x,y] of pads){if(!worksiteWalk(x,y)||volumeDistanceToFootprint(actor.position,p,world.radius)>=65)continue;const before=player.bag.fiber,direction=vnorm(vsub(vadd(point,vscale(vnorm(point),16)),vadd(actor.position,vscale(actor.frame.up,16))));const r=command('volume-mine',{targetId:id,direction});if(r.error)continue;for(let t=0;t<80&&player.bag.fiber===before;t++)tick();command('volume-mine-stop');if(player.bag.fiber>before){done=true;console.log('CAMPAIGN_FIBER_HARVEST',JSON.stringify({fiber:player.bag.fiber,tree:id,core:match.coreHealth}));break;}}if(done)break;}if(!done)break;
 }
 assert.ok(player.bag.fiber>=2,'actual surface fiber');
 assert.ok(worksiteWalk(3120,2920),'return to structural material storage');
 if(stage==='station-medical-supplies'){assert.equal(match.research.volume.firstDeparture,1);const north=unitAt('crate',3040,2944);assert.ok(north);assert.equal(transfer(north,'water','withdraw',1).moved,1);assert.ok(worksiteWalk(3584,2784),'return to actual departure yard');}
 }else if(stage==='structural-unlock'){
 assert.ok(match.research.volume.steelDelivered>=8&&player.bag.fiber>=2&&player.bag.crystal>=1);const north=unitAt('crate',3040,2944);assert.ok(north);
 for(const [k,n] of [['steel',10],['iron',6],['metal',11],['tin',2]])assert.equal(transfer(north,k,'withdraw',n).moved,n);
 assert.ok(worksiteWalk(3264,3072),'reach physical workshop');const a=unitAt('assembler',3136,3040),out=unitAt('crate',3136,3136);assert.ok(a&&out);if(!a.enabled)assert.equal(command('power',{unitId:unitId(a)}).error,null);assert.ok(a.powered);
 const service=[[3296,3056],[3296,3032],[3296,3008],[3296,2984],[3296,2960],[3280,2944],[3256,2944],[3232,2936],[3216,2920],[3192,2920],[3120,2920],[3088,2920],[3040,2920],[3008,2920],[2976,2920],[2944,2920],[2912,2920],[2880,2920],[2880,2960],[2880,3000]];
 const route=points=>{for(const [x,y] of points)if(!walk(grid(x,y),16))assert.ok(worksiteWalk(x,y),'reachable service route');};
 const guard=()=>{route(service);for(let t=0;t<2200&&match.phase==='wave';t++){if(match.coreHealth<120&&player.bag.stone>=6)command('repair');if(t%50===0){const active=[...match.volumeCombat.enemies.values()].filter(e=>e.raid&&e.health>0).sort((a,b)=>vlength(vsub(a.actor.position,actor.position))-vlength(vsub(b.actor.position,actor.position)));const q=active[0];if(q&&vlength(vsub(q.actor.position,actor.position))>95){const d=vsub(q.actor.position,actor.position);walk(vadd(actor.position,vscale(vnorm(d),Math.min(60,vlength(d)-65))),20);}}tick();}assert.ok(match.phase!=='wave','survive real raid');route(service.slice().reverse());assert.ok(worksiteWalk(3264,3072),'return to workshop');};
 const operation=(process,ingredients,key,qty)=>{if(match.phase==='wave')guard();const before=out[key]??0;assert.equal(command('assembly-process',{unitId:unitId(a),process}).error,null);for(const [k,n] of ingredients)assert.equal(transfer(a,k,'deposit',n).moved,n);for(let t=0;t<2200&&(out[key]??0)<before+qty;t++){if(match.phase==='wave')guard();tick();}assert.ok((out[key]??0)>=before+qty,'actual '+process+' batch delivered');console.log('STRUCTURAL_BATCH',JSON.stringify({process,qty,storage:out[key],core:match.coreHealth}));};
 assert.equal(transfer(out,'wire','withdraw',3).moved,3);
 operation('mechanism',[['iron',6],['metal',3],['wire',3]],'mechanism',3);
 assert.equal(transfer(out,'mechanism','withdraw',4).moved,4);
 operation('structuralFrame',[['steel',8],['mechanism',4]],'structuralFrame',4);
 operation('insulation',[['metal',4],['fiber',2]],'insulation',2);
 operation('seal',[['tin',2],['membrane',2]],'seal',2);
 assert.equal(transfer(out,'circuit','withdraw',1).moved,1);assert.equal(transfer(out,'cell','withdraw',1).moved,1);
 operation('scienceKit',[['circuit',1],['cell',1],['crystal',1]],'scienceKit',1);
 assert.ok(match.research.volume.frameDelivered>=4&&match.research.volume.insulationDelivered>=2&&match.research.volume.sealDelivered>=2&&match.research.volume.scienceKitDelivered>=1);
 assert.equal(transfer(out,'structuralFrame','withdraw',2).moved,2);assert.equal(transfer(out,'mechanism','withdraw',1).moved,1);
 const result=command('craft',{kind:'missionyard',quantity:1});assert.equal(result.error,null);assert.equal(player.stock.missionyard,1);console.log('CAMPAIGN_STRUCTURAL_UNLOCK',JSON.stringify({frames:match.research.volume.frameDelivered,insulation:match.research.volume.insulationDelivered,seal:match.research.volume.sealDelivered,science:match.research.volume.scienceKitDelivered,yard:player.stock.missionyard,core:match.coreHealth,health:player.health}));
 }else if(stage==='steel-bulk'){
 assert.ok(match.research.volume.cellDelivered>=2&&match.research.volume.circuitDelivered>=2&&player.bag.resonite>=30);assert.ok(worksiteWalk(3120,2920),'approach powered structural refining line');
 const f=unitAt('furnace',3104,2976),out=unitAt('crate',3040,2944);assert.ok(f&&out&&out.iron>=60);assert.equal(transfer(out,'iron','withdraw',60).moved,60);assert.equal(command('filter',{unitId:unitId(f),resource:'steel'}).error,null);if(!f.enabled)assert.equal(command('power',{unitId:unitId(f)}).error,null);assert.ok(f.powered);
 const route=[[3088,2920],[3040,2920],[3008,2920],[2976,2920],[2944,2920],[2912,2920],[2880,2920],[2880,2960],[2880,3000]];
 const guard=()=>{for(const [x,y] of route)if(!walk(grid(x,y),16))assert.ok(worksiteWalk(x,y),'guard route');for(let t=0;t<2200&&match.phase==='wave';t++){if(match.coreHealth<120&&player.bag.stone>=6)command('repair');if(t%50===0){const active=[...match.volumeCombat.enemies.values()].filter(e=>e.raid&&e.health>0).sort((a,b)=>vlength(vsub(a.actor.position,actor.position))-vlength(vsub(b.actor.position,actor.position)));const q=active[0];if(q&&vlength(vsub(q.actor.position,actor.position))>95){const d=vsub(q.actor.position,actor.position);walk(vadd(actor.position,vscale(vnorm(d),Math.min(60,vlength(d)-65))),20);}}tick();}assert.ok(match.phase!=='wave','real raid survived');for(const [x,y] of [...route.slice().reverse(),[3120,2920]])if(!walk(grid(x,y),16))assert.ok(worksiteWalk(x,y),'return process service');};
 const before=out.steel??0;
 const quietSteel=()=>{if(f.enabled)assert.equal(command('power',{unitId:unitId(f)}).error,null);assert.ok(worksiteWalk(2848,3104),'core service during mill standby');assert.equal(command('industry-hold',{hold:true}).error,null);for(let t=0;t<12000&&(match.volumeCombat.raidClock>20000||match.phase==='wave');t++){if(match.coreHealth<140&&player.bag.stone>=6)command('repair');if(t%50===0){for(const p of match.units.filter(u=>u.kind==='repairbay'&&u.hp>0&&u.powered&&(u.stone??0)<3))if(player.bag.stone>=3)transfer(p,'stone','deposit',Math.min(8-p.stone,player.bag.stone));if(match.phase==='wave'){const enemy=[...match.volumeCombat.enemies.values()].filter(e=>e.raid&&e.health>0).sort((a,b)=>vlength(vsub(a.actor.position,actor.position))-vlength(vsub(b.actor.position,actor.position)))[0];if(enemy){const d=vsub(enemy.actor.position,actor.position);if(vlength(d)>80&&match.coreHealth>=120)walk(vadd(actor.position,vscale(vnorm(d),Math.min(50,vlength(d)-50))),18);}}}tick();}assert.ok(match.phase==='prepare'&&match.volumeCombat.raidClock<=20000,'actual quiet interval');assert.ok(worksiteWalk(3120,2920),'return to refining line');assert.ok(match.units.includes(f)&&match.units.includes(out));if(!f.enabled)assert.equal(command('power',{unitId:unitId(f)}).error,null);console.log('STEEL_QUIET_WINDOW',JSON.stringify({clock:match.volumeCombat.raidClock,core:match.coreHealth,steel:out.steel}));};
 quietSteel();
 for(let i=0;i<13000&&(out.steel??0)<before+30;i++){if(match.phase==='wave')guard();if(i%100===0&&match.volumeCombat.raidClock>120000)quietSteel();if(!match.units.includes(f)||!match.units.includes(out)||!unitAt('belt',3104,2944)){console.log('STEEL_ROUTE_LOSS',JSON.stringify({f:f.hp,out:out.hp,core:match.coreHealth}));break;}if(i%20===0){for(const k of ['iron','resonite']){const n=Math.min(player.bag[k],8-(f[k]??0));if(n>0)transfer(f,k,'deposit',n);}const repair=unitAt('repairbay',3040,2976);if(repair&&repair.stone<3&&player.bag.stone>=6)transfer(repair,'stone','deposit',6);if(i%400===0)console.log('STEEL_PROGRESS',JSON.stringify({time:match.time,core:match.coreHealth,steel:out.steel,bagIron:player.bag.iron,bagCarbon:player.bag.resonite}));}tick();}
 console.log('STEEL_FINAL',JSON.stringify({f:{hp:f.hp,powered:f.powered,filter:f.filter,iron:f.iron,resonite:f.resonite,steel:f.steel},out:{hp:out.hp,steel:out.steel},belt:unitAt('belt',3104,2944)?.hp,core:match.coreHealth}));
 assert.ok((out.steel??0)>=before+30&&match.research.volume.steelDelivered>=8,'actual structural metal series delivered');
 if(f.resonite>0)transfer(f,'resonite','withdraw',f.resonite);
 console.log('CAMPAIGN_STEEL_PASS',JSON.stringify({steel:out.steel,core:match.coreHealth,health:player.health,graphite:player.bag.resonite}));
 }else if(stage==='bulk-refining'){
 assert.ok(player.bag.resonite>=40&&player.bag.hematite>=40&&match.coreHealth>100);
 assert.ok(worksiteWalk(3120,2920),'approach powered mineral line');
 const f=unitAt('furnace',3104,2976),out=unitAt('crate',3040,2944);assert.ok(f&&out);if(!f.enabled)assert.equal(command('power',{unitId:unitId(f)}).error,null);assert.ok(f.powered);
 const initialIron=out.iron,initialMetal=out.metal,route=[[3088,2920],[3040,2920],[3008,2920],[2976,2920],[2944,2920],[2912,2920],[2880,2920],[2880,2960],[2880,3000]];
 const guard=()=>{for(const [x,y] of route)if(!walk(grid(x,y),16))assert.ok(worksiteWalk(x,y),'guard route');for(let t=0;t<2200&&match.phase==='wave';t++){if(match.coreHealth<120&&player.bag.stone>=6)command('repair');if(t%50===0){const active=[...match.volumeCombat.enemies.values()].filter(e=>e.raid&&e.health>0).sort((a,b)=>vlength(vsub(a.actor.position,actor.position))-vlength(vsub(b.actor.position,actor.position)));const q=active[0];if(q&&vlength(vsub(q.actor.position,actor.position))>95){const d=vsub(q.actor.position,actor.position);walk(vadd(actor.position,vscale(vnorm(d),Math.min(60,vlength(d)-65))),20);}}tick();}assert.ok(match.phase!=='wave','real raid survived');for(const [x,y] of [...route.slice().reverse(),[3120,2920]])if(!walk(grid(x,y),16))assert.ok(worksiteWalk(x,y),'return process service');};
 for(let i=0;i<12000;i++){if(match.phase==='wave')guard();if(i%20===0){for(const k of ['ore','hematite','resonite']){const n=Math.min(player.bag[k],8-(f[k]??0));if(n>0)transfer(f,k,'deposit',n);}const repair=unitAt('repairbay',3040,2976);if(repair&&repair.stone<3&&player.bag.stone>=6)transfer(repair,'stone','deposit',6);if(i%400===0)console.log('BULK_REFINING_PROGRESS',JSON.stringify({time:match.time,core:match.coreHealth,iron:out.iron,metal:out.metal,bagHematite:player.bag.hematite,bagCarbon:player.bag.resonite}));}
  tick();if(player.bag.hematite<2&&f.hematite<2&&f.iron===0&&out.iron>=initialIron+30&&out.metal>=initialMetal+13)break;}
 assert.ok(out.iron>=initialIron+30&&out.metal>=initialMetal+13,'actual finite large refining batches delivered');
 if(f.resonite>0)transfer(f,'resonite','withdraw',f.resonite);
 console.log('CAMPAIGN_BULK_REFINING_PASS',JSON.stringify({iron:out.iron,metal:out.metal,graphite:player.bag.resonite,core:match.coreHealth,health:player.health}));
 }else if(['escape-bulk','escape-graphite','escape-final'].includes(stage)){
 assert.ok(player.bag.resonite>=30&&(stage==='escape-graphite'||player.bag.hematite>=36)&&volumeDepth(world,actor.position)>100);
 const mouth=world.mouth,loop=mouth.branches.find(b=>b.id==='loop'),surfacePath=stage==='escape-final'?[...mouth.branches.find(b=>b.id==='side').path.slice(0,2).reverse(),...mouth.tunnel.slice(1,5).reverse(),mouth.approach]:stage==='escape-graphite'?[mouth.branches.find(b=>b.id==='side').path[0],...mouth.tunnel.slice(1,5).reverse(),mouth.approach]:[...mouth.tunnel.slice(1,6).reverse(),mouth.approach];
 // Explore physically available edge of the mined gallery before resorting
 // to the existing finite cave-fill tool. No teleport or coordinate edits.
 // Propose a local 3-D route on genuinely supported terrain. Unlike the
 // surface-only walker, reaching a chart coordinate on the floor below is
 // not arrival. Every proposed step is still performed via game movement.
 const caveDetour=goal=>{
  const origin=[...actor.position],frame=actor.frame,size=16,blocked=new Set(),key=p=>p.map(v=>Math.round(v/8)).join(':'),distance=p=>vlength(vsub(goal,p));
  for(let retry=0;retry<5;retry++){
   const open=[{point:[...actor.position],cost:0,path:[],score:distance(actor.position)}],best=new Map([[key(actor.position),0]]);let route=null;
   for(let i=0;open.length&&i<3500;i++){
    open.sort((a,b)=>a.score-b.score);const cur=open.shift();if(cur.cost!==best.get(key(cur.point)))continue;
    if(distance(cur.point)<26){route=cur.path;break;}
    for(const [x,y] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
     const n=vnorm(vadd(vscale(frame.right,x),vscale(frame.forward,y))),base=vadd(cur.point,vscale(n,size));if(vlength(vsub(base,origin))>260)continue;
     for(const z of [0,6,-6,12,-12,18,-18,24,-24,30,-30]){
      const q=vadd(base,vscale(vnorm(base),z)),k=key(q);if(blocked.has(k)||!volumeCanOccupy(world,q)||volumeCanOccupy(world,vadd(q,vscale(vnorm(q),-7))))continue;
      const g=cur.cost+vlength(vsub(q,cur.point))+Math.max(0,Math.abs(z)-12)*.5;if(g>=(best.get(k)??Infinity))continue;best.set(k,g);open.push({point:q,cost:g,path:[...cur.path,q],score:g+distance(q)*1.25});
     }
    }
   }
   if(!route)return false;
   let failed=false;
   for(const q of route){const initial=[...actor.position],rise=vdot(vsub(q,initial),actor.frame.up);if(rise>9&&actor.grounded){const d=vsub(q,initial),dir=vnorm(vsub(d,vscale(actor.frame.up,vdot(d,actor.frame.up)))),yaw=Math.atan2(-vdot(dir,actor.frame.right),vdot(dir,actor.frame.forward));tick({x:0,y:1,yaw,jump:true});}if(!walk(q,10)||vlength(vsub(q,actor.position))>34){blocked.add(key(q));failed=true;break;}}
   if(!failed&&distance(actor.position)<36){console.log('ESCAPE_DETOUR',JSON.stringify({depth:volumeDepth(world,actor.position),distance:distance(actor.position),steps:route.length}));return true;}
  }return false;
 };
 const attempt=(goal)=>{if(walk(goal,16)&&vlength(vsub(goal,actor.position))<(stage==='escape-graphite'||stage==='escape-final'?72:58))return true;const d=vsub(goal,actor.position),side=vnorm(vadd(vscale(actor.frame.right,-vdot(d,actor.frame.forward)),vscale(actor.frame.forward,vdot(d,actor.frame.right))));
 for(const n of [24,-24,40,-40,56,-56]){const q=vadd(goal,vscale(side,n));if(walk(q,14)&&walk(goal,22)&&vlength(vsub(goal,actor.position))<(stage==='escape-graphite'||stage==='escape-final'?72:58))return true;}
 if(caveDetour(goal))return true;
 for(let i=0;i<8;i++){const eye=vadd(actor.position,vscale(actor.frame.up,16)),flat=vsub(vsub(goal,actor.position),vscale(actor.frame.up,vdot(vsub(goal,actor.position),actor.frame.up))),forward=vnorm(flat);let filled=false;for(const slope of [-.35,-.65,-1,-1.4]){const direction=vnorm(vadd(forward,vscale(actor.frame.up,slope))),hit=raycastVolume(world,eye,direction,85);if(!hit||vdot(vnorm(hit.point),hit.normal)<.35||vlength(vsub(hit.point,actor.position))<40)continue;const r=command('volume-backfill',{direction,radius:48});if(!r.error){console.log('ESCAPE_BACKFILL',JSON.stringify({stone:player.bag.stone,moved:r.moved,position:actor.position}));for(let j=0;j<9;j++)tick();filled=true;break;}}if(!filled)break;if(walk(goal,20)&&vlength(vsub(goal,actor.position))<(stage==='escape-graphite'||stage==='escape-final'?72:58))return true;if(caveDetour(goal))return true;}
 return false;};
 for(const target of surfacePath){const start=[...actor.position],n=Math.max(1,Math.ceil(vlength(vsub(target,start))/35));for(let i=1;i<=n;i++){const q=vadd(start,vscale(vsub(target,start),i/n));assert.ok(attempt(q),'actual escape blocked '+JSON.stringify({goal:q,position:actor.position,depth:volumeDepth(world,actor.position)}));}console.log('ESCAPE_WAYPOINT',JSON.stringify({depth:volumeDepth(world,actor.position),position:actor.position,stone:player.bag.stone}));}
 assert.ok(volumeDepth(world,actor.position)<30);console.log('CAMPAIGN_BULK_ESCAPE',JSON.stringify({graphite:player.bag.resonite,hematite:player.bag.hematite,health:player.health,core:match.coreHealth}));
 }else if(['deep-minerals','bulk-minerals','final-bulk','graphite-resupply'].includes(stage)){
 assert.ok(match.research.volume.mechanismDelivered>=2&&match.coreHealth>100);
 const graphiteOnly=stage==='graphite-resupply',finalBulk=stage==='final-bulk',bulk=stage!=='deep-minerals',mouth=world.mouth,deep=mouth.branches.find(b=>b.id==='deep'),side=mouth.branches.find(b=>b.id==='side'),loop=mouth.branches.find(b=>b.id==='loop'),path=finalBulk||graphiteOnly?[mouth.approach,...mouth.tunnel.slice(1,5),...side.path.slice(1),...side.path.slice(0,-1).reverse(),...mouth.tunnel.slice(5),...deep.path.slice(1)]:bulk?[mouth.approach,...mouth.tunnel.slice(1,5),side.path[1],side.path[0],...mouth.tunnel.slice(5),...deep.path.slice(1,3)]:[mouth.approach,...mouth.tunnel.slice(1),...deep.path.slice(1)],walked=[...path.slice(0,1)];
 const seek=material=>{const eye=vadd(actor.position,vscale(actor.frame.up,16)),choices=[];for(let i=0;i<48;i++)for(const slope of [-1.4,-1,-.65,-.4,-.2,0,.2,.4,.65,1,1.4]){const direction=vnorm(vadd(vadd(vscale(actor.frame.right,Math.cos(i*Math.PI/24)),vscale(actor.frame.forward,Math.sin(i*Math.PI/24))),vscale(actor.frame.up,slope))),hit=raycastVolume(world,eye,direction,78);if(!hit||hit.material!==material||vlength(vsub(hit.point,actor.position))>VOLUME_DIG_REACH)continue;const plan=manualVolumeDigPlan(world,hit),d=vlength(vsub(plan.center,actor.position));if(d<35||d>VOLUME_DIG_REACH||match.volumeHaul?.head?.feet?.some(q=>sampleVolumeDensityAfterCut(world,q,plan.center,plan.radius)<=1))continue;let n=0;const lo=plan.center.map(x=>Math.floor((x-plan.radius)/16)),hi=plan.center.map(x=>Math.ceil((x+plan.radius)/16));for(let z=lo[2];z<hi[2];z++)for(let y=lo[1];y<hi[1];y++)for(let x=lo[0];x<hi[0];x++){const q=[(x+.5)*16,(y+.5)*16,(z+.5)*16];if(vlength(vsub(q,plan.center))<=plan.radius&&!world.mined.has([x,y,z].join(':'))&&volumeGeology(world,q)===material&&sampleVolumeDensity(world,q)>0&&sampleVolumeDensityAfterCut(world,q,plan.center,plan.radius)<=0)n++;}if(n)choices.push({direction,n});}return choices.sort((a,b)=>b.n-a.n)[0];};
 const collect=(material,qty)=>{for(let i=0;i<12&&player.bag[material]<qty;i++){const choice=seek(material);if(!choice)break;const before=player.bag[material];assert.equal(command('volume-mine',{direction:choice.direction}).error,null);for(let t=0;t<45&&player.bag[material]===before&&player.volumeMine;t++)tick();assert.equal(command('volume-mine-stop').error,null);console.log('DEEP_MINERAL_CUT',JSON.stringify({material,amount:player.bag[material],expected:choice.n,depth:volumeDepth(world,actor.position),core:match.coreHealth,health:player.health}));}};
 let cursor=[...actor.position];for(const q of path.slice(1)){
  if(bulk){const start=[...actor.position],n=Math.max(1,Math.ceil(vlength(vsub(q,start))/34));let complete=true;for(let i=1;i<=n;i++){const goal=vadd(start,vscale(vsub(q,start),i/n));if(walk(goal,16))continue;const d=vsub(goal,actor.position),sideDirection=vnorm(vadd(vscale(actor.frame.right,-vdot(d,actor.frame.forward)),vscale(actor.frame.forward,vdot(d,actor.frame.right))));let ok=false;for(const offset of [24,-24,40,-40,56,-56]){if(walk(vadd(goal,vscale(sideDirection,offset)),16)&&walk(goal,22)){ok=true;break;}}if(!ok){complete=false;break;}}if(!complete){console.log('DEEP_BYPASS',JSON.stringify({goal:q,position:actor.position,depth:volumeDepth(world,actor.position)}));continue;}}else segment(cursor,q,14);
  cursor=q;walked.push(q);const depth=volumeDepth(world,actor.position);console.log('DEEP_WAYPOINT',JSON.stringify({depth,position:actor.position,health:player.health,core:match.coreHealth}));if(bulk){const carbon=graphiteOnly?55:finalBulk?40:48,iron=graphiteOnly?0:finalBulk?48:64;if(depth>=100&&(depth<285||graphiteOnly))collect('resonite',carbon);if(!graphiteOnly&&depth>=180)collect('hematite',iron);if(bulk){await writeFile(dest+'.progress.json',JSON.stringify(serializeVolumeMatch(match)));await writeFile(dest+'.progress-path.json',JSON.stringify(walked));}if(player.bag.resonite>=carbon&&player.bag.hematite>=iron)break;}else{if(depth>=260&&depth<390)collect('cassiterite',16);if(depth>=360)collect('sulfur',8);if(player.bag.cassiterite>=16&&player.bag.sulfur>=8)break;}}
 assert.ok(graphiteOnly?player.bag.resonite>=40:bulk?player.bag.resonite>=20&&player.bag.hematite>=24:player.bag.cassiterite>=8&&player.bag.sulfur>=4,'actual finite mineral supply extracted');
 await writeFile(dest+'.ore.json',JSON.stringify(serializeVolumeMatch(match)));await writeFile(dest+'.path.json',JSON.stringify(walked));
 if(bulk)console.log('CAMPAIGN_BULK_ORE_READY',JSON.stringify({hematite:player.bag.hematite,graphite:player.bag.resonite,core:match.coreHealth,health:player.health,next:'escape-bulk'}));
 else{cursor=[...actor.position];for(const q of walked.slice().reverse()){segment(cursor,q,16);cursor=q;}
 assert.ok(volumeDepth(world,actor.position)<30,'physically returned to the surface from deep veins');
 console.log('CAMPAIGN_DEEP_MINERAL_RETURN',JSON.stringify({tin:player.bag.cassiterite,sulfur:player.bag.sulfur,hematite:player.bag.hematite,graphite:player.bag.resonite,core:match.coreHealth,health:player.health,depth:match.research.volume.depth}));}
 }else if(stage==='prepare-deep'){
 assert.ok(match.research.volume.mechanismDelivered>=2&&match.coreHealth>100&&player.health>=80);
 const repairs=match.units.filter(p=>p.kind==='repairbay'&&p.hp>0&&p.powered);
 for(const p of repairs){if(p.stone>=8)continue;const qty=Math.min(player.bag.stone,8-p.stone);if(qty<1)continue;let r=transfer(p,'stone','deposit',qty);if(r.error==='out-of-range'){if(worksiteWalk(p.x+p.w/2,p.y-32))r=transfer(p,'stone','deposit',qty);}console.log('DEEP_MAINTENANCE',JSON.stringify({x:p.x,y:p.y,stone:p.stone,error:r.error}));}
 assert.ok(worksiteWalk(2960,3000),'approach actual core');const safety=match.units.filter(p=>!['drill','furnace','assembler'].includes(p.kind)).map(p=>[p,p.enabled]);const held=command('industry-hold',{hold:true});assert.equal(held.error,null);assert.ok(held.moved>=1);assert.ok(safety.every(([p,enabled])=>p.enabled===enabled));console.log('CAMPAIGN_DEEP_STANDBY',JSON.stringify({held:held.moved,core:match.coreHealth,health:player.health}));
 const site=world.mouth.approach,entry=radialToVolumeGrid(site);assert.ok(worksiteWalk(entry.x,entry.y),'reach the natural entrance on the surface');
 }else if(stage==='workshop'){
 assert.ok(match.research.volume.copperDelivered>=4);const north=unitAt('crate',3040,2944);assert.ok(north&&north.copper>=4&&north.iron>=4);
 assert.equal(transfer(north,'copper','withdraw',4).moved,4);assert.equal(transfer(north,'iron','withdraw',4).moved,4);
 assert.ok(worksiteWalk(3040,3360),'southern materials worksite');const f=unitAt('furnace',2944,3232);assert.ok(f);
 if(player.bag.metal<4)assert.equal(transfer(f,'metal','withdraw',4-player.bag.metal).error,null);if(f.resonite>0)transfer(f,'resonite','withdraw',f.resonite);
 assert.ok(worksiteWalk(3264,3072),'workshop pad access');
 const obstacle=unitAt('turret',3136,3040);if(obstacle){
  assert.equal(command('demolish',{unitId:unitId(obstacle)}).error,null);let replacement=null;
  for(const [x,y] of [[3008,3136],[3008,3264],[3200,3072],[3200,3136],[3136,3200],[3072,3200],[3072,3136],[3072,3040],[3136,2976]]){
   const p={...unit('turret',x,y),volumeGrid:true};if(!volumePlacementLevel(world,p)||match.units.some(u=>volumeFootprintsOverlap(u,p)))continue;if(!worksiteWalk(x+80,y+32))continue;
   const r=command('build',{kind:'turret',x,y,dir:0,portLane:0});if(!r.error){replacement=unitAt('turret',x,y);break;}
  }
  assert.ok(replacement?.powered,'legally relocate local defense for workshop layout');
 }
 assert.ok(worksiteWalk(3264,3072),'return to workshop pad');const assembler=build('assembler',3136,3040,1),belt=build('belt',3136,3104,1),out=unitAt('crate',3136,3136)??build('crate',3136,3136);assert.ok(assembler.powered&&belt.powered&&out.powered);
 assert.equal(command('assembly-process',{unitId:unitId(assembler),process:'wire'}).error,null);assert.equal(transfer(assembler,'copper','deposit',4).moved,4);
 waitFor(()=>match.research.volume.wireDelivered>=8&&out.wire>=8,1200,'physical conductor output and delivery');
 assert.equal(transfer(out,'wire','withdraw',2).moved,2);assert.equal(command('assembly-process',{unitId:unitId(assembler),process:'mechanism'}).error,null);
 for(const [k,n] of [['iron',4],['metal',2],['wire',2]])assert.equal(transfer(assembler,k,'deposit',n).moved,n);
 waitFor(()=>match.research.volume.mechanismDelivered>=2&&out.mechanism>=2,1200,'physical mechanical assembly and belt delivery');
 console.log('CAMPAIGN_WORKSHOP_PASS',JSON.stringify({wire:match.research.volume.wireDelivered,mechanism:match.research.volume.mechanismDelivered,core:match.coreHealth,health:player.health}));
 }else if(stage==='copper-processing'){
 assert.ok(match.research.volume.coolingVerified>=1&&player.bag.cuprite>=16);
 const route=[[3296,3168],[3328,3120],[3328,3088],[3296,3056],[3296,3032],[3296,3008],[3296,2984],[3296,2960],[3280,2944],[3256,2944],[3232,2936],[3216,2920],[3192,2920],[3120,2920]];
 for(const [x,y] of route)if(!walk(grid(x,y),16))assert.ok(worksiteWalk(x,y),'return to processing site '+JSON.stringify({x,y,at:radialToVolumeGrid(actor.position)}));
 const repair=unitAt('repairbay',3040,2976);if(repair&&repair.stone<8){const qty=8-repair.stone;assert.equal(transfer(repair,'stone','deposit',qty).moved,qty);}
 const f=unitAt('furnace',3104,2976)??build('furnace',3104,2976,3),out=unitAt('crate',3040,2944),belt=unitAt('belt',3104,2944)??build('belt',3104,2944,2);if(!f.enabled)assert.equal(command('power',{unitId:unitId(f)}).error,null);assert.ok(f.powered&&out.powered&&belt.powered);
 for(let i=0;i<2000&&match.research.volume.copperDelivered<8;i++){
  if(i%20===0){for(const k of ['cuprite','resonite']){const n=Math.min(player.bag[k],8-(f[k]??0));if(n>0)transfer(f,k,'deposit',n);}}
  tick();
 }
 assert.ok(match.research.volume.copperDelivered>=4&&out.copper>=4,'fresh copper delivered by physical belt');
 console.log('CAMPAIGN_COPPER_PROCESS',JSON.stringify({delivered:match.research.volume.copperDelivered,store:out.copper,core:match.coreHealth,health:player.health}));
 }else if(stage==='copper-expedition'){
 assert.ok(match.research.volume.coolingVerified>=1&&match.coreHealth>100&&player.health>=80);
 const site=volumeCopperSurvey(world);assert.ok(site);const from=[...actor.position],surface=p=>{const n=vnorm(p);return vscale(n,planetSurfaceRadius(world,n)+3);},target=surface(site.center),walked=[],home=radialToVolumeGrid(actor.position),end=radialToVolumeGrid(target);
 // The survey identifies a stable bearing. A locally planned route goes around
 // actual hills and footprints; only authoritative movement can reach it.
 assert.ok(worksiteWalk(end.x,end.y),'walk to real copper district');
 const seek=()=>{const eye=vadd(actor.position,vscale(actor.frame.up,16)),choices=[];for(let i=0;i<32;i++)for(const slope of [-1.4,-1,-.65,-.4,-.2]){const direction=vnorm(vadd(vadd(vscale(actor.frame.right,Math.cos(i*Math.PI/16)),vscale(actor.frame.forward,Math.sin(i*Math.PI/16))),vscale(actor.frame.up,slope))),hit=raycastVolume(world,eye,direction,78);if(!hit||hit.material!=='cuprite')continue;const plan=manualVolumeDigPlan(world,hit),d=vlength(vsub(plan.center,actor.position));if(d<35||d>VOLUME_DIG_REACH)continue;let n=0;const lo=plan.center.map(x=>Math.floor((x-plan.radius)/16)),hi=plan.center.map(x=>Math.ceil((x+plan.radius)/16));for(let z=lo[2];z<hi[2];z++)for(let y=lo[1];y<hi[1];y++)for(let x=lo[0];x<hi[0];x++){const q=[(x+.5)*16,(y+.5)*16,(z+.5)*16];if(vlength(vsub(q,plan.center))<=plan.radius&&!world.mined.has([x,y,z].join(':'))&&volumeGeology(world,q)==='cuprite'&&sampleVolumeDensity(world,q)>0&&sampleVolumeDensityAfterCut(world,q,plan.center,plan.radius)<=0)n++;}if(n)choices.push({direction,n});}return choices.sort((a,b)=>b.n-a.n)[0];};
 const frame=actor.frame;for(const [x,y] of [[0,0],[32,0],[-32,0],[0,32],[0,-32],[64,0],[-64,0],[0,64],[0,-64]]){if(player.bag.cuprite>=20)break;if(x||y){const q=surface(vadd(target,vadd(vscale(frame.right,x),vscale(frame.forward,y))));if(!walk(q,16))continue;}for(let i=0;i<8&&player.bag.cuprite<20;i++){const choice=seek();if(!choice)break;const before=player.bag.cuprite;assert.equal(command('volume-mine',{direction:choice.direction}).error,null);for(let t=0;t<45&&player.bag.cuprite===before&&player.volumeMine;t++)tick();assert.equal(command('volume-mine-stop').error,null);console.log('CAMPAIGN_COPPER_CUT',JSON.stringify({cuprite:player.bag.cuprite,expected:choice.n,core:match.coreHealth,health:player.health}));}}
 assert.ok(player.bag.cuprite>=16,'actual exported mineral supply');await writeFile(dest+'.ore.json',JSON.stringify(serializeVolumeMatch(match)));await writeFile(dest+'.path.json',JSON.stringify([from,...walked]));
 assert.ok(worksiteWalk(home.x,home.y),'physical return to medstation');console.log('CAMPAIGN_COPPER_RETURN',JSON.stringify({cuprite:player.bag.cuprite,core:match.coreHealth,health:player.health}));
 }else if(stage==='recover-medical'){
 assert.ok(worksiteWalk(3296,3232),'reach genuine medstation');const med=unitAt('medbay',3200,3200)??build('medbay',3200,3200);assert.ok(med&&med.powered);
 const qty=Math.min(player.bag.fiber,8-(med.fiber??0));assert.ok(qty>=1);assert.equal(transfer(med,'fiber','deposit',qty).moved,qty);
 if(player.health<100){waitFor(()=>med.elapsed>=4500,160,'medical charge');assert.equal(command('heal',{unitId:unitId(med)}).error,null);}
 while(med.fiber>0&&player.bag.medgel<3){waitFor(()=>med.elapsed>=4500,160,'field pack');assert.equal(command('medgel-pack',{unitId:unitId(med)}).error,null);}
 console.log('CAMPAIGN_MEDICAL_RECOVERY',JSON.stringify({health:player.health,medgel:player.bag.medgel,core:match.coreHealth}));
 }else if(stage==='secure-base'){
 const route=[[3072,3360],[3104,3328],[3136,3328],[3168,3328],[3168,3280],[3168,3216],[3136,3216],[3104,3216],[3040,3216],[2976,3216],[2912,3184],[2864,3184],[2848,3168],[2848,3136],[2848,3104]];
 for(const [x,y] of route){if(!walk(grid(x,y),18)){console.log('DEFENCE_ROUTE_BLOCKED',JSON.stringify({x,y,at:radialToVolumeGrid(actor.position)}));if(!worksiteWalk(x,y))break;}}
 for(let i=0;i<2400&&(match.phase==='wave'||match.coreHealth<145);i++){
  if(match.coreHealth<120&&player.bag.stone>=6)command('repair');
  if(match.phase==='wave'&&i%60===0){const active=[...match.volumeCombat.enemies.values()].filter(e=>e.raid&&e.health>0).sort((a,b)=>vlength(vsub(a.actor.position,actor.position))-vlength(vsub(b.actor.position,actor.position)));const q=active[0];if(q&&vlength(vsub(q.actor.position,actor.position))>95){const d=vsub(q.actor.position,actor.position);walk(vadd(actor.position,vscale(vnorm(d),Math.min(60,vlength(d)-65))),20);}}
  if(match.phase!=='wave'&&i%60===0){if(match.coreHealth<145&&player.bag.stone>=6){walk(grid(2848,3104),16);command('repair');}}
  tick();
 }
 assert.ok(match.phase!=='wave'&&match.coreHealth>=145,'base genuinely survived and recovered');
 console.log('CAMPAIGN_BASE_SECURED',JSON.stringify({core:match.coreHealth,health:player.health,raid:match.wave}));
 }else if(['water-cooling','water-cooling-preview'].includes(stage)){
 assert.ok(match.research.volume.waterDelivered>=4&&player.bag.water>=4);
 const freight=unitAt('freight',3200,3008);if(freight?.enabled){assert.ok(worksiteWalk(3296,2960),'reach active freight switch');assert.equal(command('power',{unitId:unitId(freight)}).error,null);}
 assert.ok(worksiteWalk(2848,3104),'reach core for local industrial standby');assert.equal(command('industry-hold',{hold:true}).error,null);
 for(let t=0;t<14000&&(match.volumeCombat.raidClock>20000||match.phase==='wave');t++){
  if(match.coreHealth<140&&player.bag.stone>=6)command('repair');
  if(match.phase==='wave'&&t%40===0){const e=[...match.volumeCombat.enemies.values()].filter(e=>e.raid&&e.health>0).sort((a,b)=>vlength(vsub(a.actor.position,actor.position))-vlength(vsub(b.actor.position,actor.position)))[0];if(e){const d=vsub(e.actor.position,actor.position);if(vlength(d)>80&&match.coreHealth>=120)walk(vadd(actor.position,vscale(vnorm(d),Math.min(50,vlength(d)-50))),18);}}
  tick();
 }
 assert.ok(match.phase==='prepare'&&match.volumeCombat.raidClock<=20000,'genuine quiet industrial window');console.log('COOLING_QUIET_WINDOW',JSON.stringify({raidClock:match.volumeCombat.raidClock,core:match.coreHealth}));
 // A new physical regolith bore supplies enough continuous hot work to
 // observe the water loop. Existing iron logistics remain intact.
 assert.ok(worksiteWalk(2880,3392),'reach southern regolith shelf');
 const drill=build('drill',2880,3296);assert.ok(drill.powered);assert.equal(command('filter',{unitId:unitId(drill),resource:'ore'}).error,null);
 for(let i=0;i<10&&player.bag.ore<8;i++){for(let j=0;j<100&&!(drill.ore+drill.stone+drill.crystal+drill.resonite>0);j++)tick();const n=drill.ore;if(!(drill.ore+drill.stone+drill.crystal+drill.resonite))break;assert.equal(transfer(drill,'all','withdraw',null).error,null);console.log('COOLING_REGOLITH',JSON.stringify({ore:player.bag.ore,cut:n,core:match.coreHealth}));}
 const gatherOre=()=>{const eye=vadd(actor.position,vscale(actor.frame.up,16)),choices=[];for(let i=0;i<32;i++)for(const slope of [-1.4,-1,-.65,-.4,-.2]){const direction=vnorm(vadd(vadd(vscale(actor.frame.right,Math.cos(i*Math.PI/16)),vscale(actor.frame.forward,Math.sin(i*Math.PI/16))),vscale(actor.frame.up,slope))),hit=raycastVolume(world,eye,direction,78);if(!hit||hit.material!=='ore')continue;const plan=manualVolumeDigPlan(world,hit),d=vlength(vsub(plan.center,actor.position));if(d<35||d>VOLUME_DIG_REACH)continue;let n=0;const lo=plan.center.map(x=>Math.floor((x-plan.radius)/16)),hi=plan.center.map(x=>Math.ceil((x+plan.radius)/16));for(let z=lo[2];z<hi[2];z++)for(let y=lo[1];y<hi[1];y++)for(let x=lo[0];x<hi[0];x++){const q=[(x+.5)*16,(y+.5)*16,(z+.5)*16];if(vlength(vsub(q,plan.center))<=plan.radius&&!world.mined.has([x,y,z].join(':'))&&volumeGeology(world,q)==='ore'&&sampleVolumeDensity(world,q)>0&&sampleVolumeDensityAfterCut(world,q,plan.center,plan.radius)<=0)n++;}if(n)choices.push({direction,n});}return choices.sort((a,b)=>b.n-a.n)[0];};
 for(const [x,y] of [[2880,3488],[2944,3456],[2816,3456],[2944,3520],[3008,3488]]){if(player.bag.ore>=12)break;if(!worksiteWalk(x,y))continue;for(let i=0;i<8&&player.bag.ore<12;i++){const choice=gatherOre();if(!choice)break;const before=player.bag.ore;assert.equal(command('volume-mine',{direction:choice.direction}).error,null);for(let t=0;t<45&&player.bag.ore===before&&player.volumeMine;t++)tick();assert.equal(command('volume-mine-stop').error,null);console.log('MANUAL_REGOLITH',JSON.stringify({ore:player.bag.ore,expected:choice.n,core:match.coreHealth}));}}
 assert.ok(player.bag.ore>=8,'finite regolith supply for cooling work');assert.ok(worksiteWalk(3008,3360),'return to physical cooling worksite');
 const f=build('furnace',2944,3232,3);assert.ok(f.powered);assert.ok(worksiteWalk(3040,3360),'stand outside coolant footprint');
 let c=null;for(const [x,y] of [[2944,3296],[2912,3296],[2880,3264]]){const p={...unit('cooler',x,y,0),volumeGrid:true};if(!volumePlacementLevel(world,p)||match.props.some(q=>q.kind!=='deposit'&&q.hp!==0&&volumeFootprintsOverlap(p,q)))continue;const r=command('build',{kind:'cooler',x,y,dir:0,portLane:0});console.log('COOLER_PAD',JSON.stringify({x,y,error:r.error}));if(!r.error){c=unitAt('cooler',x,y);break;}}assert.ok(c?.powered,'legal adjacent powered liquid cooler');assert.equal(transfer(c,'water','deposit',4).moved,4);
 waitFor(()=>c.process==='standby'||c.process==='cooling',500,'actual water loop warms before heating work');
 const guardCoolingRaid=()=>{assert.ok(worksiteWalk(2848,3104),'return to core when actual raid starts');for(let t=0;t<2200&&match.phase==='wave';t++){if(match.coreHealth<130&&player.bag.stone>=6)command('repair');if(t%40===0){for(const p of match.units.filter(u=>u.kind==='repairbay'&&u.hp>0&&u.powered&&(u.stone??0)<3))if(player.bag.stone>=3)transfer(p,'stone','deposit',Math.min(8-p.stone,player.bag.stone));const enemy=[...match.volumeCombat.enemies.values()].filter(e=>e.raid&&e.health>0).sort((a,b)=>vlength(vsub(a.actor.position,actor.position))-vlength(vsub(b.actor.position,actor.position)))[0];if(enemy){const d=vsub(enemy.actor.position,actor.position);if(vlength(d)>80)walk(vadd(actor.position,vscale(vnorm(d),Math.min(55,vlength(d)-50))),18);}}tick();}assert.ok(match.phase!=='wave','actual raid repelled before resuming industrial work');assert.ok(worksiteWalk(3040,3360),'return to water cooling loop');};
 for(let i=0;i<1800&&match.research.volume.coolingVerified<1;i++){
  if(stage==='water-cooling-preview'&&(c.coolingWorkMs??0)>=9600)break;
  if(match.phase==='wave')guardCoolingRaid();
  if(i%20===0){if(f.metal>0)transfer(f,'metal','withdraw',f.metal);if(f.iron>=6)transfer(f,'iron','withdraw',f.iron);for(const k of ['ore','hematite','resonite','cuprite','ice']){const n=Math.min(player.bag[k],8-(f[k]??0));if(n>0)transfer(f,k,'deposit',n);}
   if(i%100===0)console.log('COOLING_PROGRESS',JSON.stringify({time:match.time,phase:match.phase,core:match.coreHealth,heat:f.thermalD,cooler:c.process,fluid:c.thermalD,work:c.coolingWorkMs,iron:f.iron,ore:f.hematite,carbon:f.resonite}));}
  tick();
 }
 if(stage==='water-cooling-preview'){assert.ok(c.coolingWorkMs>=9600&&c.coolingWorkMs<10000);assert.equal(match.research.volume.coolingVerified,0);}else assert.equal(match.research.volume.coolingVerified,1,'real fluid transfer during live furnace work');
 assert.equal(c.water,4);assert.ok(match.units.includes(f)&&match.units.includes(c)&&f.hp>0&&c.hp>0);console.log('CAMPAIGN_COOLING_PASS',JSON.stringify({cooling:match.research.volume.coolingVerified,water:c.water,core:match.coreHealth,health:player.health,mode:c.process,iron:f.iron}));
 }else if(stage==='expedition-medical'){
 assert.ok(player.bag.fiber>=4&&match.coreHealth>80);const route=[[2880,2960],[2880,2920],[2912,2920],[2944,2920],[2976,2920],[3008,2920],[3040,2920],[3088,2920],[3120,2920],[3192,2920],[3216,2920],[3232,2936],[3256,2944],[3280,2944],[3296,2960],[3296,2984],[3296,3008],[3296,3032],[3296,3056],[3328,3088],[3328,3120],[3296,3168],[3264,3200],[3296,3232]];
 for(const [x,y] of route)assert.ok(walk(grid(x,y),16),'medbay route '+JSON.stringify({x,y,at:radialToVolumeGrid(actor.position)}));
 const med=build('medbay',3200,3200);assert.ok(med.powered);assert.equal(transfer(med,'fiber','deposit',4).moved,4);
 waitFor(()=>med.elapsed>=4500,160,'actual medstation charge');assert.equal(command('heal',{unitId:unitId(med)}).error,null);assert.equal(player.health,100);
 for(let i=0;i<3;i++){waitFor(()=>med.elapsed>=4500,160,'real field medgel charge');assert.equal(command('medgel-pack',{unitId:unitId(med)}).error,null);}
 assert.equal(player.bag.medgel,3);for(const [x,y] of route.slice().reverse().slice(1))assert.ok(walk(grid(x,y),16),'return from medbay '+JSON.stringify({x,y,at:radialToVolumeGrid(actor.position)}));
 console.log('CAMPAIGN_MEDICAL_PASS',JSON.stringify({health:player.health,medgel:player.bag.medgel,core:match.coreHealth}));
 }else if(stage==='water-expedition'){
 assert.ok(match.research.volume.autoIronDelivered>=30&&match.coreHealth>80);
 const path=[[2880,2960],[2880,2920],[2912,2920],[2944,2920],[2976,2920],[3008,2920],[3040,2920],[3088,2920],[3120,2920],[3152,2912],[3192,2920]];
 const follow=points=>{for(const [x,y] of points)assert.ok(walk(grid(x,y),16),'surface service route '+JSON.stringify({x,y,at:radialToVolumeGrid(actor.position)}));};
 follow(path);
 const ice=volumeIceDistrict(world),normal=vnorm(ice.center),surface=n=>vscale(n,planetSurfaceRadius(world,n)+3),from=[...actor.position],target=surface(vnorm(vadd(vadd(ice.center,vscale(ice.axes[1],120)),vscale(ice.axes[0],35))));
 // Ground targets reproject to the actual procedural sphere, never a shortcut
 // through the body or a manually moved player.
 const walked=[];const traverse=(start,end)=>{let n=Math.ceil(vlength(vsub(end,start))/48);for(let i=1;i<=n;i++){const at=surface(vnorm(vadd(start,vscale(vsub(end,start),i/n))));if(walk(at,17)){walked.push([...actor.position]);continue;}let reached=false;const side=vnorm(vadd(vscale(actor.frame.right,-vdot(vsub(at,actor.position),actor.frame.forward)),vscale(actor.frame.forward,vdot(vsub(at,actor.position),actor.frame.right))));for(const offset of [48,-48,80,-80,120,-120]){const detour=surface(vnorm(vadd(at,vscale(side,offset))));if(walk(detour,16)&&walk(at,21)){reached=true;walked.push([...actor.position]);break;}if(volumeDepth(world,actor.position)>40)break;}assert.ok(reached,'surface expedition blocked '+JSON.stringify({i,n,at,actual:actor.position,depth:volumeDepth(world,actor.position)}));}};
 const bypass=[grid(3520,2920),grid(3520,2600)];let origin=from;for(const q of [...bypass,target]){traverse(origin,q);origin=q;}
 const seek=()=>{const eye=vadd(actor.position,vscale(actor.frame.up,16));for(const direction of [vnorm(vsub(ice.center,eye)),...Array.from({length:48},(_,i)=>[-1.4,-1,-.65,-.4,-.2,0].map(slope=>vnorm(vadd(vadd(vscale(actor.frame.right,Math.cos(i*Math.PI/24)),vscale(actor.frame.forward,Math.sin(i*Math.PI/24))),vscale(actor.frame.up,slope))))).flat()]){const hit=raycastVolume(world,eye,direction,78);if(hit?.material==='ice'&&vlength(vsub(hit.point,actor.position))<=78){const plan=manualVolumeDigPlan(world,hit),d=vlength(vsub(plan.center,actor.position));if(d>=35&&d<=VOLUME_DIG_REACH)return direction;}}return null;};
 const old=player.bag.ice;for(let i=0;i<16&&player.bag.ice<Math.max(8,old+4);i++){let direction=seek();if(!direction){const dirs=[ice.axes[0],vscale(ice.axes[0],-1),ice.axes[1],vscale(ice.axes[1],-1)];for(const d of dirs){const goal=surface(vnorm(vadd(target,vscale(d,40))));if(walk(goal,12)&&(direction=seek()))break;}}assert.ok(direction,'real reachable ice seam');const before=player.bag.ice;assert.equal(command('volume-mine',{direction}).error,null);for(let t=0;t<45&&player.bag.ice===before&&player.volumeMine;t++)tick();assert.equal(command('volume-mine-stop').error,null);console.log('CAMPAIGN_ICE_CUT',JSON.stringify({ice:player.bag.ice,core:match.coreHealth,health:player.health,result:player.volumeMineResult?.error??null}));}
 assert.ok(player.bag.ice>=4&&match.research.volume.catalogue.ice.manual>=4);await writeFile(dest+'.ice.json',JSON.stringify(serializeVolumeMatch(match)));await writeFile(dest+'.path.json',JSON.stringify([from,...walked]));
 for(const q of walked.slice().reverse()){if(walk(q,22))continue;console.log('ICE_RETURN_DETOUR',JSON.stringify({at:actor.position,goal:q}));if(volumeDepth(world,actor.position)>40)throw Error('fell into cave on return');}assert.ok(walk(from,25),'return to near base');follow([[3152,2912],[3120,2920]]);
 const furnace=unitAt('furnace',3104,2976),out=unitAt('crate',3040,2944);assert.ok(furnace&&out&&furnace.powered);
 const qty=Math.min(player.bag.ice,8-(furnace.ice??0));assert.ok(qty>=4);assert.equal(transfer(furnace,'ice','deposit',qty).moved,qty);
 waitFor(()=>match.research.volume.waterDelivered>=4&&out.water>=4,2400,'real freshly melted water delivered on belt');
 assert.equal(transfer(out,'water','withdraw',4).moved,4);
 console.log('CAMPAIGN_WATER_PASS',JSON.stringify({produced:match.research.volume.waterProduced,delivered:match.research.volume.waterDelivered,water:player.bag.water,core:match.coreHealth,health:player.health}));
 }else if(stage==='resupply-base'){
 const route=[[3328,3088],[3328,3120],[3296,3168],[3264,3200],[3232,3232],[3200,3264],[3168,3264],[3136,3264],[3104,3264]];
 const follow=points=>{for(const [x,y] of points){assert.ok(walk(grid(x,y),16),'service route '+JSON.stringify({x,y,at:radialToVolumeGrid(actor.position)}));}};
 follow(route);
 const power=build('machine',3008,3264),repair=build('repairbay',3008,3136);assert.ok(power.powered&&repair.powered);assert.equal(transfer(repair,'stone','deposit',8).moved,8);
 follow([[3040,3264],[2976,3232],[2944,3232],[2912,3232]]);
 const repair2=build('repairbay',2816,3200);assert.equal(transfer(repair2,'stone','deposit',8).moved,8);assert.ok(repair2.powered);
 follow([[2912,3232],[2944,3232],[2976,3232],[3040,3264],...route.slice().reverse(),[3296,3056],[3296,3032],[3296,3008],[3296,2984],[3296,2960],[3280,2944],[3256,2944],[3232,2936],[3216,2920],[3192,2920],[3120,2920]]);
 console.log('CAMPAIGN_RESUPPLY_PASS',JSON.stringify({core:match.coreHealth,repair:[repair,repair2].map(p=>[p.x,p.y,p.stone,p.powered])}));
 }else if(stage==='inspect-haul'){
 for(const [x,y] of [[3152,2920],[3192,2920],[3216,2920],[3232,2936],[3256,2944],[3280,2944],[3296,2960],[3296,2984],[3296,3008],[3296,3032]])assert.ok(walk(grid(x,y),14),'approach the physical upper landing');
 assert.ok(unitAt('freight',3200,3008));
 }else if(stage==='repair-logistics'){
 assert.ok(volumeDepth(world,actor.position)<25&&match.coreHealth>0);
 const old=unitAt('belt',3264,3008),store=unitAt('crate',3200,2976);assert.ok(old&&store&&old.dir===3,'existing actual delivery path');
 for(const [x,y] of [[3152,2920],[3192,2920],[3216,2920],[3232,2936],[3256,2944]])assert.ok(walk(grid(x,y),14),'approach lost logistics cell');
 const replacement=unitAt('belt',3264,2976)??build('belt',3264,2976,2);assert.equal(replacement.dir,2);assert.ok(replacement.powered);
 const before=match.research.volume.autoGraphiteDelivered;waitFor(()=>match.research.volume.autoGraphiteDelivered>before,1200,'automatic tagged graphite after actual belt repair');
 for(const [x,y] of [[3232,2936],[3216,2920],[3192,2920],[3152,2920],[3120,2920]])assert.ok(walk(grid(x,y),14),'return service point');
 console.log('CAMPAIGN_LOGISTICS_REPAIR_PASS',JSON.stringify({before,after:match.research.volume.autoGraphiteDelivered,core:match.coreHealth}));
 }else if(stage==='sustain-auto'){
 const rawStore=unitAt('crate',3200,2976),feeder=unitAt('feeder',3168,2976),furnace=unitAt('furnace',3104,2976),repair=unitAt('repairbay',3040,2976),freight=unitAt('freight',3200,3008);assert.ok(rawStore&&feeder&&furnace&&repair&&freight&&match.volumeHaul?.head);assert.equal(feeder.filter,'auto');
 // Stand between the repair bay and raw store, keeping both transfers legal.
 if(vlength(vsub(actor.position,grid(3120,2920)))>60){const at=radialToVolumeGrid(actor.position);if(at.x>3240){for(const [x,y] of [[3296,3032],[3296,3008],[3296,2984],[3296,2960],[3280,2944],[3256,2944],[3232,2936],[3216,2920],[3192,2920]])assert.ok(walk(grid(x,y),14),'service walkway');}assert.ok(walk(grid(3120,2920),12),'service point');}
 const progress=match.research.volume;let last=[progress.autoHematiteDelivered,progress.autoGraphiteDelivered,progress.autoIronDelivered].join(':'),lastProgress=0,cleared=0,supplied=0,defendedOnSite=false;
 const serviceRoute=[[3088,2920],[3040,2920],[3008,2920],[2976,2920],[2944,2920],[2912,2920],[2880,2920],[2880,2960],[2880,3000]];
 let remoteRaid=false;
 const defendOnSite=()=>{remoteRaid=!!match.volumeCombat.raidFocus?.remote;const focus=match.volumeCombat.raidFocus;
  console.log('CAMPAIGN_RAID_FOCUS',JSON.stringify({remoteRaid,focus,at:radialToVolumeGrid(actor.position)}));
  if(remoteRaid){const at=focus.remote?radialToVolumeGrid(focus.position):{x:3264,y:3008};const candidates=[[3296,2960],[3264,3072],[3192,2920],[3120,2920],[3072,3136]].sort((a,b)=>Math.hypot(a[0]-at.x,a[1]-at.y)-Math.hypot(b[0]-at.x,b[1]-at.y));for(const [x,y] of candidates){if(worksiteWalk(x,y))break;}}
  else for(const [x,y] of serviceRoute){if(!walk(grid(x,y),16)){console.log('DEFENCE_ROUTE_BLOCKED',JSON.stringify({x,y,at:radialToVolumeGrid(actor.position)}));break;}}
  defendedOnSite=true;};
 const returnToService=()=>{if(remoteRaid)assert.ok(worksiteWalk(3120,2920),'return from industrial district');else for(const [x,y] of [...serviceRoute.slice().reverse(),[3120,2920]])if(!walk(grid(x,y),16)){console.log('SERVICE_RETURN_BLOCKED',JSON.stringify({x,y,at:radialToVolumeGrid(actor.position)}));break;}defendedOnSite=false;};

 const exhausted=()=>['vein-exhausted-or-out-of-reach','foundation-protected','foundation-lost'].includes(match.volumeHaul.head.reason)&&Object.values(match.volumeHaul.head.buffer).every(n=>!n)&&match.volumeHaul.capsule.mode==='upper'&&Object.values(match.volumeHaul.capsule.cargo).every(n=>!n);
 for(let i=0;i<12000;i++){
  if(match.phase==='wave'&&!defendedOnSite)defendOnSite();
  if(match.phase!=='wave'&&defendedOnSite)returnToService();
  if(defendedOnSite&&i%60===0){if(player.bag.stone>=6)command('repair');for(const p of match.units.filter(u=>u.kind==='repairbay'&&u.hp>0&&u.powered&&(u.stone??0)<3))if(player.bag.stone>=3)transfer(p,'stone','deposit',Math.min(8-(p.stone??0),player.bag.stone));const active=[...match.volumeCombat.enemies.values()].filter(e=>e.raid&&e.health>0).sort((a,b)=>vlength(vsub(a.actor.position,actor.position))-vlength(vsub(b.actor.position,actor.position)));const q=active[0];if(q&&vlength(vsub(q.actor.position,actor.position))>95){const d=vsub(q.actor.position,actor.position);const goal=vadd(actor.position,vscale(vnorm(d),Math.min(64,vlength(d)-65)));walk(goal,18);}}
  if(!defendedOnSite&&i%20===0){for(const k of ['stone','ore','crystal','cuprite','cassiterite','sulfur','ice'])if((rawStore[k]??0)>=12){const r=transfer(rawStore,k,'withdraw',Math.min(rawStore[k],24));cleared+=r.moved??0;}if((repair.stone??0)<3&&player.bag.stone>=3){const n=Math.min(8-(repair.stone??0),player.bag.stone),r=transfer(repair,'stone','deposit',n);supplied+=r.moved??0;}}
  tick();if(![rawStore,feeder,furnace,repair,freight].every(p=>match.units.includes(p)&&p.hp>0)){console.log('CAMPAIGN_INDUSTRY_LOSS',JSON.stringify({at:radialToVolumeGrid(actor.position),remoteRaid,remaining:match.units.filter(p=>p.hp>0).map(p=>[p.kind,p.x,p.y])}));break;}const signature=[progress.autoHematiteDelivered,progress.autoGraphiteDelivered,progress.autoIronDelivered].join(':');if(signature!==last){last=signature;lastProgress=i;console.log('CAMPAIGN_AUTO_PROGRESS',JSON.stringify({time:match.time,hematite:progress.autoHematiteDelivered,graphite:progress.autoGraphiteDelivered,iron:progress.autoIronDelivered,core:match.coreHealth,head:match.volumeHaul.head.reason}));}
  if(progress.autoIronDelivered>=30&&progress.autoHematiteDelivered>=60&&progress.autoGraphiteDelivered>=30&&match.phase!=='wave'&&match.coreHealth>80||exhausted()&&i-lastProgress>1000||i-lastProgress>2800)break;
 }
 console.log('CAMPAIGN_AUTO_STAGE',JSON.stringify({core:match.coreHealth,cleared,supplied,head:match.volumeHaul.head.reason,industryIntact:[rawStore,feeder,furnace,repair,freight].every(p=>match.units.includes(p)&&p.hp>0),buffer:match.volumeHaul.head.buffer,capsule:match.volumeHaul.capsule.mode,hematite:progress.autoHematiteDelivered,graphite:progress.autoGraphiteDelivered,iron:progress.autoIronDelivered}));
 }else if(['remount-hematite','remount-resonite'].includes(stage)){
 const material=stage.split('-')[1],haul=match.volumeHaul,head=haul?.head;assert.ok(head&&haul.route&&haul.capsule,'existing physical extraction line');const rawStore=unitAt('crate',3200,2976);if(rawStore)for(const k of ['stone','ore','crystal','cuprite','cassiterite','sulfur','ice'])if((rawStore[k]??0)>0)transfer(rawStore,k,'withdraw',Math.min(rawStore[k],24));const base=[...head.base],mouth=world.mouth,[iron,graphite]=starterGeologyBodies(world);
 for(const [x,y] of [[3152,2912],[3192,2920]])assert.ok(walk(grid(x,y),14),'approach factory exit');assert.ok(walk(mouth.approach,16),'reach natural mouth');let cur=mouth.approach;
 const towardIron=volumeDepth(world,base)>190;const approachTargets=towardIron?[...mouth.tunnel.slice(1,6),iron.air]:[...mouth.tunnel.slice(1,5),graphite.air];for(const q of approachTargets){segment(cur,q,14);cur=q;}
 const delta=vsub(base,actor.position),safe=vadd(actor.position,vscale(vnorm(delta),Math.max(0,vlength(delta)-26)));segment(actor.position,safe,14);if(vlength(vsub(base,actor.position))>=40)walk(base,22);for(let i=0;i<35&&!actor.grounded;i++)tick();if(vlength(vsub(base,actor.position))>=40){walk(base,15);for(let i=0;i<35&&!actor.grounded;i++)tick();}console.log('REMOUNT_OLD_HEAD_APPROACH',JSON.stringify({base,position:actor.position,distance:vlength(vsub(base,actor.position)),grounded:actor.grounded}));assert.ok(vlength(vsub(base,actor.position))<40,'reach old fixed head');if(head.enabled)assert.equal(command('volume-haul',{action:'head-toggle'}).error,null);waitFor(()=>haul.capsule.mode==='upper'&&Object.values(head.buffer).every(n=>!n)&&Object.values(haul.capsule.cargo).every(n=>!n),7000,'stopped physical head safely drains every witnessed unit');assert.equal(command('volume-haul',{action:'head-remove'}).error,null);
 assert.ok(walk(base,9));for(let i=0;i<30&&!actor.grounded;i++)tick();assert.ok(actor.grounded);assert.equal(command('volume-haul',{action:'begin-retarget'}).error,null);
 // The target search is physical and only proposes a legal nearby mount;
 // it does not change the terrain, teleport or choose buried remote ore.
 const desired=material==='hematite'?[753.490004293992,176.63256165487934,2701.6751316663954]:[585.8820069551319,135.28383562151572,2818.41324211491];
 const targets=material==='hematite'?(towardIron?[iron.air,desired]:[graphite.air,mouth.tunnel[4],mouth.tunnel[5],iron.air,desired]):(towardIron?[iron.air,mouth.tunnel[5],mouth.tunnel[4],graphite.air,desired]:[graphite.air,desired]);cur=[...actor.position];for(const q of targets){segment(cur,q,14);cur=q;}
 const preview=()=>{const options=[];for(let i=0;i<48;i++){const angle=i*Math.PI/24;for(const slope of [-.5,-.3,-.15,0,.15,.3,.5]){const direction=vnorm(vadd(vadd(vscale(actor.frame.right,Math.cos(angle)),vscale(actor.frame.forward,Math.sin(angle))),vscale(actor.frame.up,slope))),h=createUndergroundHead(world,actor.position,direction);if(!h.ok||h.material!==material)continue;const target=undergroundHeadTarget(world,h);if(!target.error&&target.material===material)options.push({direction,target});}}return options.sort((a,b)=>a.target.distance-b.target.distance)[0];};
 let found=preview();const origin=[...actor.position],frame=actor.frame;if(!found){for(const [x,y] of [[12,0],[-12,0],[0,12],[0,-12],[24,0],[-24,0],[0,24],[0,-24],[20,20],[-20,20],[20,-20],[-20,-20],[32,0],[-32,0],[0,32],[0,-32],[44,0],[-44,0],[0,44],[0,-44]]){const q=vadd(origin,vadd(vscale(frame.right,x),vscale(frame.forward,y)));if(!walk(q,10))continue;for(let i=0;i<20&&!actor.grounded;i++)tick();if(actor.grounded&&(found=preview()))break;}}
 assert.ok(found,'actual remaining mounted mineral exposure');assert.ok(!match.volumeHaul.trace.blocked,'retarget preserves a genuinely clear cable');assert.equal(command('volume-haul',{action:'finish'}).error,null);assert.equal(command('volume-haul',{action:'install-head',direction:found.direction}).error,null);assert.equal(match.volumeHaul.head.material,material);console.log('CAMPAIGN_REMOUNT_PASS',JSON.stringify({material,head:match.volumeHaul.head.base,route:match.volumeHaul.route.length,core:match.coreHealth,health:player.health}));
 }else throw Error('Unknown stage '+stage);
await save();console.log('CAMPAIGN_DRIVER_PASS',JSON.stringify({stage,ticks,...report()}));
