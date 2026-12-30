import {test} from 'node:test';
import assert from 'node:assert/strict';
import {unit,supply,tick} from './factory.js';
import {freightReach,freightDuration,caveFreightSite,loadFreight,advanceFreight,upgradeFreight} from './freight.js';
import {recoverCargoForDismantle,withdrawResource} from './inventory.js';
import {surveyCave} from './cave-layout.js';
import {createTerrain,withTerrain} from './terrain.js';
import {createProps,canStand} from './world.js';
import {placementError} from './actions.js';
import {createMatch,addPlayer,applyCommand} from './match.js';
import {projectMatch} from '../protocol/match-state.js';
import {parseCommand,readSnapshot} from '../protocol/index.js';
test('each seeded natural mouth has a reachable valid first lift placement, and every cave landing is open',()=>{
 for(let seed=0;seed<64;seed++){
  const t=createTerrain(seed);withTerrain(t,()=>{
   const p=createProps(),ore=p.filter(p=>p.kind==='deposit'),anchor=t.entry;
   let possible=false;for(let x=Math.floor((anchor.x-256)/32)*32;x<=anchor.x+256&&!possible;x+=32)for(let y=Math.floor((anchor.y-256)/32)*32;y<=anchor.y+256&&!possible;y+=32){
    const u=unit('freight',x,y);possible=!placementError({x,y},u,anchor,[...p,t.mouth],ore);}
   assert.ok(possible,`seed ${seed} has no lift pad`);
   assert.equal(placementError({x:1100,y:1100},unit('freight',1100,1100),anchor,p,ore),'freight-mouth');
  });
  for(const n of [1,4,12,24]){const l=surveyCave(n,seed),s=caveFreightSite(l);assert.ok(l.open(s.x,s.y,10));assert.deepEqual(s,caveFreightSite(surveyCave(n,seed)));}
 }
});
test('cargo leaves one personal bag and only arrives in powered surface buffer after physical transit; belt feeds actual warehouse',()=>{
 const lift=unit('freight',0,0,0),belt=unit('belt',64,0,0),crate=unit('crate',96,0,0),units=[lift,belt,crate],l=surveyCave(1,54);
 const a={...caveFreightSite(l),zone:'cave',bag:{hematite:6}},b={...a,bag:{hematite:6}};
 assert.equal(loadFreight(lift,a,l,'hematite',3).error,'no-power');supply(units,true);
 assert.equal(loadFreight(lift,a,l,'hematite',3).moved,3);assert.equal(a.bag.hematite,3);
 assert.equal(lift.hematite,0);assert.equal(loadFreight(lift,b,l,'hematite',3).error,'freight-busy');assert.equal(b.bag.hematite,6);
 tick(units,freightDuration(1)-1);assert.equal(crate.hematite,0);
 supply(units,false);tick(units,9000);assert.equal(lift.elapsed,freightDuration(1)-1);
 supply(units,true);tick(units,1);assert.equal(lift.freightCount,0);assert.equal(belt.hematite,1);
 for(let i=0;i<6;i++)tick(units,900);assert.equal(crate.hematite,3);assert.equal(lift.hematite,0);
 assert.equal(withdrawResource(crate,a.bag,'hematite',3),3);assert.equal(a.bag.hematite,6);
});
test('deep shipments need an upgraded line, range and free buffer; dismantling returns pending cargo only once',()=>{
 const lift=unit('freight',0,0),l=surveyCave(4,54),a={...caveFreightSite(l),zone:'cave',bag:{sulfur:7}};
 supply([lift],true);assert.equal(loadFreight(lift,a,l,'sulfur',3).error,'freight-depth');
 const builder={x:65,y:30,zone:'surface',bag:{mechanism:2,wire:2,cell:1}};
 assert.equal(upgradeFreight(lift,builder).moved,4);assert.equal(freightReach(lift),4);assert.equal(builder.bag.mechanism,0);
 assert.equal(loadFreight(lift,{...a,x:a.x+200},l,'sulfur',3).error,'out-of-range');
 lift.sulfur=6;assert.equal(loadFreight(lift,a,l,'sulfur',3).error,'freight-full');assert.equal(a.bag.sulfur,7);
 lift.sulfur=0;assert.equal(loadFreight(lift,a,l,'sulfur',3).moved,3);assert.equal(a.bag.sulfur,4);
 assert.equal(upgradeFreight(lift,builder).error,'freight-busy');
 const recovered={};assert.equal(recoverCargoForDismantle(lift,recovered),true);assert.equal(recovered.sulfur,3);assert.equal(lift.freightCount,0);
 assert.equal(recoverCargoForDismantle(lift,recovered),true);assert.equal(recovered.sulfur,3);assert.equal(advanceFreight(lift,30000),false);
});
test('server validates scoped freight commands, cargo is replicated without exposing private bags',()=>{
 const m=createMatch(0,10000),a=addPlayer(m,'a'),b=addPlayer(m,'b'),lift=unit('freight',m.terrain.entry.x+64,m.terrain.entry.y);lift.id='lift';m.unitsById.set(lift.id,lift);supply([lift],true);
 Object.assign(a,{...caveFreightSite(m.cave.layout),zone:'cave',caveSector:1});a.bag.hematite=4;
 const cmd={id:1,type:'freight-load',unitId:lift.id,resource:'hematite',quantity:3,zone:'cave',epoch:0,caveSector:1,afterMoveSeq:0};
 assert.deepEqual(parseCommand(cmd),cmd);assert.equal(parseCommand({...cmd,quantity:9}),null);assert.equal(parseCommand({...cmd,resource:'medgel'}),null);
 assert.equal(applyCommand(m,a,{...cmd,caveSector:2}).error,'wrong-zone');assert.equal(applyCommand(m,a,{...cmd,afterMoveSeq:1}).error,'out-of-range');
 assert.equal(applyCommand(m,b,cmd).error,'wrong-zone');assert.equal(applyCommand(m,a,cmd).moved,3);assert.equal(a.bag.hematite,1);
 const snap=readSnapshot(projectMatch(m),'b');assert.equal(snap.units.lift.freightCount,3);assert.equal(snap.units.lift.process,'hematite');assert.equal(snap.bag.hematite,0);
});
