import assert from 'node:assert/strict';
import {test} from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {matchMaker} from '@colyseus/core';
import {Client} from '@colyseus/sdk';
import {createServer} from './server.js';
import {COMMAND_MESSAGE,RESULT_MESSAGE,ROOM_NAME,PROTOCOL_VERSION,readSnapshot} from '../shared/protocol/index.js';
import {remoteChunkProps} from '../shared/simulation/remote-world.js';
import {propId} from '../shared/simulation/world.js';
async function until(fn,label,tries=350){for(let i=0;i<tries;i++){const value=fn();if(value)return value;await delay(25);}assert.fail('Timeout: '+label);}
test('two actual remote SDK explorers mine differently coloured physical minerals and retain private bags and shared depletion',{timeout:20000},async t=>{
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');t.after(()=>server.gracefullyShutdown(false));
 const endpoint='http://127.0.0.1:'+transport.server.address().port,opts={version:PROTOCOL_VERSION,seed:10000};
 const a=await new Client(endpoint).create(ROOM_NAME,opts),b=await new Client(endpoint).joinById(a.roomId,opts),events=new Map([[a,[]],[b,[]]]);
 for(const c of [a,b])c.onMessage(RESULT_MESSAGE,r=>events.get(c).push(r));let id=0;
 const send=async(c,type,extra={})=>{const n=++id;c.send(COMMAND_MESSAGE,{type,id:n,...extra});return until(()=>events.get(c).find(r=>r.id===n),'command '+type);};
 const snap=c=>readSnapshot(c.state.toJSON(),c.sessionId);
 await until(()=>a.state?.players?.size===2&&b.state?.players?.size===2,'two peers');
 const m=matchMaker.getLocalRoomById(a.roomId).match,pa=m.players.get(a.sessionId),pb=m.players.get(b.sessionId);
 const find=key=>{for(const f of m.terrain.remoteDeposits.filter(d=>d.x>40000&&d.mineral===key)){const p=remoteChunkProps(m.terrain,Math.floor(f.x/1024),Math.floor(f.y/1024)).find(p=>p.kind==='deposit'&&p.material===key&&p.x>=f.x&&p.x<f.x+f.w&&p.y>=f.y&&p.y<f.y+f.h);if(p)return p;}};
 const iron=find('hematite'),copper=find('cuprite');assert.ok(iron&&copper);
 const ironId=propId(iron),copperId=propId(copper);Object.assign(pa,{x:iron.x+16,y:iron.y+16});Object.assign(pb,{x:copper.x+16,y:copper.y+16});
 await until(()=>[a,b].every(c=>snap(c).reserves[ironId]===48&&snap(c).reserves[copperId]===48),'both distant actual reserves shared');
 assert.equal((await send(a,'mine',{targetId:ironId})).error,null);
 assert.equal((await send(b,'mine',{targetId:copperId})).error,null);
 // Release F before the current cycle completes, so only one real yield.
 await send(a,'mine-stop');await send(b,'mine-stop');
 await until(()=>snap(b).players[pa.id].miningMaterial==='hematite'&&snap(a).players[pb.id].miningMaterial==='cuprite','actual mining material known across peers');
 await until(()=>snap(a).bag.hematite===1&&snap(b).bag.cuprite===1,'actual mineral yield');
 assert.equal(snap(a).bag.ore,4);assert.equal(snap(b).bag.ore,4);assert.equal(snap(a).bag.cuprite,0);assert.equal(snap(b).bag.hematite,0);
 assert.equal(snap(a).reserves[ironId],47);assert.equal(snap(b).reserves[copperId],47);
 assert.equal((await send(b,'mine',{targetId:ironId})).error,'no-resource','cannot mine a distant different material');
 for(const c of [a,b])assert.deepEqual([...c.state.bags.keys()],[c.sessionId]);
 await a.leave();await b.leave();
});
