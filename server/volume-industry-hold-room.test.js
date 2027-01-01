import test from 'node:test';import assert from 'node:assert/strict';import {setTimeout as delay} from 'node:timers/promises';import {Client} from '@colyseus/sdk';import {matchMaker} from '@colyseus/core';import {createServer} from './server.js';
import {COMMAND_MESSAGE,RESULT_MESSAGE,ROOM_NAME,PROTOCOL_VERSION} from '../shared/protocol/index.js';import {unit,supply} from '../shared/simulation/factory.js';import {createVolumePlayer} from '../shared/simulation/planet-volume-player.js';import {physicalVolumeGridGround} from '../shared/simulation/volume-grid.js';import {vadd,vnorm,vscale} from '../shared/simulation/planet-volume.js';
const until=async(fn,label)=>{for(let i=0;i<350;i++){const value=fn();if(value)return value;await delay(20);}assert.fail('Timeout '+label);};
test('real SDK peers observe reversible near-core industry hold, preserving independent switches',{timeout:20000},async t=>{
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');t.after(()=>server.gracefullyShutdown(false));
 const endpoint='http://127.0.0.1:'+transport.server.address().port,opts={version:PROTOCOL_VERSION,seed:7,world:'volume'},a=await new Client(endpoint).create(ROOM_NAME,opts),b=await new Client(endpoint).joinById(a.roomId,opts),m=matchMaker.getLocalRoomById(a.roomId).match,results=new Map();
 for(const c of [a,b]){results.set(c,[]);c.onMessage('volume-reset',()=>{});c.onMessage('volume-chunk',()=>{});c.onMessage(RESULT_MESSAGE,r=>results.get(c).push(r));c.send('volume-ready',{});}await until(()=>a.state?.volumeActors?.size===2&&b.state?.volumeActors?.size===2,'peers');
 const p=m.players.get(a.sessionId),peer=m.players.get(b.sessionId),at=(x,y)=>{const q=physicalVolumeGridGround(m.volumeWorld,x,y,{accurate:true});return createVolumePlayer(m.volumeWorld,{position:vadd(q,vscale(vnorm(q),3))});};p.volumeActor=at(2960,3000);peer.volumeActor=at(4000,4000);
 const add=(id,kind,x,y,extra={})=>{const q=Object.assign(unit(kind,x,y,0),extra);m.units.push(q);m.unitsById.set(id,q);return q;};
 const g=add('test-generator','machine',3072,3040),f=add('test-furnace','furnace',3104,2976,{ore:8}),d=add('test-drill','drill',3200,3072),off=add('test-disabled','assembler',3104,3136,{enabled:false}),repair=add('test-repair','repairbay',3040,2976,{stone:8});supply(m.units);
 await until(()=>[a,b].every(c=>JSON.parse(c.state.volumeEcology||'null')?.state==='rising'),'shared authoritative ecological exposure');
 const cmd=async(c,id,hold)=>{c.send(COMMAND_MESSAGE,{type:'industry-hold',id,hold});return until(()=>results.get(c).find(r=>r.id===id),'command '+id);};
 assert.equal((await cmd(b,1,true)).error,'out-of-range');assert.equal(f.enabled,true);
 assert.equal((await cmd(a,1,true)).moved,2);await until(()=>[a,b].every(c=>c.state.units.get('test-furnace')?.industryHeld===true&&c.state.units.get('test-drill')?.enabled===false),'shared hold');
 await until(()=>[a,b].every(c=>['quiet','falling'].includes(JSON.parse(c.state.volumeEcology||'null')?.state)),'shared real reduction after hold');assert.equal(g.enabled,true);assert.equal(repair.enabled,true);assert.equal(off.enabled,false);assert.equal(off.industryHeld,false);
 assert.equal((await cmd(a,2,false)).moved,2);await until(()=>[a,b].every(c=>c.state.units.get('test-furnace')?.industryHeld===false&&c.state.units.get('test-drill')?.enabled===true),'shared resume');
 assert.equal(off.enabled,false);await a.leave();await b.leave();
});
