import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { Client } from '@colyseus/sdk';
import { createServer } from './server.js';
import { COMMAND_MESSAGE, PROTOCOL_VERSION, ROOM_NAME } from '../shared/protocol/index.js';
async function until(fn){for(let i=0;i<100;i++){if(fn())return;await wait(25);}assert.fail('Timed out waiting for server ack');}
test('real Colyseus room acks sequenced inputs for both host and peer', {timeout:10000},async t=>{
  const {server,transport}=createServer({gracefullyShutdown:false});
  await server.listen(0,'127.0.0.1');
  const endpoint='http://127.0.0.1:'+transport.server.address().port;
  const opts={version:PROTOCOL_VERSION};
  const host=await new Client(endpoint).create(ROOM_NAME,opts);
  const guest=await new Client(endpoint).joinById(host.roomId,opts);
  t.after(async()=>{await Promise.allSettled([host.leave(),guest.leave()]);await server.gracefullyShutdown(false);});
  await until(()=>host.state?.players?.has(guest.sessionId)&&guest.state?.players?.has(host.sessionId));
  for(const [client,x] of [[host,1],[guest,-1]]){
    const first=client.state.players.get(client.sessionId).x;
    for(let seq=1;seq<=3;seq++)client.send(COMMAND_MESSAGE,{type:'move',x,y:0,seq,zone:'surface',epoch:0});
    await until(()=>client.state.players.get(client.sessionId)?.moveAck===3);
    const last=client.state.players.get(client.sessionId).x;
    assert.ok(x===1?last>first:last<first);
    await wait(160);assert.equal(client.state.players.get(client.sessionId).x,last);
  }
  await until(()=>host.state.players.get(guest.sessionId)?.moveAck===3&&guest.state.players.get(host.sessionId)?.moveAck===3);
});

test('real room confirms a sub-tick tap without rounding or extra displacement', {timeout:10000},async t=>{
  const {server,transport}=createServer({gracefullyShutdown:false});
  await server.listen(0,'127.0.0.1');
  const endpoint='http://127.0.0.1:'+transport.server.address().port;
  const host=await new Client(endpoint).create(ROOM_NAME,{version:PROTOCOL_VERSION});
  t.after(async()=>{await host.leave().catch(()=>{});await server.gracefullyShutdown(false);});
  await until(()=>host.state?.players?.has(host.sessionId));
  const first=host.state.players.get(host.sessionId).x;
  host.send(COMMAND_MESSAGE,{type:'move',x:0,y:0,seq:1,zone:'surface',epoch:0,segments:[{x:1,y:0,ms:20},{x:0,y:0,ms:30}]});
  await until(()=>host.state.players.get(host.sessionId)?.moveAck===1);
  const last=host.state.players.get(host.sessionId).x;
  assert.ok(Math.abs(last-first-Math.cos(Math.PI/6)*245*.02)<.002);
  await wait(200);assert.equal(host.state.players.get(host.sessionId).x,last);
});

import {withYaw,unproject} from '../shared/simulation/projection.js';
test('two SDK clients share a server seed and move right under opposing views', {timeout:10000},async t=>{
  const {server,transport}=createServer({gracefullyShutdown:false});
  await server.listen(0,'127.0.0.1');
  const endpoint='http://127.0.0.1:'+transport.server.address().port;
  const host=await new Client(endpoint).create(ROOM_NAME,{version:PROTOCOL_VERSION,seed:456});
  const guest=await new Client(endpoint).joinById(host.roomId,{version:PROTOCOL_VERSION,seed:999});
  t.after(async()=>{await Promise.allSettled([host.leave(),guest.leave()]);await server.gracefullyShutdown(false);});
  await until(()=>host.state?.players?.size===2&&guest.state?.players?.size===2);
  const clients=[host,guest],expected=[];
  for(const [i,client] of clients.entries()){
    assert.equal(JSON.parse(client.state.cave).seed,456);
    const p=client.state.players.get(client.sessionId);
    const world=withYaw(i?150:-30,()=>unproject(1,0));
    expected.push({x:p.x+world.x*12.25,y:p.y+world.y*12.25});
    client.send(COMMAND_MESSAGE,{type:'move',x:1,y:0,seq:1,zone:'surface',epoch:0,segments:[{x:1,y:0,world,ms:50}]});
  }
  for(const client of clients)for(const [i,peer] of clients.entries()){
    await until(()=>client.state.players.get(peer.sessionId).moveAck===1);
    const p=client.state.players.get(peer.sessionId);
    assert.ok(Math.hypot(p.x-expected[i].x,p.y-expected[i].y)<.002);
  }
});


test('two real clients see the same forced power and normal-network restoration', {timeout:10000},async t=>{
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');
 const endpoint='http://127.0.0.1:'+transport.server.address().port,opts={version:PROTOCOL_VERSION};
 const host=await new Client(endpoint).create(ROOM_NAME,opts),guest=await new Client(endpoint).joinById(host.roomId,opts);
 t.after(async()=>{await Promise.allSettled([host.leave(),guest.leave()]);await server.gracefullyShutdown(false);});
 host.onMessage('command-result',()=>{});guest.onMessage('command-result',()=>{});
 await until(()=>host.state?.players?.size===2&&guest.state?.players?.size===2);
 assert.equal(host.state.powerOverride,false);assert.equal(guest.state.online,false);
 host.send(COMMAND_MESSAGE,{type:'power-override',id:1,enabled:true});
 await until(()=>[host,guest].every(c=>c.state.powerOverride&&c.state.online&&[...c.state.units.values()].every(u=>u.powered)));
 guest.send(COMMAND_MESSAGE,{type:'power-override',id:1,enabled:false});
 await until(()=>[host,guest].every(c=>!c.state.powerOverride&&!c.state.online&&[...c.state.units.values()].every(u=>!u.powered)));
});
