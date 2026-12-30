import assert from 'node:assert/strict';
import {test} from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {CloseCode,matchMaker} from '@colyseus/core';
import {Client} from '@colyseus/sdk';
import {COMMAND_MESSAGE,RESULT_MESSAGE,ROOM_NAME,PROTOCOL_VERSION,readSnapshot} from '../shared/protocol/index.js';
import {FIELD_FIND_RANGE} from '../shared/simulation/frontier-find.js';
import {shaftSite} from '../shared/simulation/cave-sector.js';
import {canStand} from '../shared/simulation/world.js';
import {withTerrain} from '../shared/simulation/terrain.js';
import {createServer} from './server.js';
const place=(p,q)=>{p.x=q.x;p.y=q.y;};
const snapshot=c=>readSnapshot(c.state.toJSON(),c.sessionId);
const scope=(p,m,extra={})=>({zone:p.zone,caveSector:p.caveSector,epoch:m.epoch,afterMoveSeq:p.moveAck,...extra});
async function until(fn,label){for(let i=0;i<200;i++){if(fn())return;await delay(20);}assert.fail('Timeout: '+label);}

test('real co-op field finds: move-ack interaction, competition, reconnect, collection after deep rescue', {timeout:30000},async t=>{
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');t.after(()=>server.gracefullyShutdown(false));
 const endpoint=`http://127.0.0.1:${transport.server.address().port}`,opts={version:PROTOCOL_VERSION,seed:54};
 const a=await new Client(endpoint).create(ROOM_NAME,opts),b=await new Client(endpoint).joinById(a.roomId,opts);
 const events=new Map([[a,[]],[b,[]]]);for(const c of [a,b])c.onMessage(RESULT_MESSAGE,r=>events.get(c).push(r));let id=0;
 function transmit(c,type,extra){const n=++id;c.send(COMMAND_MESSAGE,{type,id:n,...extra});return n;}
 async function reply(c,n){await until(()=>events.get(c).some(r=>r.id===n),'result '+n);return events.get(c).find(r=>r.id===n);}
 async function command(c,type,extra){return reply(c,transmit(c,type,extra));}
 await until(()=>a.state?.players?.size===2&&b.state?.players?.size===2,'two players');
 const m=matchMaker.getLocalRoomById(a.roomId).match,pa=m.players.get(a.sessionId),pb=m.players.get(b.sessionId),finds=m.surfaceFinds;
 assert.equal(finds.length,m.terrain.frontier.sites.filter(s=>!s.remote).length);assert.ok(finds.length>=24);const [first,second,...rest]=finds;
 assert.equal((await command(a,'field-collect',{targetId:first.id,...scope(pa,m)})).error,'out-of-range');
 // Start just outside the interaction range; only the queued, real movement
 // can make this valid. A competing claim/duplicate must not award twice.
 const radial=withTerrain(m.terrain,()=>{for(let n=0;n<16;n++){const angle=n*Math.PI/8,dx=Math.cos(angle),dy=Math.sin(angle);const p={x:first.x+dx*(FIELD_FIND_RANGE+4),y:first.y+dy*(FIELD_FIND_RANGE+4)};if(canStand(p.x,p.y,m.props,10)&&canStand(p.x-dx*13,p.y-dy*13,m.props,10))return {p,dx,dy};}});
 assert.ok(radial);place(pa,radial.p);place(pb,first);const oldA=pa.bag[first.resource],oldB=pb.bag[first.resource],seq=pa.lastMoveSeq+1;
 a.send(COMMAND_MESSAGE,{type:'move',x:1,y:0,seq,zone:'surface',caveSector:1,epoch:m.epoch,segments:[{x:1,y:0,ms:50,world:{x:-radial.dx,y:-radial.dy}}]});
 const q=transmit(a,'field-collect',{targetId:first.id,...scope(pa,m,{afterMoveSeq:seq})});
 assert.equal((await reply(a,q)).error,null);assert.equal(pa.bag[first.resource],oldA+first.quantity);
 assert.equal((await command(a,'field-collect',{targetId:first.id,...scope(pa,m)})).error,'find-unavailable');
 assert.equal((await command(b,'field-collect',{targetId:first.id,...scope(pb,m)})).error,'find-unavailable');assert.equal(pb.bag[first.resource],oldB);
 await until(()=>snapshot(b).cave.surfaceFinds.find(f=>f.id===first.id)?.collected,'shared collected marker');
 a.reconnection.minUptime=0;let resumed=false;a.onReconnect(()=>{resumed=true;});a.connection.close(CloseCode.MAY_TRY_RECONNECT);
 await until(()=>!b.state.players.get(a.sessionId).connected,'disconnected');await until(()=>resumed&&b.state.players.get(a.sessionId).connected,'reconnected');
 assert.equal(snapshot(a).bag[first.resource],oldA+first.quantity);assert.equal(snapshot(a).cave.surfaceFinds.find(f=>f.id===first.id).collected,true);
 // Both SDKs race another available find. Exactly one personal bag gains it.
 place(pa,second);place(pb,second);const initial=pa.bag[second.resource]+pb.bag[second.resource];
 const ra=transmit(a,'field-collect',{targetId:second.id,...scope(pa,m)}),rb=transmit(b,'field-collect',{targetId:second.id,...scope(pb,m)});
 const results=await Promise.all([reply(a,ra),reply(b,rb)]);assert.equal(results.filter(r=>r.error===null).length,1);assert.equal(results.filter(r=>r.error==='find-unavailable').length,1);assert.equal(pa.bag[second.resource]+pb.bag[second.resource],initial+second.quantity);
 // Enter, descend and die from an ordinary simulated hazard; server resets
 // origin sector while the previous level's commands remain rejected.
 m.expedition.stage='installed';place(pa,m.terrain.entry);assert.equal((await command(a,'cave-door',scope(pa,m))).error,null);
 m.cave.enemies=[];m.cave.vents=[];place(pa,shaftSite(m.cave.layout));assert.equal((await command(a,'cave-door',scope(pa,m))).error,null);
 const deep=m.caves.get(2);deep.enemies=[];deep.vents=[];pa.health=1;pa.flashUntil=0;deep.spores.push({id:'qa-rescue',x:pa.x,y:pa.y,dx:0,dy:0,until:m.time+1000});
 await until(()=>snapshot(a).players[a.sessionId].zone==='surface','deep rescue');assert.equal(pa.caveSector,1);assert.equal(pa.health,55);
 place(pa,rest[0]);assert.equal((await command(a,'field-collect',{targetId:rest[0].id,...scope(pa,m,{caveSector:2})})).error,'wrong-zone');
 for(const field of rest){place(pa,field);const old=pa.bag[field.resource];assert.equal((await command(a,'field-collect',{targetId:field.id,...scope(pa,m)})).error,null);assert.equal(pa.bag[field.resource],old+field.quantity);}
 await until(()=>snapshot(b).cave.surfaceFinds.every(f=>f.collected),'all twelve shared markers');
 place(pa,m.terrain.entry);assert.equal((await command(a,'cave-door',scope(pa,m))).error,null);assert.equal(pa.caveSector,1);
 await a.leave();await b.leave();
});
