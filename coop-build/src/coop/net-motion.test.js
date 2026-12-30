import test from 'node:test';
import assert from 'node:assert/strict';
import { LocalMotion, SnapshotTimeline, interpolatedEntity, interpolatedSpore } from './net-motion.js';
import { createMatch,addPlayer,applyCommand,stepMatch,STEP_MS,setConnected } from '../../../shared/simulation/match.js';
import { canStand } from '../../../shared/simulation/world.js';
import { readSnapshot,parseCommand } from '../../../shared/protocol/index.js';
import { projectMatch } from '../../../shared/protocol/match-state.js';
const player=(x=100,y=100)=>({x,y,zone:'surface',facingX:1,facingY:0,moving:false,connected:true,moveAck:0});
const open=()=>true;
test('local avatar responds in one frame without a fresh snapshot',()=>{
  const m=new LocalMotion();m.reset(player(),0);
  m.advance(1,0,0,0,open,true,()=>{});
  m.advance(1,0,16,16,open,true,()=>{});
  assert.ok(m.position.x>100);assert.equal(m.moving,true);
  assert.deepEqual({x:m.server.x,y:m.server.y},{x:100,y:100});
});
test('prediction respects collision and stops when snapshots become stale',()=>{
  const m=new LocalMotion();m.reset(player(),0);
  for(let t=16;t<200;t+=16)m.advance(1,0,16,t,(x)=>x<=105,true,()=>{});
  assert.ok(m.position.x<=105);
  m.advance(1,0,16,600,open,true,()=>{});
  assert.equal(m.moving,false);
});
test('server consumes exactly one numbered input per step; duplicates do not move twice',()=>{
  const m=createMatch(),p=addPlayer(m,'p'),x=p.x;
  const frame=(seq,x=1,y=0)=>({type:'move',seq,x,y,zone:p.zone,epoch:m.epoch});
  applyCommand(m,p,frame(1));applyCommand(m,p,frame(2));applyCommand(m,p,frame(2));
  assert.equal(p.x,x);assert.equal(p.moveAck,0);
  stepMatch(m);assert.equal(p.moveAck,1);const after=p.x;
  stepMatch(m);assert.equal(p.moveAck,2);assert.ok(p.x>after);
  const stopped=p.x;stepMatch(m);assert.equal(p.x,stopped);
  assert.equal(readSnapshot(projectMatch(m),'p').players.p.moveAck,2);
  applyCommand(m,p,frame(3));setConnected(p,false);stepMatch(m);assert.equal(p.moveAck,3);
  assert.equal(p.x,stopped);
});
test('prediction replays only unacknowledged movement under ordered 180ms input latency and jitter',()=>{
  const match=createMatch(),p=addPlayer(match,'p'),m=new LocalMotion(),transport=[];
  const collision=(x,y)=>canStand(x,y,match.props);
  m.reset(p,0);
  let nextTick=STEP_MS,maxError=0,lastDelivery=0;
  for(let now=16;now<3800;now+=16){
    while(transport.length&&transport[0].at<=now)applyCommand(match,p,transport.shift().frame);
    while(nextTick<=now){stepMatch(match);nextTick+=STEP_MS;m.receive(p,now);}
    const x=now<450?1:now<850?0:now<1200?-1:0;
    const y=now>=450&&now<850?1:0;
    m.advance(x,y,16,now,collision,true,frame=>{
      const at=Math.max(lastDelivery,now+180+(frame.seq%3)*12);
      lastDelivery=at;transport.push({at,frame:{type:'move',...frame,zone:p.zone,epoch:match.epoch}});
    });
    maxError=Math.max(maxError,m.reconciliationError);
    assert.ok(collision(m.position.x,m.position.y),'render never enters collision');
  }
  assert.equal(m.pending.length,0);
  assert.ok(Math.hypot(m.position.x-p.x,m.position.y-p.y)<.2);
  assert.ok(maxError<.01,'fixed-step replay converges without correction in identical world: '+maxError);
});
test('zone change and large authoritative teleport reset prediction',()=>{
  const m=new LocalMotion();m.reset(player(),0);
  m.advance(1,0,0,0,open,true,()=>{});
  m.advance(1,0,16,16,open,true,()=>{});
  m.receive({...player(500,500),zone:'cave'},20);
  assert.deepEqual(m.position,{x:500,y:500});
  m.receive({...player(900,900),zone:'cave'},40);
  assert.deepEqual(m.position,{x:900,y:900});
});
test('remote interpolation gives in-between positions through jitter',()=>{
  const t=new SnapshotTimeline(100);
  for(let n=0;n<6;n++)t.push({epoch:0,time:n*50,players:{p:player(n*10,100)}},n*50+20);
  let frame=t.sample(295,16);
  const a=interpolatedEntity(frame,player(50,100),s=>s.players.p);
  assert.ok(a.x>30&&a.x<40);
  const before=frame.time;
  t.push({epoch:0,time:300,players:{p:player(60,100)}},340);
  frame=t.sample(310,16);assert.ok(frame.time>=before);
});
test('low frame rate never adds seconds of interpolation delay',()=>{
  const t=new SnapshotTimeline(100);
  for(let now=0;now<3000;now+=100){
    t.push({epoch:0,time:now},now+20);
    const frame=t.sample(now+30,16);
    assert.ok(now-frame.time<=150);
  }
});
test('remote teleport and room restart never interpolate across worlds',()=>{
  const latest={...player(500,500),zone:'facility'};
  const pair={a:{players:{p:player()}},b:{players:{p:latest}},amount:.5};
  assert.deepEqual(interpolatedEntity(pair,latest,s=>s.players.p),latest);
  const t=new SnapshotTimeline();t.push({epoch:0,time:500},520);t.push({epoch:1,time:0},550);
  assert.equal(t.frames.length,1);assert.equal(t.sample(550,16).time,0);
});
test('protocol bounds movement frames and rejects malformed zone or sequence',()=>{
  assert.equal(parseCommand({type:'move',x:1,y:0,seq:-1,zone:'surface',epoch:0}),null);
  assert.equal(parseCommand({type:'move',x:1,y:0,seq:1,zone:'unknown',epoch:0}),null);
  assert.deepEqual(parseCommand({type:'move',x:1,y:0,seq:1,zone:'surface',epoch:0}),{type:'move',x:1,y:0,seq:1,zone:'surface',epoch:0});
});
test('surface and cave shots share timed projectile data and echo command id',()=>{
  const match=createMatch(),p=addPlayer(match,'p');
  applyCommand(match,p,{type:'fire',id:10,x:1600,y:200});
  const round=Object.values(readSnapshot(projectMatch(match),'p').rounds)[0];
  assert.equal(round.ownerId,'p');assert.equal(round.commandId,10);assert.ok(round.duration>=26);
  Object.assign(p,{x:800,y:800});applyCommand(match,p,{type:'cave-door'});match.time+=500;
  assert.equal(applyCommand(match,p,{type:'fire',id:11,x:500,y:500}).error,null);
  const shot=readSnapshot(projectMatch(match),'p').cave.shots[0];
  assert.equal(shot.ownerId,'p');assert.equal(shot.commandId,11);assert.ok(shot.duration>=26);
  assert.ok(shot.until>=shot.time+shot.duration+100);
});

