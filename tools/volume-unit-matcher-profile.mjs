import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {createVolumeUnitMatcher} from '../src/volume-unit-matcher.js';
import {propId} from '../shared/simulation/world.js';
const units=Array.from({length:1024},(_,i)=>({id:'unit:0:'+i,kind:'belt',x:(i%32)*32,y:Math.floor(i/32)*32})),entries=units.map((p,i)=>[i%71?p.id:'replace:'+i,{...p,elapsed:i}]);
function legacy(){const prev=new Map(units.map(p=>[p.id??propId(p),p])),matched=[];for(const [id,data] of entries){const p=prev.get(id)??[...prev.values()].find(q=>q.kind===data.kind&&q.x===data.x&&q.y===data.y);if(p)for(const [k,q] of prev)if(q===p)prev.delete(k);matched.push(p);}return matched;}
function direct(){const matcher=createVolumeUnitMatcher(units);return entries.map(([id,data])=>matcher.take(id,data));}
const expected=legacy(),actual=direct();assert.ok(expected.every((p,i)=>p===actual[i]));
const measure=fn=>{for(let i=0;i<5;i++)fn();const start=performance.now();for(let i=0;i<100;i++)fn();return performance.now()-start;};
console.log(JSON.stringify({units:units.length,snapshots:100,legacyMs:measure(legacy),directMs:measure(direct),parity:true}));
