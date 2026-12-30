import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surveyCave,centerOf} from './cave-layout.js';
import {shaftSite,caveArrival} from './cave-sector.js';
import {caveFreightSite} from './freight.js';
import {caveRoute,caveRouteClear,caveNavigationPlan} from './cave-nav.js';
import {caveCanStand} from './cave-creature-ai.js';
const veinsFor=l=>l.grid.flatMap((row,y)=>row.flatMap((v,x)=>v==='c'?[{...centerOf(x,y),id:y*row.length+x}]:[]));
test('map routes ascend, find freight and approach every deep shaft without entering rock',()=>{
 for(const seed of [54,10000,8237])for(let n=1;n<=24;n++){
  const l=surveyCave(n,seed),v=veinsFor(l),p=caveArrival(l);const shaft=shaftSite(l);
  for(const q of [l.exit,caveFreightSite(l),shaft].filter(Boolean)){
   const route=caveNavigationPlan(l,v,p,q);assert.ok(route,`${seed}/${n}/${q.id??'exit'}`);
   if(!route.obstruction)assert.equal(route.blocked,!caveCanStand(l,v,q.x,q.y));assert.ok(route.length>=0);
   for(let i=1;i<route.points.length;i++)assert.ok(caveRouteClear(l,v,route.points[i-1],route.points[i]));
   if(route.obstruction)assert.ok(Math.hypot(route.goal.x-route.obstruction.x,route.goal.y-route.obstruction.y)<48);else assert.ok(Math.hypot(route.goal.x-q.x,route.goal.y-q.y)<(route.blocked?105:1));
  }
 }
});
test('newly excavated geological gate changes map route to the actual new legal destination',()=>{
 const l=surveyCave(4,10000),v=[],p=caveArrival(l),gate=shaftSite(l);assert.ok(gate.gateId!==undefined);
 const before=caveRoute(l,v,p,gate);assert.ok(before?.blocked);l.dug.add(gate.gateId);
 const after=caveRoute(l,v,p,gate);assert.ok(after&&!after.blocked);assert.deepEqual(after.goal,{x:gate.x,y:gate.y});
});