// A 20 ms tap must not be rounded to a whole 50 ms server step or undone
// visually on release, even before the authoritative acknowledgement arrives.
test('20 ms tap never rolls back on release and travels exactly 20 ms',()=>{
  for(const latency of [0,180]){
    const match=createMatch(),p=addPlayer(match,'p'),m=new LocalMotion(),transport=[];
    const collision=(x,y)=>canStand(x,y,match.props);
    m.reset(p,0);const initial={x:p.x,y:p.y};
    const send=(frame,now)=>transport.push({at:now+latency,frame:{type:'move',...frame,zone:p.zone,epoch:match.epoch}});
    m.advance(1,0,0,0,collision,true,frame=>send(frame,0));
    let previous=m.position.x,steps=0,nextTick=50,release=null;
    for(let now=10;now<=700;now+=10){
      while(transport.length&&transport[0].at<=now)applyCommand(match,p,transport.shift().frame);
      while(nextTick<=now){stepMatch(match);nextTick+=50;m.receive(p,now);}
      m.advance(now<20?1:0,0,10,now,collision,true,frame=>{steps++;send(frame,now);});
      assert.ok(m.position.x>=previous-1e-8,'rolled back after the tap: '+now);
      previous=m.position.x;
      if(now===20)release=m.position.x;
    }
    assert.equal(steps,1);
    assert.ok(Math.abs((p.x-initial.x)-Math.cos(Math.PI/6)*245*.02)<1e-7);
    assert.ok(Math.abs(m.position.x-release)<1e-7);
    assert.ok(Math.hypot(m.position.x-p.x,m.position.y-p.y)<1e-7);
  }
});
test('multiple input changes inside one fixed tick preserve ordered partial steps',()=>{
  const m=new LocalMotion(),frames=[];m.reset(player(),0);
  const input=(x,y,at)=>m.advance(x,y,0,at,open,true,frame=>frames.push(frame));
  input(1,0,0);input(0,1,12);input(-1,0,27);input(0,0,39);
  const released={...m.position};
  input(0,0,50);input(0,0,100);
  assert.equal(frames.length,1);
  assert.deepEqual(frames[0].segments,[{x:1,y:0,ms:12},{x:0,y:1,ms:15},{x:-1,y:0,ms:12},{x:0,y:0,ms:11}]);
  assert.ok(Math.hypot(m.position.x-released.x,m.position.y-released.y)<1e-8);
});
test('protocol rejects segments that try to exceed a tick or contain invalid input',()=>{
  const f={type:'move',x:0,y:0,seq:1,zone:'surface',epoch:0};
  assert.equal(parseCommand({...f,segments:[{x:1,y:0,ms:50},{x:1,y:0,ms:1}]}),null);
  assert.equal(parseCommand({...f,segments:[{x:2,y:0,ms:50}]}),null);
  assert.equal(parseCommand({...f,segments:[{x:1,y:0,ms:10}]}),null);
  assert.deepEqual(parseCommand({...f,segments:[{x:1,y:0,ms:20},{x:0,y:0,ms:30}]}),{...f,segments:[{x:1,y:0,ms:20},{x:0,y:0,ms:30}]});
});

