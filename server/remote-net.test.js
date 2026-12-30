import assert from 'node:assert/strict';
import {test} from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {matchMaker} from '@colyseus/core';
import {Client} from '@colyseus/sdk';
import {createServer} from './server.js';
import {COMMAND_MESSAGE,RESULT_MESSAGE,ROOM_NAME,PROTOCOL_VERSION,readSnapshot} from '../shared/protocol/index.js';
import {propId} from '../shared/simulation/world.js';

async function until(fn,label){for(let i=0;i<250;i++){const value=fn();if(value)return value;await delay(20);}assert.fail('Timeout: '+label);}
test('real distant SDK peers stream independent world chunks, mine and construct at far coordinates, retire and preserve real sparse state',{timeout:20000},async t=>{
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');t.after(()=>server.gracefullyShutdown(false));
 const endpoint='http://127.0.0.1:'+transport.server.address().port,opts={version:PROTOCOL_VERSION,seed:10000};
 const a=await new Client(endpoint).create(ROOM_NAME,opts),b=await new Client(endpoint).joinById(a.roomId,opts),events=new Map([[a,[]],[b,[]]]);
 for(const c of [a,b])c.onMessage(RESULT_MESSAGE,r=>events.get(c).push(r));let id=0;
 const send=async(c,type,extra)=>{const n=++id;c.send(COMMAND_MESSAGE,{type,id:n,...extra});return until(()=>events.get(c).find(r=>r.id===n),'command '+type);};
 const snap=c=>readSnapshot(c.state.toJSON(),c.sessionId);
 await until(()=>a.state?.players?.size===2&&b.state?.players?.size===2,'two peers');
 const m=matchMaker.getLocalRoomById(a.roomId).match,pa=m.players.get(a.sessionId),pb=m.players.get(b.sessionId);
 m.ecology.groups=[];m.enemies=[];
 const d1=m.terrain.remoteDeposits.find(d=>d.x>40000&&d.y>30000),d2=m.terrain.remoteDeposits.find(d=>d.x>60000&&Math.hypot(d.x-d1.x,d.y-d1.y)>10000);
 const cellId=propId({kind:'deposit',x:d1.x,y:d1.y});
 Object.assign(pa,{x:d1.x+16,y:d1.y+16});Object.assign(pb,{x:d2.x+48,y:d2.y+48});
 await until(()=>m.remoteWorld.chunks.size>=10&&m.oreCells.some(p=>propId(p)===cellId),'two separated active windows');
 const before=pa.bag.ore;assert.equal((await send(a,'mine',{targetId:null})).error,null);
 await until(()=>snap(a).bag.ore>before&&snap(b).reserves[cellId]<48,'real remote mine and peer replicated reserve');
 const reserve=snap(b).reserves[cellId];assert.equal(pb.bag.ore,4);assert.deepEqual([...a.state.bags.keys()],[a.sessionId]);assert.deepEqual([...b.state.bags.keys()],[b.sessionId]);
 assert.equal((await send(b,'build',{kind:'lamp',x:d2.x,y:d2.y,dir:0,portLane:0})).error,null);
 await until(()=>Object.values(snap(a).units).some(u=>u.kind==='lamp'&&u.x===d2.x&&u.y===d2.y),'16-bit far unit coordinates transmitted exactly');
 Object.assign(pa,{x:1120,y:1010});await until(()=>!m.oreCells.some(p=>propId(p)===cellId),'distant unoccupied chunk retired');
 assert.equal(m.remoteWorld.reserves[cellId],reserve);assert.equal(snap(b).reserves[cellId],reserve);
 const late=await new Client(endpoint).joinById(a.roomId,opts);late.onMessage(RESULT_MESSAGE,()=>{});
 await until(()=>late.state?.reserves?.has(cellId),'late join sparse depletion');assert.equal(snap(late).reserves[cellId],reserve);assert.deepEqual([...late.state.bags.keys()],[late.sessionId]);
 Object.assign(pa,{x:d1.x+16,y:d1.y+16});await until(()=>m.oreCells.some(p=>propId(p)===cellId&&p.reserve===reserve),'authoritative chunk regenerated with exact depletion');
 assert.ok(m.remoteWorld.chunks.size<24);assert.equal(Object.values(snap(a).units).find(u=>u.kind==='lamp').x,d2.x);
 await late.leave();await a.leave();await b.leave();
});
