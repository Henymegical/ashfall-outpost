import test from 'node:test';
import assert from 'node:assert/strict';
import {surveyCave} from './cave-layout.js';
import {CAVE_CREATURES,caveCreatureSpawns,caveCreatureProfile,caveCreatureReward,caveCreatureFury,isCaveBoss,caveCreatureShotDamage,caveCreatureExposed} from './cave-creatures.js';
import {createCaveCreature,stepCaveCreature,caveBurstHits,caveContactHits,caveCanStand,stepCave,caveFire,createCave} from './cave.js';
import {createMatch,addPlayer} from './match.js';
import {projectMatch} from '../protocol/match-state.js';
import {readSnapshot} from '../protocol/index.js';

const open={open:()=>true};
test('seeded excavation has four ordinary roles and one distant reachable sector boss without changing room ids or geology',()=>{
  const seeds=[null,54,8237,...Array.from({length:64},(_,i)=>i)];
  for(const seed of seeds)for(const sector of [1,2,3]){
    const layout=surveyCave(sector,seed),before=JSON.stringify(layout.grid),spawns=caveCreatureSpawns(layout,sector);
    assert.deepEqual(spawns,caveCreatureSpawns(layout,sector));
    assert.equal(JSON.stringify(layout.grid),before);
    const unique=new Set(spawns.map(s=>s.id));assert.equal(unique.size,spawns.length);
    assert.equal(spawns.filter(isCaveBoss).length,1,`${seed}/${sector}`);
    assert.deepEqual(spawns.slice(0,4).map(s=>s.species),['runner','spitter','skitter','bell']);
    const crystals=layout.grid.flatMap((row,y)=>row.flatMap((c,x)=>c==='c'?[{x:(x+.5)*64,y:(y+.5)*64}]:[]));
    for(const spawn of spawns){
      assert.ok(spawn.id===spawn.room||spawn.id===100+spawn.room&&sector>1);assert.ok(spawn.id>=2);
      assert.ok(caveCanStand(layout,crystals,spawn.home.x,spawn.home.y,caveCreatureProfile(spawn).radius));
    }
    const boss=spawns.find(isCaveBoss);assert.ok(boss.id>=6);assert.equal(boss.species,sector===3?'crusher':'warden');
    if(sector===3)assert.equal(caveCreatureSpawns(layout,2).find(isCaveBoss).id,boss.id);
    // Existing room paths connect; verify the lair itself can be reached from
    // the same entry using legal player positions and mineable crystal cells.
    const cols=layout.grid[0].length,rows=layout.grid.length,startX=Math.floor(layout.exit.x/64),startY=Math.floor(layout.exit.y/64),goal=Math.floor(boss.home.y/64)*cols+Math.floor(boss.home.x/64);
    const queue=[[startX,startY]],seen=new Set([startY*cols+startX]);
    for(let i=0;i<queue.length;i++)for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const x=queue[i][0]+dx,y=queue[i][1]+dy,k=y*cols+x;
      if(x<0||x>=cols||y<0||y>=rows||seen.has(k)||!layout.open((x+.5)*64,(y+.5)*64,10))continue;
      seen.add(k);queue.push([x,y]);
    }
    assert.ok(seen.has(goal),`unreachable ${seed}/${sector}`);
    const enemy=createCaveCreature(boss.home,boss.id,boss.species,sector);
    assert.equal(enemy.maxHp,caveCreatureProfile(boss).hp+(sector-1)*2);
    assert.equal(caveCreatureReward(enemy),caveCreatureProfile(boss).reward+(sector-1)*2);
    assert.equal(createCaveCreature({x:0,y:0},2,'runner',sector).hp,CAVE_CREATURES.runner.hp+sector-1);
  }
});
test('skitter pounce locks direction, travels faster, then retreats instead of immediately repeating',()=>{
  const e=createCaveCreature({x:0,y:0},4),target={x:75,y:0};
  stepCaveCreature(open,[],e,target,100,50);
  assert.equal(e.charge,790);
  for(let t=150;t<790;t+=50)assert.equal(stepCaveCreature(open,[],e,{x:0,y:80},t,50).hit,false);
  assert.equal(e.x,0);assert.equal(e.headingX,1);assert.equal(e.headingY,0);
  const dash=stepCaveCreature(open,[],e,target,800,50);
  assert.ok(dash.contact&&e.x>19&&e.y===0);
  for(let t=850;t<=1000;t+=50)stepCaveCreature(open,[],e,target,t,50);
  assert.equal(e.charge,0);const recovery=e.recover;
  const before={...e};
  stepCaveCreature(open,[],e,{x:e.x+45,y:e.y},1200,50);
  assert.ok(e.x<before.x);assert.equal(e.recover,recovery);assert.equal(e.charge,0);
});
test('bell and Warden warn in place then release one wall-clipped pulse that can be dodged',()=>{
  for(const species of ['bell','warden']){
    const e=createCaveCreature({x:0,y:0},5,species),profile=caveCreatureProfile(e),target={x:44,y:0};
    const started=stepCaveCreature(open,[],e,target,100,50);assert.equal(started.burst,null);
    assert.equal(e.pulseAt,100+profile.pulseWindup);
    assert.equal(stepCaveCreature(open,[],e,{x:400,y:400},e.pulseAt-10,50).burst,null);
    assert.equal(e.x,0);assert.equal(e.y,0);
    const t=e.pulseAt,burst=stepCaveCreature(open,[],e,target,t,50).burst;
    assert.equal(burst.radius,profile.pulseRadius);assert.equal(burst.damage,profile.pulseDamage);
    assert.equal(caveBurstHits(open,burst,target),true);
    assert.equal(caveBurstHits(open,burst,{x:profile.pulseRadius+1,y:0}),false);
    assert.equal(caveBurstHits({open:(x)=>x<20||x>30},burst,target),false);
    assert.equal(stepCaveCreature(open,[],e,target,t+50,50).burst,null);assert.ok(e.recover>t);
  }
});
test('Warden launches an aimed three-seed fan, then a different five-seed pattern in phase two',()=>{
  const layout={open:()=>true,relief:{height:x=>x>20?18:0}},e=createCaveCreature({x:0,y:0},9,'warden'),target={x:220,y:0};
  stepCaveCreature(layout,[],e,target,100,50);
  assert.equal(e.fanCount,3);assert.equal(e.pulseAt,0);assert.equal(e.windup,1300);
  let evt=stepCaveCreature(layout,[],e,{x:-200,y:0},1300,50);
  const shots=[evt.spore,...evt.spores];assert.equal(shots.length,3);assert.equal(new Set(shots.map(s=>s.id)).size,3);
  assert.equal(evt.spore.dx,1);assert.equal(evt.spore.dy,0);assert.equal(evt.spore.originZ,22);
  assert.ok(shots.every(s=>s.originX===0&&s.originY===0&&Math.abs(Math.hypot(s.dx,s.dy)-1)<1e-8));
  assert.equal(stepCaveCreature(layout,[],e,target,1350,50).spore,null);
  e.hp=e.maxHp/2;assert.equal(caveCreatureFury(e),true);
  e.recover=0;e.x=0;e.y=0;
  stepCaveCreature(layout,[],e,target,4000,50);assert.equal(e.fanCount,5);
  evt=stepCaveCreature(layout,[],e,target,5200,50);assert.equal(1+evt.spores.length,5);
  assert.ok(evt.spores.every(s=>s.damage===CAVE_CREATURES.warden.sporeDamage));
});
test('the same authoritative pulse can hurt both present players but not a different-sector or surface peer',()=>{
  const enemy=createCaveCreature({x:0,y:0},5,'bell');enemy.pulseAt=100;enemy.pulseRadius=76;enemy.pulseX=enemy.pulseY=0;
  const mk=(id,zone,x,y,caveSector)=>({id,zone,x,y,caveSector,connected:true,health:100,flashUntil:0});
  const first=mk('a','cave',25,0,1),second=mk('b','cave',-25,0,1),outside=mk('c','surface',0,0),other=mk('d','cave',20,0,2),dodge=mk('e','cave',120,0,1);
  const match={time:100,players:new Map([first,second,outside,other,dodge].map(p=>[p.id,p])),cave:{sector:1,layout:open,vents:[],veins:[],enemies:[enemy],shots:[],spores:[]}};
  stepCave(match,50);
  assert.equal(first.health,84);assert.equal(second.health,84);assert.equal(outside.health,100);assert.equal(other.health,100);assert.equal(dodge.health,100);
  match.time+=50;stepCave(match,50);assert.equal(first.health,84);
});
test('Warden reward is awarded exactly once to the shooter and replicated as ordinary crystal inventory',()=>{
  const match=createMatch(0,8237),player=addPlayer(match,'first'),peer=addPlayer(match,'second');
  player.zone=peer.zone='cave';
  const boss=match.cave.enemies.find(e=>e.species==='warden');assert.ok(boss);
  boss.hp=1;const positions=[[0,1],[1,0],[0,-1],[-1,0]].map(([x,y])=>({x:boss.x+x*38,y:boss.y+y*38}));
  const start=positions.find(p=>match.cave.layout.open(p.x,p.y,10));assert.ok(start);
  Object.assign(player,start);match.cave.enemies=[boss];
  const previous=player.bag.crystal,other=peer.bag.crystal;
  const command={world:true,x:boss.x,y:boss.y};
  assert.equal(caveFire(match,player,command),null);
  assert.equal(player.bag.crystal,previous+caveCreatureReward(boss));assert.equal(peer.bag.crystal,other);
  assert.equal(match.cave.enemies.length,0);
  match.time=1000;assert.equal(caveFire(match,player,command),null);assert.equal(player.bag.crystal,previous+4);
  const localA=readSnapshot(projectMatch(match),'first'),localB=readSnapshot(projectMatch(match),'second');
  assert.equal(localA.bag.crystal,previous+4);assert.equal(localB.bag.crystal,other);assert.equal(localB.cave.enemies.length,0);
});

