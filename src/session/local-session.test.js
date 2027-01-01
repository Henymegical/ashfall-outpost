import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {connectLocal} from './local-session.js';
import {PROTOCOL_VERSION,parseCommand} from '../../shared/protocol/index.js';
test('local session opens one sphere, exposes private bag, persists the player, and rejects retired commands',async t=>{
 let state,results=[];const s=connectLocal({seed:7,onSnapshot:v=>state=v,onResult:r=>results.push(r)});t.after(()=>s.close());
 assert.equal(state.version,PROTOCOL_VERSION);assert.equal(state.worldMode,'volume');assert.equal(state.volumeSeed,7);assert.equal(state.bag.ore,4);assert.ok(state.volumeActors.local);
 for(const type of ['cave-door','scanner','rocket-module'])assert.equal(parseCommand({type,id:1}),null);
 s.send({type:'equip',id:1});for(let i=0;i<30&&!results.some(r=>r.id===1);i++)await delay(50);assert.ok(results.some(r=>r.id===1&&!r.error));assert.equal(s.save().players.local.equipped,false);assert.equal(s.save().version,2);
});
