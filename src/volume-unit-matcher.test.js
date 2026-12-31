import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createVolumeUnitMatcher,removeVolumeUnitProps} from './volume-unit-matcher.js';
import {propId} from '../shared/simulation/world.js';
const oldMatch=(units,entries)=>{const prev=new Map(units.map(p=>[p.id??propId(p),p])),matched=[];for(const [id,data] of entries){const p=prev.get(id)??[...prev.values()].find(q=>q.kind===data.kind&&q.x===data.x&&q.y===data.y);if(p)for(const [key,q] of prev)if(q===p)prev.delete(key);matched.push(p??null);}return {matched,removed:[...prev.values()]};};
const nextMatch=(units,entries)=>{const m=createVolumeUnitMatcher(units);return {matched:entries.map(([id,data])=>m.take(id,data)),removed:[...m.remaining()]};};
test('authoritative unit lookup matches old identity/coordinate fallback exactly on 1024 units and replacements',()=>{
 const units=Array.from({length:1024},(_,i)=>({id:'unit:0:'+i,kind:'belt',x:(i%32)*32,y:Math.floor(i/32)*32,marker:{i}}));
 const entries=units.map(p=>[p.id,{...p,dir:1}]);entries.sort((a,b)=>a[0].localeCompare(b[0]));
 for(const n of [0,1,100,1024]){
  const batch=entries.slice(n).map(([id,p],i)=>i%17===0?['changed:'+id,p]:[id,p]);batch.push(['new',{kind:'lamp',x:2000,y:3000}]);
  const expected=oldMatch(units,batch),actual=nextMatch(units,batch);
  assert.deepEqual(actual,expected);assert.ok(actual.matched.every((p,i)=>p===expected.matched[i]));
 }
});
test('fallback cannot consume an already matched duplicate and props are removed in place in order',()=>{
 const a={kind:'drill',x:0,y:0,id:'a'},b={kind:'drill',x:0,y:0,id:'b'},c={kind:'belt',x:32,y:0,id:'c'},tree={kind:'tree'};
 const entries=[['a',a],['x',a],['y',a],['c',c]];assert.deepEqual(nextMatch([a,b,c],entries),oldMatch([a,b,c],entries));
 const props=[a,tree,b,c],same=props;removeVolumeUnitProps(props,new Set([a,b]));assert.equal(props,same);assert.deepEqual(props,[tree,c]);
});