test('deep chamber shapes naturally host matching enemy roles while the first expedition stays unchanged',()=>{
 const types={gallery:'runner',rift:'spitter',vault:'bell',nest:'skitter'};
 for(const seed of [0,54,123,8237])for(const sector of [2,3]){
  const layout=surveyCave(sector,seed),late=caveCreatureSpawns(layout,sector).filter(s=>s.id>=6&&!isCaveBoss(s));
  for(const spawn of late)assert.equal(spawn.species,spawn.id>=100&&layout.rooms[spawn.room].kind==='vault'?'spindle':types[layout.rooms[spawn.room].kind]);
 }
});

test('vacant cave clears invisible windups and projectiles but preserves encounter health',()=>{
 const enemy=createCaveCreature({x:0,y:0},7,'warden',3);enemy.hp=7;enemy.windup=100;enemy.pulseAt=100;
 const cave={sector:3,layout:open,enemies:[enemy],veins:[],vents:[],spores:[{id:'expired',x:0,y:0,until:500}],shots:[],occupied:true};
 const player={id:'a',zone:'surface',caveSector:1,x:25,y:0,connected:true,health:100,flashUntil:0};
 const match={time:1200,cave,players:new Map([[player.id,player]])};stepCave(match,50);
 assert.equal(enemy.hp,7);assert.equal(enemy.windup,0);assert.equal(enemy.pulseAt,0);assert.equal(cave.spores.length,0);
 player.zone='cave';player.caveSector=3;stepCave(match,50);assert.equal(player.health,100);assert.ok(enemy.pulseAt>match.time||enemy.windup>match.time);
});


