import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surveyPassage,passageArrival,passageExitSide,surfaceWalkPassage,caveWalkPassage,PASSAGE_LOWER,PASSAGE_UPPER} from './passage.js';
import {surveyCave} from './cave-layout.js';
import {shaftSite} from './cave-sector.js';
import {withYaw} from './projection.js';
test('every connected passage is actual sloping walkable geometry with both traversable ends and reversible projection',()=>{
 for(const seed of [0,54,8237,10000])for(let n=1;n<=24;n++){
  const l=surveyPassage(seed,n);assert.ok(l.passage);
  const a=passageArrival(l,PASSAGE_UPPER),b=passageArrival(l,PASSAGE_LOWER);
  assert.ok(l.open(a.x,a.y)&&l.open(b.x,b.y));assert.equal(passageExitSide(l,a),null);assert.equal(passageExitSide(l,b),null);
  for(let y=l.lower.y;y<=l.upper.y;y+=8)assert.ok(l.open(l.upper.x,y,10));
  assert.equal(passageExitSide(l,l.upper),PASSAGE_UPPER);assert.equal(passageExitSide(l,l.lower),PASSAGE_LOWER);assert.ok(l.relief.height(a.x,a.y)>l.relief.height(b.x,b.y));
  for(const angle of [-30,60,150,240])withYaw(angle,()=>{const p=l.relief.project(a.x,a.y),q=l.relief.unproject(p.x,p.y);assert.ok(Math.hypot(a.x-q.x,a.y-q.y)<.001);});
 }
});
test('walking through natural mouths or discovered shafts opens a physical link, but intact rock and movement away do not',()=>{
 const mouth={x:640,y:640,w:64,h:32},p={x:672,y:682};
 assert.deepEqual(surfaceWalkPassage(p,mouth,{x:0,y:-1}),{depth:1,side:PASSAGE_UPPER});assert.equal(surfaceWalkPassage(p,mouth,{x:0,y:1}),null);
 const l=surveyCave(4,10000),shaft=shaftSite(l);assert.ok(shaft.gateId!==undefined);
 assert.equal(caveWalkPassage(l,shaft,{stage:'open'},true),null);l.dug.add(shaft.gateId);
 assert.equal(caveWalkPassage(l,shaft,{stage:'open'},false),null);assert.deepEqual(caveWalkPassage(l,shaft,{stage:'open'},true),{depth:5,side:PASSAGE_UPPER});
 assert.deepEqual(caveWalkPassage(l,l.exit,{stage:'open'},true),{depth:4,side:PASSAGE_LOWER});
});
test('authoritative explorer walks into a natural surface aperture, descends the actual ramp, and can U-turn',async()=>{
 const {createMatch,addPlayer,applyCommand,stepMatch}=await import('./match.js');
 const {beginWalkPassage}=await import('./cave.js');
 const {readSnapshot,parseCommand}=await import('../protocol/index.js');
 const {projectMatch}=await import('../protocol/match-state.js');
 const match=createMatch(0,10000),a=addPlayer(match,'a'),b=addPlayer(match,'b'),mouth=match.terrain.mouth;
 Object.assign(a,{x:mouth.x+mouth.w/2,y:mouth.y+mouth.h+RADIUS_FOR_TEST});
 let seq=0;
 const move=(p,x,y)=>{const cmd={type:'move',x:0,y:y>0?1:-1,seq:++seq,zone:p.zone,epoch:0,...(p.zone==='cave'?{caveSector:p.caveSector}:p.zone==='passage'?{caveSector:p.passageDepth}:{}),segments:[{x:0,y:y>0?1:-1,ms:50,world:{x,y}}]};assert.ok(parseCommand(cmd));assert.equal(applyCommand(match,p,cmd).error,null);stepMatch(match);};
 move(a,0,-1);assert.equal(a.zone,'passage');assert.equal(a.passageDepth,1);assert.equal(b.zone,'surface');const start=a.y;
 for(let i=0;i<80&&a.zone==='passage';i++)move(a,0,-1);
 assert.equal(a.zone,'cave');assert.equal(a.caveSector,1);assert.equal(a.passageDepth,0);assert.ok(start>600);
 // U-turn in an independently traversable second link must return to the
 // same upper sector, not generate a lower cave or lose personal cargo.
 match.time+=1500;const same=a.caveSector,space={depth:2,side:PASSAGE_UPPER};assert.equal(beginWalkPassage(match,a,space),true);
 assert.equal(readSnapshot(projectMatch(match),'b').players.a.zone,'passage');assert.equal(readSnapshot(projectMatch(match),'b').players.a.passageDepth,2);
 for(let i=0;i<20&&a.zone==='passage';i++)move(a,0,1);
 assert.equal(a.zone,'cave');assert.equal(a.caveSector,same);assert.equal(match.caves.has(2),false);
});
const RADIUS_FOR_TEST=11;
