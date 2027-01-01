import {unit} from '../shared/simulation/factory.js';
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
import {vlength,vsub,vscale,vadd,vdot,vnorm,volumeDepth,starterGeologyBodies} from '../shared/simulation/planet-volume.js';
import {physicalVolumeGridGround,radialToVolumeGrid,volumePlacementLevel,volumeFootprintsOverlap} from '../shared/simulation/volume-grid.js';
import {lineClearVolume} from '../shared/simulation/volume-combat.js';
const [source,dest,stage='return-surface']=process.argv.slice(2);if(!source||!dest)throw Error('Use actual checkpoint input and separate output path');
const raw=JSON.parse(await readFile(source,'utf8'));assert.equal(raw.version,2);assert.ok(!raw.powerOverride,'ordinary save only');
const match=createMatch(0,raw.seed,{volume:true,raw}),player=addPlayer(match,'local'),world=match.volumeWorld,actor=player.volumeActor;
let seq=player.volumeMove.seq,id=Math.max(0,player.volumeLastAction)+1,ticks=0,lastShot=-Infinity;
const report=()=>({time:match.time,phase:match.phase,core:match.coreHealth,health:player.health,position:actor.position,depth:volumeDepth(world,actor.position),grid:radialToVolumeGrid(actor.position),bag:player.bag,programme:{iron:match.research.volume.ironDelivered,haul:match.research.volume.haulMaterialDelivered,auto:match.research.volume.autoHauled,autoHematite:match.research.volume.autoHematiteDelivered,autoGraphite:match.research.volume.autoGraphiteDelivered,autoIron:match.research.volume.autoIronDelivered}});
const command=(type,fields={})=>{const data={type,id:id++,...fields},parsed=parseVolumeCommand(data)??parseCommand(data);assert.ok(parsed,'real command '+type);return applyCommand(match,player,parsed);};
function defend(){if(match.time-lastShot<450)return;const here=vadd(actor.position,vscale(actor.frame.up,13));const enemy=[...match.volumeCombat.enemies.values()].filter(e=>e.health>0&&(e.raid||['chase','windup','attack','charge','pursuit'].includes(e.phase))&&e.kind!=='lamellid').map(e=>({e,at:vadd(e.actor.position,vscale(e.actor.frame.up,9)),d:vlength(vsub(e.actor.position,actor.position))})).filter(e=>e.d<110&&lineClearVolume(world,here,e.at)).sort((a,b)=>a.d-b.d)[0];if(enemy){const r=command('volume-fire',{direction:vnorm(vsub(enemy.at,here))});if(!r.error)lastShot=match.time;}}
function tick(move={x:0,y:0,yaw:0,jump:false}){defend();const prior=[...actor.position];const result=applyCommand(match,player,parseVolumeCommand({type:'volume-move',seq:++seq,...move}));assert.equal(result.error,null);stepMatch(match,50);ticks++;if(match.phase==='lost')throw Error('base genuinely lost '+JSON.stringify(report()));if(vlength(vsub(actor.position,prior))>150)throw Error('actor teleported/died during ordinary traversal '+JSON.stringify(report()));if(player.health<18)throw Error('unsafe health; halt and recover '+JSON.stringify(report()));}
function walk(goal,tol=12){let stalled=0;for(let i=0;i<420;i++){const d=vsub(goal,actor.position),flat=vsub(d,vscale(actor.frame.up,vdot(d,actor.frame.up))),distance=vlength(flat);if(distance<tol){tick();return true;}if(distance<.01)return false;const dir=vnorm(flat),yaw=Math.atan2(-vdot(dir,actor.frame.right),vdot(dir,actor.frame.forward));const before=[...actor.position],offset=stalled>=14?(Math.floor(stalled/10)%2?1:-1)*.52:0,jump=actor.grounded&&stalled>=9&&stalled%10===9;tick({x:0,y:1,yaw:yaw+offset,jump});if(vlength(vsub(actor.position,before))<1)stalled++;else stalled=Math.max(0,stalled-1);if(stalled>50)break;}return false;}
function segment(from,to,tol=12){const n=Math.max(1,Math.ceil(vlength(vsub(to,from))/30));for(let i=1;i<=n;i++){const goal=vadd(from,vscale(vsub(to,from),i/n));assert.ok(walk(goal,tol),'physical path blocked '+JSON.stringify({goal,...report()}));}}
const grid=(x,y)=>physicalVolumeGridGround(world,x,y,{accurate:true});
const unitAt=(kind,x,y)=>match.units.find(u=>u.kind===kind&&u.x===x&&u.y===y);
const build=(kind,x,y,dir=0)=>{const r=command('build',{kind,x,y,dir,portLane:0});assert.equal(r.error,null,JSON.stringify({kind,x,y,r,...report()}));const p=unitAt(kind,x,y);assert.ok(p);return p;};
const unitId=p=>[...match.unitsById].find(([,u])=>u===p)?.[0];
const transfer=(p,resource,direction,quantity)=>command('transfer',{unitId:unitId(p),resource,direction,quantity});
function waitFor(pred,max=3000,label='physical process'){for(let i=0;i<max;i++){if(pred())return;tick();}throw Error('timed out '+label+' '+JSON.stringify(report()));}

