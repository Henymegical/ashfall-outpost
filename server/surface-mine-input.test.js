import assert from 'node:assert/strict';
import {test} from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {matchMaker} from '@colyseus/core';
import {Client} from '@colyseus/sdk';
import {COMMAND_MESSAGE,RESULT_MESSAGE,ROOM_NAME,PROTOCOL_VERSION,readSnapshot} from '../shared/protocol/index.js';
import {selectMiningTarget,MINE_DURATION} from '../shared/simulation/actions.js';
import {canStand} from '../shared/simulation/world.js';
import {withTerrain} from '../shared/simulation/terrain.js';
import {createServer} from './server.js';
const place=(p,q)=>{p.x=q.x;p.y=q.y;};
const scope=(p,m,extra={})=>({zone:p.zone,caveSector:p.caveSector,epoch:m.epoch,afterMoveSeq:p.moveAck,...extra});
async function until(fn,label){for(let i=0;i<200;i++){if(fn())return;await delay(20);}assert.fail('Timeout: '+label);}

function miningLane(m){return withTerrain(m.terrain,()=>{
 const near=p=>selectMiningTarget(p,m.props,m.oreCells,m.units,null,null);
 for(const cell of m.oreCells)for(let angle=0;angle<16;angle++)for(let r=56;r<100;r++){
  const dx=Math.cos(angle*Math.PI/8),dy=Math.sin(angle*Math.PI/8),outside={x:cell.x+cell.w/2+dx*r,y:cell.y+cell.h/2+dy*r},inside={x:outside.x-dx*12.25,y:outside.y-dy*12.25};
  if(canStand(outside.x,outside.y,m.props,10)&&canStand(inside.x,inside.y,m.props,10)&&!near(outside)&&near(inside)?.kind==='deposit')return {outside,inside,dx,dy};
 }
});}