// A projected rightward 50 ms step exceeds the 5 world-unit wall gap.
// The old endpoint-only collision rejected the full step, while a 10 ms
// render preview moved towards the wall and then jumped back every tick.
test('holding movement against a wall stops at contact without a sawtooth',()=>{
  const m=new LocalMotion(),sent=[];
  const collision=x=>x<=105;
  m.reset(player(),0);
  m.advance(1,0,0,0,collision,true,f=>sent.push(f));
  let prev=m.position.x;
  for(let now=10;now<=400;now+=10){
    m.advance(1,0,10,now,collision,true,f=>sent.push(f));
    assert.ok(m.position.x>=prev-.001,'backward movement at wall at '+now);
    assert.ok(m.position.x<=105);
    if(now>50)assert.ok(m.position.x>=104.99,'fell away from contact');
    prev=m.position.x;
  }
  assert.ok(sent.length>0);
});
test('wall collision with real reconciliation on every tick is stationary normal to the wall',()=>{
  const match=createMatch(),p=addPlayer(match,'p'),m=new LocalMotion();
  // Position beside the visible starting relay's right edge. Hold screen-left
  // + world y movement against it, then check every rendered partial step.
  const wall=match.units.find(u=>u.kind==='relay');
  Object.assign(p,{x:wall.x+wall.w+16,y:wall.y+wall.h/2});
  const collision=(x,y)=>canStand(x,y,match.props);
  m.reset(p,0);
  let queued=[],next=50;
  m.advance(-1,-1,0,0,collision,true,f=>queued.push(f));
  let maxCorrection=0;
  for(let now=10;now<=750;now+=10){
    while(queued.length)applyCommand(match,p,{type:'move',...queued.shift(),zone:p.zone,epoch:match.epoch});
    while(next<=now){stepMatch(match);next+=50;m.receive(p,now);}
    m.advance(-1,-1,10,now,collision,true,f=>queued.push(f));
    maxCorrection=Math.max(maxCorrection,m.reconciliationError);
    assert.ok(collision(m.position.x,m.position.y));
  }
  assert.ok(maxCorrection<.01);
});

test('jittered snapshots do not pause and restart the remote presentation clock while buffered',()=>{
 const timeline=new SnapshotTimeline(100),jitter=[0,24,8,35,3,18];let packet=0,previous=null,slow=0,fast=0;
 for(let now=0;now<8000;now+=16){
  while(packet*50+jitter[packet%jitter.length]<=now){timeline.push({epoch:0,time:packet*50},packet*50+jitter[packet%jitter.length]);packet++;}
  const sample=timeline.sample(now,16);
  if(previous&&now>500){const rate=(sample.time-previous.time)/16;if(rate<.7)slow++;if(rate>1.3)fast++;}
  previous=sample;
 }
 assert.equal(slow,0);assert.equal(fast,0);
});
test('new spore waits for its visual birth instead of jumping to the newest position then rewinding',()=>{
 const spore={id:'a',x:122.5,y:80,dx:1,dy:0,until:2700};
 const pair={time:980,a:{cave:{spores:[]}},b:{cave:{spores:[]}},amount:.5};
 assert.equal(interpolatedSpore(pair,spore,1100),null);
 const at=interpolatedSpore({...pair,time:1020},spore,1100);
 assert.equal(at.x,104.5);assert.equal(at.y,80);
});