async function save(){await mkdir(dirname(dest),{recursive:true});await writeFile(dest,JSON.stringify(serializeVolumeMatch(match)));}
console.log('CAMPAIGN_DRIVER_START',JSON.stringify({stage,...report()}));
if(stage==='return-surface'){
 assert.ok(match.research.volume.autoHauled>=8&&match.research.volume.autoHematiteDelivered>=2);
 const mouth=world.mouth,[iron,graphite]=starterGeologyBodies(world),deep=volumeDepth(world,actor.position)>190;let current=[...actor.position];
 const ascent=deep?[iron.air,...mouth.tunnel.slice(1,6).reverse(),mouth.approach]:[graphite.air,...mouth.tunnel.slice(1,5).reverse(),mouth.approach];for(const goal of ascent){segment(current,goal,14);current=goal;console.log('CAMPAIGN_RETURN_WAYPOINT',JSON.stringify({depth:volumeDepth(world,actor.position),position:actor.position,core:match.coreHealth,health:player.health}));}
 assert.ok(volumeDepth(world,actor.position)<25,'actual physical ascent');
 for(const [x,y] of [[3232,2936],[3256,2944],[3280,2944],[3296,2960],[3296,2984],[3296,3008],[3296,3032],[3296,3056]])assert.ok(walk(grid(x,y),12),'surface waypoint '+x+','+y);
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
 for(const [x,y] of [[2944,2920],[2976,2920],[3008,2920],[3040,2920],[3088,2920],[3120,2920]])assert.ok(walk(grid(x,y),14),'return service walkway');const repair=unitAt('repairbay',3040,2976);assert.ok(repair&&repair.powered);if(player.bag.stone>=8){const result=transfer(repair,'stone','deposit',Math.min(8-(repair.stone??0),player.bag.stone));console.log('FORTIFY_MAINTENANCE',JSON.stringify({x:repair.x,y:repair.y,moved:result.moved,error:result.error}));}
 assert.ok(west.powered&&north.powered&&reserve.powered);await save();console.log('CAMPAIGN_FORTIFY_PASS',JSON.stringify({core:match.coreHealth,health:player.health,turrets:match.units.filter(p=>p.kind==='turret'&&p.hp>0).length,generators:match.units.filter(p=>p.kind==='machine'&&p.hp>0).length}));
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
 const rawStore=unitAt('crate',3200,2976),feeder=unitAt('feeder',3168,2976),furnace=unitAt('furnace',3104,2976),repair=unitAt('repairbay',3040,2976);assert.ok(rawStore&&feeder&&furnace&&repair&&match.volumeHaul?.head);assert.equal(feeder.filter,'auto');
 // Stand between the repair bay and raw store, keeping both transfers legal.
 if(vlength(vsub(actor.position,grid(3120,2920)))>60){const at=radialToVolumeGrid(actor.position);if(at.x>3240){for(const [x,y] of [[3296,3032],[3296,3008],[3296,2984],[3296,2960],[3280,2944],[3256,2944],[3232,2936],[3216,2920],[3192,2920]])assert.ok(walk(grid(x,y),14),'service walkway');}assert.ok(walk(grid(3120,2920),12),'service point');}
 const progress=match.research.volume;let last=[progress.autoHematiteDelivered,progress.autoGraphiteDelivered,progress.autoIronDelivered].join(':'),lastProgress=0,cleared=0,supplied=0;
 const exhausted=()=>['vein-exhausted-or-out-of-reach','foundation-protected','foundation-lost'].includes(match.volumeHaul.head.reason)&&Object.values(match.volumeHaul.head.buffer).every(n=>!n)&&match.volumeHaul.capsule.mode==='upper'&&Object.values(match.volumeHaul.capsule.cargo).every(n=>!n);
 for(let i=0;i<12000;i++){
  if(i%20===0){for(const k of ['stone','ore','crystal','cuprite','cassiterite','sulfur','ice'])if((rawStore[k]??0)>=12){const r=transfer(rawStore,k,'withdraw',Math.min(rawStore[k],24));cleared+=r.moved??0;}if((repair.stone??0)<3&&player.bag.stone>=3){const n=Math.min(8-(repair.stone??0),player.bag.stone),r=transfer(repair,'stone','deposit',n);supplied+=r.moved??0;}}
  tick();const signature=[progress.autoHematiteDelivered,progress.autoGraphiteDelivered,progress.autoIronDelivered].join(':');if(signature!==last){last=signature;lastProgress=i;console.log('CAMPAIGN_AUTO_PROGRESS',JSON.stringify({time:match.time,hematite:progress.autoHematiteDelivered,graphite:progress.autoGraphiteDelivered,iron:progress.autoIronDelivered,core:match.coreHealth,head:match.volumeHaul.head.reason}));}
  if(progress.autoIronDelivered>=30&&progress.autoHematiteDelivered>=60&&progress.autoGraphiteDelivered>=30||exhausted()&&i-lastProgress>1000||i-lastProgress>2800)break;
 }
 console.log('CAMPAIGN_AUTO_STAGE',JSON.stringify({core:match.coreHealth,cleared,supplied,head:match.volumeHaul.head.reason,buffer:match.volumeHaul.head.buffer,capsule:match.volumeHaul.capsule.mode,hematite:progress.autoHematiteDelivered,graphite:progress.autoGraphiteDelivered,iron:progress.autoIronDelivered}));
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
