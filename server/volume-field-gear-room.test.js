import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {Client} from '@colyseus/sdk';
import {matchMaker} from '@colyseus/core';
import {createServer} from './server.js';
import {COMMAND_MESSAGE,RESULT_MESSAGE,ROOM_NAME,PROTOCOL_VERSION} from '../shared/protocol/index.js';
import {unit,supply} from '../shared/simulation/factory.js';
import {createVolumePlayer} from '../shared/simulation/planet-volume-player.js';
import {volumeUnitCenter} from '../shared/simulation/volume-grid.js';
import {vadd,vnorm,vscale} from '../shared/simulation/planet-volume.js';
import {VOLUME_FIELD_GEAR} from '../shared/simulation/volume-field-gear.js';
async function until(fn,label){for(let i=0;i<350;i++){const value=fn();if(value)return value;await delay(20);}assert.fail('Timeout: '+label);}

test('two actual spherical SDK peers install one personal field module only with authoritative evidence, power and payment',{timeout:20000},async t=>{
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');t.after(()=>server.gracefullyShutdown(false));
 const endpoint='http://127.0.0.1:'+transport.server.address().port,opts={version:PROTOCOL_VERSION,seed:7,world:'volume'},a=await new Client(endpoint).create(ROOM_NAME,opts),b=await new Client(endpoint).joinById(a.roomId,opts),m=matchMaker.getLocalRoomById(a.roomId).match,results=[];
 for(const c of [a,b]){c.onMessage('volume-reset',()=>{});c.onMessage('volume-chunk',()=>{});c.onMessage(RESULT_MESSAGE,r=>results.push(r));c.send('volume-ready',{});}
 await until(()=>a.state?.volumeActors?.size===2&&b.state?.volumeActors?.size===2,'peers');
 const p=m.players.get(a.sessionId),peer=m.players.get(b.sessionId),relay=m.units.find(p=>p.kind==='relay'),id=[...m.unitsById].find(([,x])=>x===relay)[0];
 const point=volumeUnitCenter(m.volumeWorld,relay);p.volumeActor=createVolumePlayer(m.volumeWorld,{position:vadd(point,vscale(vnorm(point),3))});p.zone='surface';
 const generator={...unit('machine',3072,3008),volumeGrid:true};m.units.push(generator);m.unitsById.set('field-gear-generator',generator);supply(m.units);assert.ok(relay.powered);
 for(const [k,n] of Object.entries(VOLUME_FIELD_GEAR.cutter.cost))p.bag[k]=n;
 const before={...p.bag},peerBefore={...peer.bag};
 const cmd=async seq=>{a.send(COMMAND_MESSAGE,{type:'gear-upgrade',id:seq,unitId:id,kind:'cutter',cost:{},level:3,research:{volume:{returnedSurveys:999}}});return until(()=>results.find(r=>r.id===seq),'gear command result '+seq);};
 assert.equal((await cmd(1)).error,'research-incomplete');assert.deepEqual(p.bag,before);
 // Deliberate server-side certification fixture; actual terrain survey
 // and production evidence is exercised by the browser and industry tests.
 Object.assign(m.research.volume,{handMined:8,depth:150,returnedSurveys:1});
 assert.equal((await cmd(2)).error,null);
 await until(()=>a.state.players.get(a.sessionId)?.cutterLevel===1&&b.state.players.get(a.sessionId)?.cutterLevel===1,'shared equipment state');
 assert.ok(Object.keys(VOLUME_FIELD_GEAR.cutter.cost).every(k=>p.bag[k]===0));assert.equal(peer.gear.cutter,0);assert.deepEqual(peer.bag,peerBefore);assert.deepEqual([...a.state.bags.keys()],[a.sessionId]);assert.deepEqual([...b.state.bags.keys()],[b.sessionId]);
 assert.equal((await cmd(3)).error,'gear-complete');await a.leave();await b.leave();
});
