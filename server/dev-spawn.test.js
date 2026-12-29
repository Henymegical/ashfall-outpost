import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {Client} from '@colyseus/sdk';
import {createServer} from './server.js';
import {PROTOCOL_VERSION,ROOM_NAME} from '../shared/protocol/index.js';
for(const dev of [false,true])test('cave preview '+(dev?'works on development server':'cannot bypass normal server spawn'),{timeout:10000},async t=>{
  const {server,transport}=createServer({gracefullyShutdown:false,devCaveSpawn:dev});
  await server.listen(0,'127.0.0.1');
  t.after(()=>server.gracefullyShutdown(false));
  const client=new Client('http://127.0.0.1:'+transport.server.address().port);
  const a=await client.create(ROOM_NAME,{version:PROTOCOL_VERSION,spawn:'cave',devCaveSpawn:true});
  const b=await client.joinById(a.roomId,{version:PROTOCOL_VERSION});
  for(let i=0;i<100&&!a.state?.players?.has(b.sessionId);i++)await delay(20);
  assert.equal(a.state.players.get(a.sessionId).zone,dev?'cave':'surface');
  assert.equal(a.state.players.get(b.sessionId).zone,'surface');
  await a.leave();await b.leave();
});