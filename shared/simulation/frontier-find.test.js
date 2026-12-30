import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTerrain,withTerrain} from './terrain.js';
import {createProps,canStand} from './world.js';
import {fieldFinds,collectFieldFind,nearbyFieldFind} from './frontier-find.js';
test('optional frontier finds across both continents are deterministic, walkable and do not move after collection',()=>{
 for(const seed of [0,1,17,54,123,8237,999]){
  const terrain=createTerrain(seed);withTerrain(terrain,()=>{const props=createProps(),a=fieldFinds(terrain,props);assert.equal(a.length,terrain.frontier.sites.filter(s=>!s.remote).length);assert.ok(a.length>=24);assert.deepEqual(a,fieldFinds(terrain,props));for(const f of a)assert.ok(canStand(f.x,f.y,props,24));const id=a[0].id,b=fieldFinds(terrain,props,[id]);assert.deepEqual(b[0],{...a[0],collected:true});});
 }
});
test('field finds are shared, range checked, and award small distinct resources only once',()=>{
 const t=createTerrain(54),f=withTerrain(t,()=>fieldFinds(t,createProps())),p={x:f[0].x,y:f[0].y,bag:{},zone:'surface'};
 assert.equal(nearbyFieldFind(f,p).id,f[0].id);assert.equal(collectFieldFind(f,{...p,zone:'cave'},f[0].id).error,'wrong-zone');
 assert.equal(collectFieldFind(f,{...p,x:p.x+100},f[0].id).error,'out-of-range');
 assert.equal(collectFieldFind(f,p,f[0].id).moved,f[0].quantity);assert.equal(collectFieldFind(f,{...p,bag:{}},f[0].id).error,'find-unavailable');
 assert.equal(p.bag[f[0].resource],f[0].quantity);assert.equal(nearbyFieldFind(f,p),null);
});
import {createMatch,addPlayer,applyCommand} from './match.js';
import {projectMatch} from '../protocol/match-state.js';
import {readSnapshot,parseCommand} from '../protocol/index.js';
test('two room explorers compete for one field find, and both see its collected state',()=>{
 const m=createMatch(0,8237),a=addPlayer(m,'a'),b=addPlayer(m,'b'),find=m.surfaceFinds[0];
 const cmd=parseCommand({type:'field-collect',targetId:find.id,id:1});
 assert.ok(cmd);assert.equal(applyCommand(m,a,cmd).error,'out-of-range');
 Object.assign(a,{x:find.x,y:find.y});Object.assign(b,{x:find.x,y:find.y});
 assert.equal(applyCommand(m,a,cmd).moved,find.quantity);assert.equal(applyCommand(m,b,cmd).error,'find-unavailable');
 assert.equal(readSnapshot(projectMatch(m),'b').cave.surfaceFinds.find(f=>f.id===find.id).collected,true);
});
