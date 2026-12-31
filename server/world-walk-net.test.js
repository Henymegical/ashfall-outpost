import assert from 'node:assert/strict';
import {test} from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {CloseCode,matchMaker} from '@colyseus/core';
import {Client} from '@colyseus/sdk';
import {COMMAND_MESSAGE,ROOM_NAME,PROTOCOL_VERSION} from '../shared/protocol/index.js';
import {undergroundSeams,worldAddress} from '../shared/simulation/underground-topology.js';
import {createServer} from './server.js';

async function until(fn,label){
  for(let i=0;i<300;i++){if(fn())return;await delay(20);}
  assert.fail('Timeout '+label);
}
test('real clients retain session, bag and movement acknowledgement on opposite sides of the lip',{timeout:20000},async t=>{
  const {server,transport}=createServer({gracefullyShutdown:false});
  await server.listen(0,'127.0.0.1');
  t.after(()=>server.gracefullyShutdown(false));
  const endpoint='http://127.0.0.1:'+transport.server.address().port,opts={version:PROTOCOL_VERSION,seed:7};
  const a=await new Client(endpoint).create(ROOM_NAME,opts);
  const b=await new Client(endpoint).joinById(a.roomId,opts);
  const id=a.sessionId,peer=()=>b.state?.players?.get(id);
  await until(()=>peer()&&a.state?.players?.size===2,'join');
  const m=matchMaker.getLocalRoomById(a.roomId).match;
  const lip=undergroundSeams(m.terrain,1).upper.pointA;
  // Only arrange the starting fixture. Cross in both directions via the wire.
  Object.assign(m.players.get(id),lip,{y:lip.y+5});
  Object.assign(m.players.get(b.sessionId),lip,{y:lip.y+31});
  const move=(seq,y,zone)=>a.send(COMMAND_MESSAGE,{type:'move',zone,seq,x:0,y,epoch:m.epoch,caveSector:1,passageDepth:1,
    segments:[{ms:50,x:0,y,world:{x:0,y}}]});
  move(1,-1,'surface');
  await until(()=>peer().zone==='passage'&&peer().moveAck===1,'slope');
  const location=()=>worldAddress(m.terrain,peer().zone,1,peer());
  const before=location(),ore=a.state.bags.get(id).ore;
  assert.ok(Math.abs(before.y-lip.y+7.25)<.2);
  assert.equal(b.state.players.get(b.sessionId).zone,'surface');
  assert.equal(b.state.bags.has(id),false);
  a.reconnection.minUptime=0;
  let back=false;
  a.onReconnect(()=>{back=true;});
  a.connection.close(CloseCode.MAY_TRY_RECONNECT);
  await until(()=>!peer().connected,'disconnect');
  await until(()=>back&&peer().connected,'reconnect');
  assert.equal(a.sessionId,id);
  assert.equal(a.state.bags.get(id).ore,ore);
  assert.deepEqual(location(),before);
  move(2,1,'passage');
  await until(()=>peer().zone==='surface'&&peer().moveAck===2,'return');
  assert.ok(Math.abs(location().y-lip.y-5)<.2);
  await a.leave();await b.leave();
});
