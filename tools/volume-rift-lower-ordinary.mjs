// Continue an actual completed ordinary Rift survey through a second local
// physical water route; all movement and pump/terminal commands authoritative.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';import {dirname} from 'node:path';
import {createMatch,addPlayer,applyCommand,stepMatch} from '../shared/simulation/match.js';
import {parseVolumeCommand,serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {readVolumeCampaign,beginCampaignTransit,orbitalCampaignAction,campaignRiftSeed} from '../shared/simulation/volume-campaign.js';
import {riftRouteStatus,riftLowerRouteStatus,riftCoordinates,riftWaterAt} from '../shared/simulation/volume-rift-facility.js';
import {totalBasinWater} from '../shared/simulation/volume-hydrology.js';
import {volumeDistanceToFootprint} from '../shared/simulation/volume-grid.js';
import {vlength,vsub,vscale,vnorm,vadd,vdot,volumeDepth,planetSurfaceRadius} from '../shared/simulation/planet-volume.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
const [source,dest]=process.argv.slice(2);if(!source||!dest)throw Error('Provide actual completed survey campaign and separate output');
const raw=JSON.parse(await readFile(source,'utf8')),root=raw.root,seed=campaignRiftSeed(root);let campaign=readVolumeCampaign(raw,root);assert.ok(campaign&&campaign.active==='origin'&&campaign.worlds.rift.riftHydrology.progress.complete&&!campaign.worlds.origin.powerOverride&&!campaign.worlds.origin.research.volume.testAccess);
const origin=structuredClone(campaign.worlds.origin);
const transit=(from,save=campaign.worlds[from])=>{const r=beginCampaignTransit(campaign,{serial:campaign.serial,from,save,cargo:{}});assert.equal(r.error,null);campaign=r.campaign;for(const action of ['dock','clear','arrive']){const result=orbitalCampaignAction(campaign,{serial:campaign.serial,action});assert.equal(result.error,null);campaign=result.campaign;}};
transit('origin');const match=createMatch(0,seed,{volume:true,raw:campaign.worlds.rift}),player=addPlayer(match,'local'),a=player.volumeActor,w=match.volumeWorld,f=w.riftFacility,h=match.riftHydrology;let seq=player.volumeMove.seq,id=Math.max(0,player.volumeLastAction)+1,ticks=0,maxWade=0;
const pos=()=>riftCoordinates(f.radius,a.position),report=()=>({time:match.time,phase:match.phase,core:match.coreHealth,health:player.health,position:pos(),depth:volumeDepth(w,a.position),routes:riftRouteStatus(h),lower:riftLowerRouteStatus(h),extension:h.extension,energy:h.energyKJ});
function cmd(type,fields){const parsed=parseVolumeCommand({type,id:id++,...fields});assert.ok(parsed);return applyCommand(match,player,parsed);}
function tick(move={x:0,y:0,yaw:0,jump:false}){const before=[...a.position],result=applyCommand(match,player,parseVolumeCommand({type:'volume-move',seq:++seq,...move}));assert.equal(result.error,null);stepMatch(match,50);ticks++;maxWade=Math.max(maxWade,riftWaterAt(h,a.position)?.depth??0);assert.notEqual(match.phase,'lost','actual base survived');assert.ok(player.health>15,'actual explorer survives');assert.ok(vlength(vsub(before,a.position))<150,'no teleport');return vlength(vsub(before,a.position));}
function walk(goal,tol=12){let stalled=0;for(let i=0;i<420;i++){const d=vsub(goal,a.position),flat=vsub(d,vscale(a.frame.up,vdot(d,a.frame.up))),distance=vlength(flat);if(distance<tol){tick();return true;}const direction=vnorm(flat),yaw=Math.atan2(-vdot(direction,a.frame.right),vdot(direction,a.frame.forward)),offset=stalled>=14?(Math.floor(stalled/10)%2?1:-1)*.52:0,jump=a.grounded&&stalled>=9&&stalled%10===9;const moved=tick({x:0,y:1,yaw:yaw+offset,jump});if(moved<1)stalled++;else stalled=Math.max(0,stalled-1);if(stalled>50)break;}return false;}
const go=(x,y)=>{assert.ok(walk(f.point(x,y,f.offset)),'actual route blocked '+JSON.stringify({x,y,...report()}));console.log('RIFT_LOWER_WAYPOINT',JSON.stringify({target:[x,y],position:pos(),depth:volumeDepth(w,a.position)}));};
const route=points=>{for(const [x,y] of points)go(x,y);};
const water=totalBasinWater(h.system),energy=h.energyKJ;assert.ok(h.progress.complete&&!h.extension.started&&riftLowerRouteStatus(h).unsafe);
assert.equal(cmd('volume-rift-pump',{enabled:true,direction:'gallery'}).error,'out-of-range');
route([[-60,48],[-120,48],[-180,20],[-200,0],[-250,0],[-300,0],[-345,16]]);
assert.equal(cmd('volume-rift-pump',{enabled:true,direction:'gallery'}).error,null);for(let i=0;i<2400&&!h.extension.cleared;i++)tick();assert.ok(h.extension.cleared);assert.equal(cmd('volume-rift-pump',{enabled:false,direction:'gallery'}).error,null);assert.ok(riftRouteStatus(h)[0].unsafe,'return flow refloods archive');console.log('RIFT_REVERSE_DRAIN',JSON.stringify(report()));
route([[-320,0],[-280,0],[-240,0],[-200,0],[-180,48],[-180,112],[-220,200]]);
function surfaceWalk(tx,ty){
 const size=32,key=(x,y)=>x+','+y,cache=new Map(),blocked=new Set(),goal=[Math.round(tx/size)*size,Math.round(ty/size)*size],offsets=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
 const at=(x,y)=>{const k=key(x,y);if(cache.has(k))return cache.get(k);const n=vnorm(f.point(x,y,0)),r=planetSurfaceRadius(w,n),hit=raycastVolume(w,vscale(n,r+84),vscale(n,-1),180);const p=hit&&volumeDepth(w,hit.point)<20&&vdot(hit.normal,n)>.42?vadd(hit.point,vscale(n,1.3)):null,value=p??null;cache.set(k,value);return value;};
 for(let attempt=0;attempt<12;attempt++){
  const now=pos(),start=[Math.round(now.x/size)*size,Math.round(now.y/size)*size],h=(x,y)=>Math.hypot(x-goal[0],y-goal[1]),open=[{x:start[0],y:start[1],cost:0,f:h(...start),path:[]}],best=new Map([[key(...start),0]]);let path=null;
  for(let i=0;open.length&&i<9000;i++){open.sort((a,b)=>a.f-b.f);const v=open.shift();if(v.cost!==best.get(key(v.x,v.y)))continue;if(h(v.x,v.y)<size+1){path=v.path;break;}const from=at(v.x,v.y)??a.position;
   for(const [dx,dy] of offsets){const x=v.x+dx*size,y=v.y+dy*size,k=key(x,y);if(x< -1250||x> -120||y<48||y>680||blocked.has(k))continue;const q=at(x,y);if(!q)continue;const slope=Math.abs(vlength(q)-vlength(from)),distance=vlength(vsub(q,from));if(slope>size*.76||distance>size*2.15)continue;const cost=v.cost+distance+slope*3;if(cost>=(best.get(k)??Infinity))continue;best.set(k,cost);open.push({x,y,cost,f:cost+h(x,y),path:[...v.path,[x,y]]});}}
  if(!path){console.log('RIFT_SURFACE_NO_PATH',JSON.stringify({start,goal,visited:best.size,cache:cache.size}));break;}let replan=false;for(const [x,y] of path){if(!walk(at(x,y),10)){blocked.add(key(x,y));replan=true;console.log('RIFT_SURFACE_REPLAN',JSON.stringify({x,y,position:pos()}));break;}assert.ok(volumeDepth(w,a.position)<30,'surface route stays above the facility');}
  if(!replan&&walk(f.point(tx,ty,f.offset),12)){console.log('RIFT_SURFACE_PATH',JSON.stringify({target:[tx,ty],points:path.length,position:pos()}));return;}
 }
 throw Error('actual surface route blocked '+JSON.stringify({target:[tx,ty],...report()}));
}
surfaceWalk(-1090,96);go(-1090,48);assert.ok(volumeDepth(w,a.position)<30,'walked to second entrance over real surface');
const descent=[[-1090,0],[-1060,0],[-1020,0],[-980,0],[-940,0],[-900,0],[-860,0],[-820,0],[-790,0],[-760,0],[-730,0],[-704,0]];route(descent);
assert.equal(cmd('volume-rift-survey',{site:'gallery-lower'}).error,null);assert.equal(cmd('volume-rift-survey',{site:'gallery-lower'}).error,'already-surveyed');assert.ok(h.extension.sample);
route(descent.slice(0,-1).reverse());go(-1090,48);go(-1090,96);surfaceWalk(-220,200);route([[-180,112],[-180,48],[-200,0],[-250,0],[-300,0],[-345,16]]);
assert.equal(cmd('volume-rift-survey',{site:'gallery-report'}).error,null);assert.equal(cmd('volume-rift-survey',{site:'gallery-report'}).error,'already-surveyed');assert.ok(h.extension.complete&&h.progress.complete);assert.ok(Math.abs(totalBasinWater(h.system)-water)<1e-4&&h.energyKJ<energy);console.log('RIFT_LOWER_COMPLETE',JSON.stringify(report()));
route([[-320,0],[-280,0],[-240,0],[-200,0],[-160,20],[-120,48],[-60,48],[-60,8]]);assert.ok(volumeDepth(w,a.position)<30);const relay=match.units.find(u=>u.kind==='relay'&&u.hp>0);assert.ok(relay&&volumeDistanceToFootprint(a.position,relay,w.radius)<=105);
const save=serializeVolumeMatch(match);await mkdir(dirname(dest),{recursive:true});await writeFile(dest,JSON.stringify(save));const restored=createMatch(0,seed,{volume:true,raw:save});addPlayer(restored,'local');assert.deepEqual(restored.riftHydrology.extension,h.extension);assert.ok(Math.abs(totalBasinWater(restored.riftHydrology.system)-water)<1e-4);
transit('rift',save);assert.equal(campaign.active,'origin');assert.deepEqual(campaign.worlds.origin,origin);assert.ok(campaign.worlds.rift.riftHydrology.extension.complete);await writeFile(dest+'.campaign.json',JSON.stringify(campaign));console.log('RIFT_LOWER_ORDINARY_PASS',JSON.stringify({ticks,maxWade,...report()}));
