import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {Client,CloseCode} from '@colyseus/sdk';
import {matchMaker} from '@colyseus/core';
import {createServer} from './server.js';
import {COMMAND_MESSAGE,RESULT_MESSAGE,ROOM_NAME,PROTOCOL_VERSION} from '../shared/protocol/index.js';
import {vlength,vsub} from '../shared/simulation/planet-volume.js';
async function until(fn,label){for(let i=0;i<500;i++){const value=fn();if(value)return value;await delay(5);}assert.fail('Timeout: '+label);}
test('real SDK rejoin retires the received backlog on both peers without stale movement',{timeout:15000},async t=>{
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');
 const endpoint='http://127.0.0.1:'+transport.server.address().port,opts={version:PROTOCOL_VERSION,seed:7,world:'volume'};
 const a=await new Client(endpoint).create(ROOM_NAME,opts),b=await new Client(endpoint).joinById(a.roomId,opts);
 t.after(async()=>{await Promise.race([Promise.allSettled([a.leave(),b.leave()]),delay(1200)]);await server.gracefullyShutdown(false);});
 for(const c of [a,b]){c.onMessage('volume-reset',()=>{});c.onMessage('volume-chunk',()=>{});c.onMessage(RESULT_MESSAGE,()=>{});c.send('volume-ready',{});}
 const room=matchMaker.getLocalRoomById(a.roomId),author=room.match.players.get(a.sessionId);
 const actor=(c)=>{const raw=c.state?.volumeActors?.get(a.sessionId);return raw?JSON.parse(raw):null;};
 await until(()=>actor(a)?.connected&&actor(b)?.connected&&a.state.volumeActors.size===2,'both peers see actor');console.log('INPUT_PEERS_READY');
 a.reconnection.minUptime=0;let reconnected=false;a.onReconnect(()=>{reconnected=true;a.send('volume-ready',{});});
 for(let seq=1;seq<=6;seq++)a.send(COMMAND_MESSAGE,{type:'volume-move',seq,x:0,y:1,yaw:0});
 await until(()=>author.volumeMove.seq===6&&author.volumeQueue.length>0,'final received input queued');console.log('INPUT_BACKLOG',author.volumeQueue.length,author.volumeAck);
 const beforeClose=[...author.volumeActor.position];a.connection.close(CloseCode.MAY_TRY_RECONNECT);
 await until(()=>!author.connected,'drop observed');const atDrop=[...author.volumeActor.position];console.log('INPUT_DROP',author.volumeAck,'pre-disconnect movement',vlength(vsub(atDrop,beforeClose)));assert.equal(author.volumeAck,6);assert.equal(author.volumeQueue.length,0);
 await until(()=>reconnected&&actor(a)?.connected&&actor(b)?.connected&&actor(a).ack===6&&actor(b).ack===6,'both peers get retired ack');
 // The transport can legitimately process movement before the server observes
 // the close. Compare against the actual authoritative disconnected position,
 // not the instant the client asked to close.
 await delay(200);assert.ok(vlength(vsub(author.volumeActor.position,atDrop))<3,'old backlog not replayed after authoritative disconnect');
 a.send(COMMAND_MESSAGE,{type:'volume-move',seq:7,x:0,y:1,yaw:0});
 await until(()=>actor(a)?.ack===7&&actor(b)?.ack===7,'new input works');
});