test('Crusher locks its straight body-clear charge, recoils at rock and opens an armoured weakpoint',()=>{
 const wall={open:(x,y,r)=>r<=3||x+r<100},e=createCaveCreature({x:0,y:0},8,'crusher',3),profile=caveCreatureProfile(e);
 stepCaveCreature(wall,[],e,{x:160,y:0},100,50);
 assert.equal(e.charge,1180);assert.equal(e.chargeLength,72);assert.equal(e.headingX,1);assert.equal(e.headingY,0);
 for(let t=150;t<1180;t+=50)stepCaveCreature(wall,[],e,{x:0,y:150},t,50);
 assert.equal(e.x,0);assert.equal(e.y,0);assert.equal(caveCreatureShotDamage(e,1179),1);
 let hit=false;for(let t=1180;e.charge;t+=50){const event=stepCaveCreature(wall,[],e,{x:62,y:0},t,50);hit||=event.hit;assert.equal(event.spore,null);}
 assert.ok(hit);assert.equal(e.y,0);assert.equal(e.x,72);assert.ok(e.chargeImpactAt>1180);assert.ok(caveCreatureExposed(e,e.chargeImpactAt));
 assert.equal(caveCreatureShotDamage(e,e.chargeImpactAt),2);assert.equal(caveCreatureShotDamage(e,e.exposedUntil),1);
 assert.equal(caveContactHits({open:(x)=>x<20||x>30},{x:0,y:0,radius:34,clip:true},{x:32,y:0}),false);
 assert.equal(caveCreatureReward(e),10);assert.equal(e.maxHp,24);
 const recovery=e.recover;const fury=createCaveCreature({x:0,y:0},8,'crusher',3);fury.hp=fury.maxHp/2;
 stepCaveCreature(wall,[],fury,{x:160,y:0},100,50);assert.equal(fury.charge,1180);
 for(let t=1180;fury.charge;t+=50)stepCaveCreature(wall,[],fury,{x:62,y:0},t,50);
 assert.ok(fury.recover<recovery);assert.ok(fury.exposedUntil<fury.recover);
});
test('Crusher close pulse has its own windup and no spores, same sector hit geometry',()=>{
 const e=createCaveCreature({x:0,y:0},8,'crusher',3),target={x:50,y:0};stepCaveCreature(open,[],e,target,100,50);
 assert.equal(e.pulseAt,1040);const event=stepCaveCreature(open,[],e,target,1040,50);assert.equal(event.burst.radius,78);assert.equal(event.burst.damage,19);assert.equal(event.spore,null);assert.ok(caveBurstHits(open,event.burst,target));assert.ok(!caveBurstHits(open,event.burst,{x:79,y:0}));
});