test('real SDK surface F: queued tap/release, held movement resume, cancel/fire/zone change and private yield', {timeout:20000},async t=>{
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');t.after(()=>server.gracefullyShutdown(false));
 const endpoint=`http://127.0.0.1:${transport.server.address().port}`,opts={version:PROTOCOL_VERSION,seed:54};
 const a=await new Client(endpoint).create(ROOM_NAME,opts),b=await new Client(endpoint).joinById(a.roomId,opts);
 const events=new Map([[a,[]],[b,[]]]);for(const c of [a,b])c.onMessage(RESULT_MESSAGE,r=>events.get(c).push(r));let id=0;
 function transmit(c,type,extra={}){const n=++id;c.send(COMMAND_MESSAGE,{type,id:n,...extra});return n;}
 async function reply(c,n){await until(()=>events.get(c).some(r=>r.id===n),'result '+n);return events.get(c).find(r=>r.id===n).error;}
 await until(()=>a.state?.players?.size===2&&b.state?.players?.size===2,'two players');
 const room=matchMaker.getLocalRoomById(a.roomId),m=room.match,pa=m.players.get(a.sessionId),pb=m.players.get(b.sessionId);
 // Keep actual network transport and authoritative simulation, but step ticks
 // explicitly after real wire packets arrive to reproduce queue ordering.
 room.setSimulationInterval();room.patchRate=null;room.accumulatedTime=0;
 const step=(ms=50)=>{for(let elapsed=0;elapsed<ms;elapsed+=50)room.advance(50);room.broadcastPatch();};
 const queue=async ids=>until(()=>ids.every(n=>room.commands.some(e=>e.command.id===n)),'queued commands '+ids);
 const lane=miningLane(m);assert.ok(lane,'walkable lane initially out of mining range');const {outside,inside,dx,dy}=lane;
 const reserves=()=>m.oreCells.reduce((sum,c)=>sum+c.reserve,0);const initialReserve=reserves(),initialA=pa.bag.ore,initialB=pb.bag.ore;
 let seq=pa.lastMoveSeq;
 function move(x,y){const n=++seq;a.send(COMMAND_MESSAGE,{type:'move',x:x||y?1:0,y:0,seq:n,zone:'surface',caveSector:1,epoch:m.epoch,segments:[{x:x||y?1:0,y:0,ms:50,world:{x,y}}]});return n;}
 async function queuedMine(){place(pa,outside);for(let i=0;i<8;i++)move(0,0);const n=move(-dx,-dy);const q=transmit(a,'mine',{targetId:null,...scope(pa,m,{afterMoveSeq:n})});await queue([q]);return q;}
 // Press + release lands before accepted movement is simulated. The release
 // must not be overtaken by the deferred press and leave a continuous drill.
 const press=await queuedMine(),release=transmit(a,'mine-stop');await queue([release]);step();assert.equal(pa.mining,null);assert.equal(pa.mineHeld,false);
 step(500);assert.equal(await reply(a,press),null);assert.equal(await reply(a,release),null);assert.equal(pa.mineHeld,false);assert.ok(pa.mining);
 step(MINE_DURATION*2);assert.equal(pa.bag.ore,initialA+1);assert.equal(reserves(),initialReserve-1);assert.equal(pb.bag.ore,initialB);assert.equal(pa.mining,null);
 // Held F restarts after movement cancelled its previous cycle. Another
 // player's independent press/release can still mine without our ordering.
 place(pa,inside);place(pb,inside);
 const held=transmit(a,'mine',{targetId:null,...scope(pa,m)}),guest=transmit(b,'mine',{targetId:null,...scope(pb,m)}),guestRelease=transmit(b,'mine-stop');await queue([held,guest,guestRelease]);step();
 assert.equal(await reply(a,held),null);assert.ok(pa.mining);assert.equal(pa.mineHeld,true);
 assert.equal(await reply(b,guest),null);assert.equal(await reply(b,guestRelease),null);
 const out=move(dx,dy),back=move(-dx,-dy);await until(()=>pa.lastMoveSeq===back,'move delivered');step();assert.equal(pa.mining,null);assert.equal(pa.mineHeld,true);
 step(100);assert.ok(pa.mining,'held F resumes on stationary tick');assert.equal(pa.mineHeld,true);
 const stop=transmit(a,'mine-stop');await queue([stop]);step();assert.equal(await reply(a,stop),null);step(MINE_DURATION*2);
 assert.equal(pa.bag.ore,initialA+2);assert.equal(pb.bag.ore,initialB+1);assert.equal(reserves(),initialReserve-3);assert.equal(pa.mining,null);assert.equal(pb.mining,null);
 // Cancellation while the scoped mine is still blocked must retire it, not
 // let the old press start after its movement catches up.
 let q=await queuedMine();step();const cancel=transmit(a,'mine-cancel');await queue([cancel]);step();assert.equal(await reply(a,q),null);assert.equal(await reply(a,cancel),null);step(MINE_DURATION*2);assert.equal(pa.bag.ore,initialA+2);assert.equal(pa.mineHeld,false);assert.equal(pa.mining,null);
 q=await queuedMine();step();const fire=transmit(a,'fire',{x:pa.x,y:pa.y-120,world:true});await queue([fire]);step();assert.equal(await reply(a,q),null);assert.equal(await reply(a,fire),null);step(MINE_DURATION*2);assert.equal(pa.bag.ore,initialA+2);assert.equal(pa.mineHeld,false);assert.equal(pa.mining,null);
 q=await queuedMine();step();place(pa,m.terrain.entry);const enter=transmit(a,'cave-door');await queue([enter]);step();assert.equal(await reply(a,q),null);assert.equal(await reply(a,enter),null);assert.equal(pa.zone,'cave');assert.equal(pa.mineHeld,false);assert.equal(pa.mining,null);
 step(MINE_DURATION*2);assert.equal(pa.bag.ore,initialA+2);assert.equal(pb.bag.ore,initialB+1);assert.equal(reserves(),initialReserve-3);
 await until(()=>a.state.players.get(a.sessionId).zone==='cave'&&readSnapshot(a.state.toJSON(),a.sessionId).bag.ore===initialA+2,'authoritative private result');
 assert.deepEqual([...a.state.bags.keys()],[a.sessionId]);assert.deepEqual([...b.state.bags.keys()],[b.sessionId]);
 await a.leave();await b.leave();
});
