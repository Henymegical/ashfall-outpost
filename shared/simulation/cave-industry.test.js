import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCaveIndustry,serializeCaveIndustry,placeCaveCable,removeCaveCable,deployCaveProbe,takeCaveProbe,upgradeCaveProbe,takeCaveCarrier,stepCaveIndustry,caveIndustryNetwork,caveIndustryLink,clearCaveCable,PROBE_TIME} from './cave-industry.js';
import {surveyCave} from './cave-layout.js';
import {earlyGeologyLeads,caveOreAt} from './ore-geology.js';
import {advanceFreight,caveFreightSite} from './freight.js';
import {unit,supply} from './factory.js';
import {createMatch,addPlayer,applyCommand,stepMatch} from './match.js';
import {projectMatch} from '../protocol/match-state.js';
import {parseCommand,readSnapshot} from '../protocol/index.js';

function setup(){
 const layout=surveyCave(1,10000),station=unit('freight',0,0),industry=createCaveIndustry();supply([station],true);
 const lead=material=>{const [id,p]=[...earlyGeologyLeads(layout)].find(([,v])=>v.key===material&&v.approach),cols=layout.grid[0].length,x=(id%cols+.5)*64,y=(Math.floor(id/cols)+.5)*64,dx=Math.sign(x-p.approach.x),dy=Math.sign(y-p.approach.y);return {id,x:x-dx*48,y:y-dy*48};};
 return {layout,station,industry,lead};
}
test('real cable nodes connect only through open terrain, are individually paid, and can be removed',()=>{
 const {layout,station,industry,lead}=setup(),player={...lead('resonite'),zone:'cave',bag:{wire:3}};
 assert.equal(caveIndustryLink(layout,industry,[],player),null);
 assert.equal(placeCaveCable(station,layout,industry,[],player).error,'industry-unlinked');assert.equal(player.bag.wire,3);
 Object.assign(player,{x:640,y:1888});assert.equal(placeCaveCable(station,layout,industry,[],player).moved,1);assert.equal(player.bag.wire,2);
 const net=caveIndustryNetwork(layout,industry,[]);assert.equal(net.connected.size,2);assert.equal(net.links.length,1);assert.ok(clearCaveCable(layout,[],net.links[0].a,net.links[0].b));
 assert.ok(caveIndustryLink(layout,industry,[],lead('resonite')));
 assert.equal(removeCaveCable(layout,industry,player).moved,1);assert.equal(player.bag.wire,3);assert.equal(caveIndustryLink(layout,industry,[],lead('resonite')),null);
 assert.ok(!clearCaveCable(layout,[],{x:544,y:1888},{x:40,y:40}));
});
test('a powered portable extractor mines one real wall, pauses on power loss and survives save, harvest and removal',()=>{
 const {layout,station,industry,lead}=setup(),target=lead('hematite'),player={...target,zone:'cave',stock:{caveprobe:1},bag:{hematite:0}};
 assert.equal(deployCaveProbe(station,layout,industry,[],player,'wall:'+target.id).moved,1);assert.equal(player.stock.caveprobe,0);
 const probe=industry.probes[0],expected=caveOreAt(layout,target.id).grade;
 assert.deepEqual(stepCaveIndustry(station,layout,industry,[],PROBE_TIME-1),[]);assert.equal(layout.dug.size,0);
 supply([station],false);stepCaveIndustry(station,layout,industry,[],10000);assert.equal(probe.elapsed,PROBE_TIME-1);assert.equal(probe.powered,false);
 supply([station],true);assert.deepEqual(stepCaveIndustry(station,layout,industry,[],1),[target.id]);assert.ok(layout.dug.has(target.id));assert.equal(probe.cargo.hematite,expected);assert.equal(player.bag.hematite,0);
 assert.deepEqual(stepCaveIndustry(station,layout,industry,[],20000),[]);assert.equal(probe.cargo.hematite,expected);
 const restored=createCaveIndustry(serializeCaveIndustry(industry));assert.equal(restored.probes[0].cargo.hematite,expected);assert.equal(restored.probes[0].completed,true);
 assert.equal(takeCaveProbe(layout,restored,{...player,x:0},probe.id).error,'out-of-range');
 assert.ok(takeCaveProbe(layout,restored,player,probe.id).moved>0);assert.equal(player.bag.hematite,expected);
 assert.equal(takeCaveProbe(layout,restored,player,probe.id,true).moved,1);assert.equal(player.stock.caveprobe,1);assert.equal(restored.probes.length,0);
});
test('actual authoritative cave automation progresses while players are on surface, with scoped commands and no private yield',()=>{
 const m=createMatch(0,10000),a=addPlayer(m,'a'),b=addPlayer(m,'b'),station=unit('freight',640,640);station.id='lift';m.units.push(station);m.unitsById.set(station.id,station);m.powerOverride=true;supply(m.units,true);
 const [id,v]=[...earlyGeologyLeads(m.cave.layout)].find(([,v])=>v.key==='hematite'&&v.approach),cols=m.cave.layout.grid[0].length,x=(id%cols+.5)*64,y=(Math.floor(id/cols)+.5)*64,dx=Math.sign(x-v.approach.x),dy=Math.sign(y-v.approach.y);
 Object.assign(a,{x:x-dx*48,y:y-dy*48,zone:'cave',caveSector:1});
 const command={type:'cave-probe-deploy',id:1,targetId:'wall:'+id,zone:'cave',epoch:0,caveSector:1,afterMoveSeq:0};
 assert.deepEqual(parseCommand(command),command);assert.equal(parseCommand({...command,targetId:'x'.repeat(65)}),null);
 assert.equal(applyCommand(m,a,{...command,caveSector:2}).error,'wrong-zone');assert.equal(applyCommand(m,b,command).error,'wrong-zone');
 assert.equal(applyCommand(m,a,command).moved,1);Object.assign(a,m.terrain.entry,{zone:'surface'});
 for(let i=0;i<110;i++)stepMatch(m);
 const p=m.cave.industry.probes[0];assert.ok(m.cave.layout.dug.has(id));assert.ok(p.cargo.hematite>=2);assert.equal(p.completed,true);assert.equal(a.bag.hematite,0);assert.equal(b.bag.hematite,0);
 const snap=readSnapshot(projectMatch(m),'b');assert.equal(snap.cave.industry.probes[0].cargo.hematite,p.cargo.hematite);
});
test('manual cut that beats a portable probe never duplicates its ore',()=>{
 const {layout,station,industry,lead}=setup(),target=lead('hematite'),a={...target,zone:'cave',stock:{caveprobe:1},bag:{}};
 assert.equal(deployCaveProbe(station,layout,industry,[],a,'wall:'+target.id).moved,1);layout.dug.add(target.id);
 assert.deepEqual(stepCaveIndustry(station,layout,industry,[],PROBE_TIME),[]);assert.deepEqual(industry.probes[0].cargo,{});
});
test('paid hover capsule carries actual ore along connected cable, pauses, survives save, waits for lift and returns empty',()=>{
 const {layout,station,industry,lead}=setup(),target=lead('resonite'),player={x:640,y:1888,zone:'cave',bag:{wire:3,mechanism:1,cell:1,resonite:0},stock:{caveprobe:1}};
 assert.equal(placeCaveCable(station,layout,industry,[],player).moved,1);
 Object.assign(player,target);
 assert.equal(deployCaveProbe(station,layout,industry,[],player,'wall:'+target.id).moved,1);
 const probe=industry.probes[0],expected=caveOreAt(layout,target.id).grade,root=caveFreightSite(layout);
 assert.equal(upgradeCaveProbe(station,layout,industry,player,probe.id).moved,1);
 assert.equal(player.bag.wire,1);assert.equal(player.bag.mechanism,0);assert.equal(player.bag.cell,0);
 assert.equal(upgradeCaveProbe(station,layout,industry,player,probe.id).error,'full');
 stepCaveIndustry(station,layout,industry,[],PROBE_TIME-50);
 stepCaveIndustry(station,layout,industry,[],50);
 assert.equal(industry.carriers.length,1);const c=industry.carriers[0];
 assert.equal(c.count,expected);assert.equal(probe.cargo.resonite,undefined);assert.equal(station.freightCount,0);
 assert.ok(Math.hypot(c.x-probe.x,c.y-probe.y)>0);assert.ok(Math.hypot(c.x-root.x,c.y-root.y)>64);
 assert.equal(takeCaveProbe(layout,industry,player,probe.id,true).error,'industry-carrier-active');
 supply([station],false);const at={x:c.x,y:c.y};stepCaveIndustry(station,layout,industry,[],1000);assert.equal(c.x,at.x);assert.equal(c.y,at.y);assert.equal(c.status,'waiting-power');
 const restored=createCaveIndustry(serializeCaveIndustry(industry));assert.equal(restored.carriers[0].count,expected);assert.equal(restored.probes[0].autoEnabled,true);assert.ok(!('route' in serializeCaveIndustry(industry).carriers[0]));
 supply([station],true);
 // Lift already occupied by another floor; the waiting capsule retains cargo.
 station.freightCount=1;station.process='hematite';station.freightDepth=1;
 for(let i=0;i<60;i++)stepCaveIndustry(station,layout,restored,[],50);
 assert.equal(restored.carriers[0].status,'waiting-lift');assert.equal(restored.carriers[0].count,expected);
 assert.equal(player.bag.resonite,0);advanceFreight(station,10000);
 stepCaveIndustry(station,layout,restored,[],50);assert.equal(station.freightCount,expected);assert.equal(station.process,'resonite');assert.equal(restored.carriers[0].returning,true);
 for(let i=0;i<420;i++){stepCaveIndustry(station,layout,restored,[],50);advanceFreight(station,50);}
 assert.equal(station.resonite,expected);assert.equal(station.freightCount,0);assert.ok(restored.carriers.length===0||restored.carriers.every(c=>c.resource!=='resonite'));assert.equal(player.bag.resonite,0);
});
test('severed cable stops a loaded capsule outside the root, and recovering it transfers cargo exactly once',()=>{
 const {layout,station,industry,lead}=setup(),target=lead('resonite'),player={x:640,y:1888,zone:'cave',bag:{wire:3,mechanism:1,cell:1},stock:{caveprobe:1}};
 assert.equal(placeCaveCable(station,layout,industry,[],player).moved,1);Object.assign(player,target);
 assert.equal(deployCaveProbe(station,layout,industry,[],player,'wall:'+target.id).moved,1);
 const probe=industry.probes[0];assert.equal(upgradeCaveProbe(station,layout,industry,player,probe.id).moved,1);
 stepCaveIndustry(station,layout,industry,[],PROBE_TIME-50);stepCaveIndustry(station,layout,industry,[],50);
 const c=industry.carriers[0],n=c.count;Object.assign(player,{x:640,y:1888});assert.equal(removeCaveCable(layout,industry,player).moved,1);
 stepCaveIndustry(station,layout,industry,[],50);assert.equal(c.status,'blocked');
 Object.assign(player,{x:c.x,y:c.y});assert.equal(takeCaveCarrier(industry,player,c.id).moved,n);assert.equal(takeCaveCarrier(industry,player,c.id).error,'no-target');assert.equal(player.bag.resonite,n);assert.equal(station.freightCount,0);
 assert.equal(parseCommand({type:'cave-carrier-take',id:1,targetId:c.id,zone:'cave',epoch:0,caveSector:1,afterMoveSeq:0}).targetId,c.id);
});
import {upgradeCaveProbeFollow} from './cave-industry.js';
import {FOLLOW_UPGRADE,FOLLOW_SPEED,PROBE_BUFFER,probeCargoCount} from './cave-probe-follow.js';
test('stage-four guide tracks a finite contiguous vein, moves under real power, respects the buffer and survives a mid-route save',()=>{
 const {layout,station,industry,lead}=setup(),target=lead('hematite'),player={...target,zone:'cave',stock:{caveprobe:1},bag:{mechanism:3,circuit:2,cell:2,wire:8}};
 assert.equal(deployCaveProbe(station,layout,industry,[],player,'wall:'+target.id).moved,1);
 const p=industry.probes[0],before={...player.bag};assert.equal(upgradeCaveProbeFollow(station,layout,industry,player,p.id,3).error,'research-incomplete');assert.deepEqual(player.bag,before);
 assert.equal(upgradeCaveProbeFollow(station,layout,industry,player,p.id,4).moved,1);
 for(const [k,n] of Object.entries(FOLLOW_UPGRADE))assert.equal(player.bag[k],before[k]-n);
 assert.equal(upgradeCaveProbeFollow(station,layout,industry,player,p.id,4).error,'full');
 assert.deepEqual(stepCaveIndustry(station,layout,industry,[],PROBE_TIME),[target.id]);const first=p.cargo.hematite,origin={x:p.x,y:p.y};
 stepCaveIndustry(station,layout,industry,[],50);
 if(!p.relocation){Object.assign(player,{x:p.x,y:p.y});assert.equal(placeCaveCable(station,layout,industry,[],player).moved,1);stepCaveIndustry(station,layout,industry,[],50);}
 assert.ok(p.relocation,JSON.stringify(p));const next=p.relocation.targetId;assert.ok(!layout.dug.has(next));
 for(let i=0;i<6;i++)stepCaveIndustry(station,layout,industry,[],100);
 assert.ok(Math.hypot(p.x-origin.x,p.y-origin.y)>0&&p.relocation,'moves instead of teleporting');const stopped={x:p.x,y:p.y};
 supply([station],false);stepCaveIndustry(station,layout,industry,[],1000);assert.deepEqual({x:p.x,y:p.y},stopped);
 const restored=createCaveIndustry(serializeCaveIndustry(industry)),q=restored.probes[0];assert.deepEqual(q.relocation,p.relocation);assert.equal(q.followKey,'hematite');assert.deepEqual(q.cuts,[target.id]);
 supply([station],true);let travel=0;
 for(let i=0;i<100&&q.relocation;i++){const old={x:q.x,y:q.y};stepCaveIndustry(station,layout,restored,[],100);const d=Math.hypot(q.x-old.x,q.y-old.y);assert.ok(d<=FOLLOW_SPEED*.1+1e-8);travel+=d;}
 assert.ok(travel>10);assert.equal(q.targetId,next);assert.equal(q.completed,false);assert.ok(!layout.dug.has(next));
 assert.deepEqual(stepCaveIndustry(station,layout,restored,[],PROBE_TIME),[next]);assert.equal(q.cargo.hematite,first+caveOreAt(layout,next).grade);assert.ok(layout.dug.has(next));assert.ok(probeCargoCount(q)<=PROBE_BUFFER);
 q.cargo.stone=PROBE_BUFFER;stepCaveIndustry(station,layout,restored,[],1000);assert.ok(!q.relocation);const count=q.cargo.hematite;stepCaveIndustry(station,layout,restored,[],10000);assert.equal(q.cargo.hematite,count);
 Object.assign(player,{x:q.x,y:q.y});assert.ok(takeCaveProbe(layout,restored,player,q.id,true).moved>0);assert.equal(player.stock.caveprobe,1);assert.equal(player.bag.mechanism,before.mechanism);
});
test('new scoped guide command cannot bypass server qualification with fabricated client stage, and manual mining wins without duplicate output',()=>{
 const m=createMatch(0,10000),a=addPlayer(m,'a'),station=unit('freight',640,640);station.id='lift';m.units.push(station);m.unitsById.set(station.id,station);m.powerOverride=true;supply(m.units,true);
 const [id,v]=[...earlyGeologyLeads(m.cave.layout)].find(([,v])=>v.key==='hematite'&&v.approach),cols=m.cave.layout.grid[0].length,x=(id%cols+.5)*64,y=(Math.floor(id/cols)+.5)*64,dx=Math.sign(x-v.approach.x),dy=Math.sign(y-v.approach.y);
 Object.assign(a,{x:x-dx*48,y:y-dy*48,zone:'cave',caveSector:1});Object.assign(a.bag,{...FOLLOW_UPGRADE,wire:8});
 const scope={zone:'cave',epoch:0,caveSector:1,afterMoveSeq:0};
 assert.equal(applyCommand(m,a,{...scope,type:'cave-probe-deploy',targetId:'wall:'+id}).moved,1);const p=m.cave.industry.probes[0];
 const cmd={...scope,type:'cave-probe-follow',id:10,targetId:p.id};
 assert.deepEqual(parseCommand({...cmd,stage:99}),cmd);assert.equal(applyCommand(m,a,{...cmd,stage:99}).error,'research-incomplete');
 m.rocketModules=4;assert.equal(applyCommand(m,a,{...cmd,caveSector:2}).error,'wrong-zone');assert.equal(applyCommand(m,a,cmd).moved,1);
 for(let i=0;i<110;i++)stepMatch(m,50);
 if(!p.relocation){Object.assign(a,{x:p.x,y:p.y});assert.equal(applyCommand(m,a,{...scope,type:'cave-cable-place'}).moved,1);stepMatch(m,50);}
 assert.ok(p.relocation,JSON.stringify(p));const next=p.relocation.targetId,ore=p.cargo.hematite;m.cave.layout.dug.add(next);
 for(let i=0;i<100&&p.relocation;i++)stepMatch(m,50);
 assert.equal(p.cargo.hematite,ore,'manual miner already took this cell; probe never gets second yield');
 const snap=readSnapshot(projectMatch(m),'a');assert.equal(snap.cave.industry.probes[0].followEnabled,true);
});
import {createGroundResearch} from './ground-research.js';
test('guided extractor and real hover capsule deliver more than one mineralized cell with actual lift backpressure',()=>{
 const {layout,station,industry,lead}=setup(),target=lead('hematite'),player={...target,zone:'cave',stock:{caveprobe:1},bag:{mechanism:3,circuit:1,cell:2,wire:10}};
 assert.equal(deployCaveProbe(station,layout,industry,[],player,'wall:'+target.id).moved,1);
 const p=industry.probes[0],research=createGroundResearch();
 assert.equal(upgradeCaveProbeFollow(station,layout,industry,player,p.id,4).moved,1);
 assert.equal(upgradeCaveProbe(station,layout,industry,player,p.id).moved,1);
 let extraCable=false,previous=0,steps=0;
 for(;steps<1500;steps++){
  stepCaveIndustry(station,layout,industry,[],50);advanceFreight(station,50,research);
  if(p.status==='waiting-link'&&!extraCable){Object.assign(player,{x:p.x,y:p.y});assert.equal(placeCaveCable(station,layout,industry,[],player).moved,1);extraCable=true;}
  assert.ok(station.hematite>=previous);previous=station.hematite;
  const produced=p.cuts.reduce((n,id)=>n+caveOreAt(layout,id).grade,0);
  assert.ok(station.hematite+(station.process==='hematite'?station.freightCount:0)+(p.cargo.hematite??0)+industry.carriers.filter(c=>c.resource==='hematite').reduce((n,c)=>n+c.count,0)<=produced);
  assert.ok(probeCargoCount(p)<=PROBE_BUFFER);
  if(p.cuts.length>=2&&station.hematite>=p.cuts.slice(0,2).reduce((n,id)=>n+caveOreAt(layout,id).grade,0))break;
 }
 assert.ok(steps<1500,JSON.stringify({p,carrier:industry.carriers,station}));
 assert.ok(research.autoFreight>=station.hematite);assert.equal(player.bag.hematite??0,0);assert.ok(p.cuts.length>=2);
});