test('Crusher weakpoint and reward are authoritative, independent of client supplied damage and other sectors',()=>{
 const match=createMatch(0,8237),player=addPlayer(match,'first'),peer=addPlayer(match,'second'),deep=createCave(3);
 match.caves.set(3,deep);player.zone='cave';player.caveSector=3;peer.zone='cave';peer.caveSector=1;
 const boss=deep.enemies.find(isCaveBoss);assert.equal(boss.species,'crusher');boss.hp=3;deep.enemies=[boss];
 const start=[[0,1],[1,0],[0,-1],[-1,0]].map(([x,y])=>({x:boss.x+x*38,y:boss.y+y*38})).find(p=>caveCanStand(deep.layout,deep.veins,p.x,p.y,10));assert.ok(start);Object.assign(player,start);
 const previous=player.bag.crystal,other=peer.bag.crystal,command={world:true,x:boss.x,y:boss.y,damage:10000};
 assert.equal(caveFire(match,player,command),null);assert.equal(boss.hp,2);
 match.time=1000;boss.exposedUntil=1200;assert.equal(caveFire(match,player,command),null);assert.equal(deep.enemies.length,0);assert.equal(player.bag.crystal,previous+10);assert.equal(peer.bag.crystal,other);
 match.time=2000;assert.equal(caveFire(match,player,command),null);assert.equal(player.bag.crystal,previous+10);
 const a=readSnapshot(projectMatch(match),'first'),b=readSnapshot(projectMatch(match),'second');assert.equal(a.cave.sector,3);assert.equal(a.cave.enemies.length,0);assert.equal(b.cave.sector,1);assert.ok(b.cave.enemies.some(isCaveBoss));
});

test('deep Seismoweaver locks a remote ground burst at cast, not the moving player',()=>{
 const layout={open:()=>true},e=createCaveCreature({x:0,y:0},109,'spindle',3);
 stepCaveCreature(layout,[],e,{x:160,y:30},100,50);assert.equal(e.pulseX,160);assert.equal(e.pulseY,30);assert.equal(e.pulseAt,1460);
 const warning=stepCaveCreature(layout,[],e,{x:160,y:110},1200,50);assert.equal(warning.burst,null);
 const result=stepCaveCreature(layout,[],e,{x:160,y:110},1460,50);assert.ok(result.burst);assert.ok(caveBurstHits(layout,result.burst,{x:160,y:30}));assert.ok(!caveBurstHits(layout,result.burst,{x:160,y:110}));
});
test('deep strata introduce distinct boss and tunnelling fauna while all encounters stay on legal floor',()=>{
 let prism=0,burrow=0;
 for(const seed of [0,54,8237,10000,9999])for(let n=4;n<=24;n++){
  const l=surveyCave(n,seed),spawns=caveCreatureSpawns(l,n),boss=spawns.filter(isCaveBoss);
  assert.equal(boss.length,1,`${seed}/${n}`);assert.ok(['crusher','prism'].includes(boss[0].species));if(boss[0].species==='prism')prism++;
  burrow+=spawns.filter(s=>s.species==='burrower').length;
  const veins=l.grid.flatMap((row,y)=>row.flatMap((c,x)=>c==='c'?[{x:(x+.5)*64,y:(y+.5)*64}]:[]));
  for(const s of spawns)assert.ok(caveCanStand(l,veins,s.home.x,s.home.y,caveCreatureProfile(s).radius),`${seed}/${n} ${s.species}`);
  assert.equal(new Set(spawns.map(s=>s.id)).size,spawns.length);
 }
 assert.ok(prism>=50&&burrow>=100);
});
test('prism boss locks a radial ring, exposes a core after release, alternates a aimed pulse and changes phase',()=>{
 const e=createCaveCreature({x:0,y:0},8,'prism',7),target={x:170,y:0};
 stepCaveCreature(open,[],e,target,100,50);assert.equal(e.fanCount,8);const emit=e.windup;
 const a=stepCaveCreature(open,[],e,{x:0,y:170},emit,50),shots=[a.spore,...a.spores];
 assert.equal(shots.length,8);assert.ok(shots.every(s=>s.kind==='prism'&&s.slope===0));assert.equal(new Set(shots.map(s=>s.id)).size,8);
 for(let i=0;i<shots.length;i++){const p=shots[i],q=shots[(i+1)%shots.length];assert.ok(Math.abs(p.dx*q.dx+p.dy*q.dy-Math.cos(Math.PI/4))<1e-8);}
 assert.equal(caveCreatureShotDamage(e,emit),2);assert.equal(caveCreatureShotDamage(e,e.exposedUntil+1),1);
 stepCaveCreature(open,[],e,target,e.recover+1,50);assert.ok(e.pulseAt);assert.equal(e.pulseX,target.x);assert.equal(e.pulseY,target.y);
 const b=stepCaveCreature(open,[],e,{x:0,y:0},e.pulseAt,50);assert.equal(b.burst.x,target.x);assert.equal(caveBurstHits(open,b.burst,{x:0,y:0}),false);
 e.hp=Math.floor(e.maxHp/2);stepCaveCreature(open,[],e,target,e.recover+1,50);assert.equal(e.fanCount,10);
 const c=stepCaveCreature(open,[],e,target,e.windup,50);assert.equal(1+c.spores.length,10);
});
test('burrower telegraphs exact reachable landing, physically moves and damages only emergence, never through rock',()=>{
 const wall={open:(x,y,r=0)=>x+r<115},e=createCaveCreature({x:0,y:0},8,'burrower',5),target={x:90,y:0};
 stepCaveCreature(wall,[],e,target,100,50);assert.ok(e.charge>100);const end=e.pulseX;assert.ok(end<=103);assert.equal(e.x,0);
 const start=e.charge;let burst=null;
 for(let t=start;t<start+800;t+=50){const event=stepCaveCreature(wall,[],e,{x:target.x,y:100},t,50);assert.equal(event.contact,null);assert.ok(e.x<=103);if(event.burst){burst=event.burst;break;}}
 assert.ok(burst);assert.ok(Math.abs(burst.x-end)<.05);assert.equal(caveBurstHits(wall,burst,{x:target.x,y:100}),false);assert.equal(caveBurstHits(wall,burst,{x:burst.x,y:0}),true);
});
