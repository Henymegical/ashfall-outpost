import assert from 'node:assert/strict';
import {test} from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {CloseCode,matchMaker} from '@colyseus/core';
import {Client} from '@colyseus/sdk';
import {COMMAND_MESSAGE,RESULT_MESSAGE,ROOM_NAME,PROTOCOL_VERSION,readSnapshot,parseCommand} from '../shared/protocol/index.js';
import {sampleSite} from '../shared/simulation/expedition.js';
import {shaftSite,PASSAGE_RANGE} from '../shared/simulation/cave-sector.js';
import {caveCanStand,createCaveCreature} from '../shared/simulation/cave.js';
import {createServer} from './server.js';

async function until(predicate,label){
  for(let i=0;i<200;i++){if(predicate())return;await delay(20);}
  assert.fail('Timed out: '+label);
}
const place=(player,p)=>{player.x=p.x;player.y=p.y;};
const scope=(player,match,extra={})=>({zone:player.zone,epoch:match.epoch,caveSector:player.caveSector,afterMoveSeq:player.moveAck,...extra});
const snapshot=c=>readSnapshot(c.state.toJSON(),c.sessionId);

test('scoped cave navigation validates the movement acknowledgement and origin',()=>{
 const action={type:'cave-door',id:1,zone:'cave',epoch:0,caveSector:2,afterMoveSeq:9};
 assert.deepEqual(parseCommand(action),action);
 assert.equal(parseCommand({...action,caveSector:25}),null);
 assert.equal(parseCommand({...action,afterMoveSeq:-1}),null);
 assert.equal(parseCommand({...action,zone:undefined}),null);
 assert.deepEqual(parseCommand({type:'cave-door',id:1}),{type:'cave-door',id:1});
});

test('two SDK clients: atomic sample, reconnect/rescue/departure, depth isolation and queued navigation', {timeout:30000},async t=>{
 const {server,transport}=createServer({gracefullyShutdown:false});
 await server.listen(0,'127.0.0.1');t.after(()=>server.gracefullyShutdown(false));
 const endpoint=`http://127.0.0.1:${transport.server.address().port}`,opts={version:PROTOCOL_VERSION,seed:54};
 const a=await new Client(endpoint).create(ROOM_NAME,opts),b=await new Client(endpoint).joinById(a.roomId,opts);
 const received=new Map([[a,[]],[b,[]]]);for(const c of [a,b])c.onMessage(RESULT_MESSAGE,r=>received.get(c).push(r));
 let n=0;
 function transmit(c,type,fields={}){const id=++n;c.send(COMMAND_MESSAGE,{type,id,...fields});return id;}
 async function reply(c,id){await until(()=>received.get(c).some(r=>r.id===id),`result ${id}`);return received.get(c).find(r=>r.id===id).error;}
 async function command(c,type,fields){return reply(c,transmit(c,type,fields));}
 await until(()=>a.state?.players?.size===2&&b.state?.players?.size===2,'two clients');
 const match=matchMaker.getLocalRoomById(a.roomId).match,pa=match.players.get(a.sessionId),pb=match.players.get(b.sessionId);match.expedition.stage='available';
 place(pa,match.terrain.entry);place(pb,match.terrain.entry);
 assert.equal(await command(a,'cave-door',scope(pa,match)),null);
 assert.equal(await command(b,'cave-door',scope(pb,match)),null);
 const upper=match.cave;upper.enemies=[];upper.vents=[];
 place(pa,shaftSite(upper.layout));assert.equal(await command(a,'cave-door',scope(pa,match)),'shaft-locked');
 const site=sampleSite(upper.layout);place(pa,site);place(pb,site);
 const ia=transmit(a,'sample-claim',scope(pa,match)),ib=transmit(b,'sample-claim',scope(pb,match));
 const results=await Promise.all([reply(a,ia),reply(b,ib)]);assert.equal(results.filter(x=>x===null).length,1);assert.equal(results.filter(x=>x==='sample-unavailable').length,1);
 const carrier=results[0]===null?a:b,other=carrier===a?b:a,cp=carrier===a?pa:pb,op=other===a?pa:pb;
 await until(()=>snapshot(a).cave.expedition.carrier===carrier.sessionId,'carrier snapshot');
 carrier.reconnection.minUptime=0;let resumed=false;carrier.onReconnect(()=>{resumed=true;});carrier.connection.close(CloseCode.MAY_TRY_RECONNECT);
 await until(()=>other.state.players.get(carrier.sessionId)?.connected===false,'disconnected');
 await until(()=>resumed&&other.state.players.get(carrier.sessionId)?.connected===true,'reconnected');
 assert.equal(match.expedition.carrier,carrier.sessionId);assert.equal(cp.zone,'cave');
 // A deterministic hazard at the carrier position exercises the real tick,
 // rescue and expedition release, rather than editing the sample directly.
 place(op,{x:upper.layout.exit.x,y:upper.layout.exit.y-64});cp.health=1;cp.flashUntil=0;
 upper.spores.push({id:'rescue-qa',x:cp.x,y:cp.y,dx:0,dy:0,until:match.time+1000});
 await until(()=>snapshot(other).players[carrier.sessionId]?.zone==='surface'&&snapshot(other).cave.expedition.stage==='available','rescued sample returned');
 assert.equal(cp.health,55);
 place(op,site);assert.equal(await command(other,'sample-claim',scope(op,match)),null);
 // Re-entering carrier can never duplicate the already-held sample.
 place(cp,match.terrain.entry);assert.equal(await command(carrier,'cave-door',scope(cp,match)),null);place(cp,site);
 assert.equal(await command(carrier,'sample-claim',scope(cp,match)),'sample-unavailable');
 place(op,upper.layout.exit);assert.equal(await command(other,'cave-door',scope(op,match)),null);
 assert.equal(match.expedition.stage,'delivered');
 const core=match.units.find(u=>u.kind==='relay');place(op,{x:core.x+core.w/2,y:core.y+core.h+10});
 assert.equal(await command(other,'scanner'),null);assert.equal(match.expedition.stage,'installed');
 assert.equal(await command(carrier,'sample-claim',scope(cp,match)),'sample-unavailable');
 place(op,match.terrain.entry);assert.equal(await command(other,'cave-door',scope(op,match)),null);
 place(cp,shaftSite(upper.layout));assert.equal(await command(carrier,'cave-door',scope(cp,match)),null);
 const lower=match.caves.get(2);lower.enemies=[];lower.vents=[];
 await until(()=>snapshot(carrier).cave.sector===2&&snapshot(other).cave.sector===1,'distinct sector snapshots');
 const vein=lower.veins[0];let near;
 for(const [dx,dy] of [[35,0],[-35,0],[0,35],[0,-35]])if(caveCanStand(lower.layout,lower.veins,vein.x+dx,vein.y+dy)){near={x:vein.x+dx,y:vein.y+dy};break;}
 assert.ok(near);place(cp,near);const before=upper.veins.length,bag=cp.bag.crystal,otherBag=op.bag.crystal;
 assert.equal(await command(carrier,'mine',{targetId:null}),null);
 await until(()=>!snapshot(carrier).cave.veins.some(v=>v.id===vein.id),'mining sector2');
 assert.equal(cp.bag.crystal,bag+3);assert.equal(op.bag.crystal,otherBag);assert.equal(upper.veins.length,before);
 // Same world coordinates in separate cave maps: only the selected sector can
 // receive the shot. Use a straight walkable lane close to the entrance.
 const exit=lower.layout.exit,origin={x:exit.x,y:exit.y-64},target={x:exit.x,y:exit.y-24};
 assert.ok(lower.layout.open(origin.x,origin.y)&&lower.layout.open(target.x,target.y));
 place(cp,origin);cp.equipped=true;cp.aimUntil=0;
 const e1=createCaveCreature(target,'qa-upper'),e2=createCaveCreature(target,'qa-lower');
 e1.recover=e2.recover=match.time+10000;upper.enemies=[e1];lower.enemies=[e2];
 assert.equal(await command(carrier,'fire',{x:target.x,y:target.y,world:true}),null);
 assert.equal(e2.hp,2);assert.equal(e1.hp,3);assert.equal(upper.shots.length,0);assert.ok(lower.shots.length);
 upper.enemies=[];lower.enemies=[];
 // A stale movement packet from the previous sector is acknowledged but cannot
 // move the player. A current packet is then consumed before its interaction.
 place(cp,{x:exit.x,y:exit.y-(PASSAGE_RANGE+4)});const initial={x:cp.x,y:cp.y};
 let seq=cp.lastMoveSeq+1;
 carrier.send(COMMAND_MESSAGE,{type:'move',x:0,y:1,seq,zone:'cave',epoch:match.epoch,caveSector:1,segments:[{x:0,y:1,ms:50,world:{x:0,y:1}}]});
 await until(()=>snapshot(carrier).players[carrier.sessionId].moveAck===seq,'stale move ack');assert.deepEqual({x:cp.x,y:cp.y},initial);
 seq++;carrier.send(COMMAND_MESSAGE,{type:'move',x:0,y:1,seq,zone:'cave',epoch:match.epoch,caveSector:2,segments:[{x:0,y:1,ms:50,world:{x:0,y:1}}]});
 const first=transmit(carrier,'cave-door',scope(cp,match,{afterMoveSeq:seq})),duplicate=transmit(carrier,'cave-door',scope(cp,match,{afterMoveSeq:seq}));
 assert.equal(await reply(carrier,first),null);assert.equal(await reply(carrier,duplicate),'wrong-zone');
 await until(()=>snapshot(carrier).cave.sector===1,'ascended once');assert.equal(cp.caveSector,1);
 assert.equal(await command(carrier,'cave-door',scope(cp,match,{afterMoveSeq:seq+100})), 'out-of-range');
 // Legitimate new origin can descend again.
 assert.equal(await command(carrier,'cave-door',scope(cp,match)),null);assert.equal(cp.caveSector,2);
 // A new expedition in an independent room is used for permanent departure,
 // because this world's unique sample has already been installed.
 await a.leave();await b.leave();
});

test('permanent carrier disconnect releases the unique sample to another real client',{timeout:15000},async t=>{
 const {server,transport}=createServer({gracefullyShutdown:false});
 await server.listen(0,'127.0.0.1');t.after(()=>server.gracefullyShutdown(false));
 const endpoint=`http://127.0.0.1:${transport.server.address().port}`,opts={version:PROTOCOL_VERSION,seed:54};
 const a=await new Client(endpoint).create(ROOM_NAME,opts),b=await new Client(endpoint).joinById(a.roomId,opts);
 a.onMessage(RESULT_MESSAGE,()=>{});b.onMessage(RESULT_MESSAGE,()=>{});
 await until(()=>a.state?.players?.size===2&&b.state?.players?.size===2,'two clients');
 const match=matchMaker.getLocalRoomById(a.roomId).match,pa=match.players.get(a.sessionId),pb=match.players.get(b.sessionId);match.expedition.stage='available';
 place(pa,match.terrain.entry);place(pb,match.terrain.entry);
 a.send(COMMAND_MESSAGE,{type:'cave-door',id:1,...scope(pa,match)});b.send(COMMAND_MESSAGE,{type:'cave-door',id:1,...scope(pb,match)});
 await until(()=>pa.zone==='cave'&&pb.zone==='cave','entered');
 const site=sampleSite(match.cave.layout);place(pa,site);place(pb,site);
 a.send(COMMAND_MESSAGE,{type:'sample-claim',id:2,...scope(pa,match)});
 await until(()=>snapshot(b).cave.expedition.carrier===a.sessionId,'first carrier');
 await a.leave();await until(()=>snapshot(b).cave.expedition.stage==='available','sample released after departure');
 b.send(COMMAND_MESSAGE,{type:'sample-claim',id:2,...scope(pb,match)});
 await until(()=>snapshot(b).cave.expedition.carrier===b.sessionId,'new carrier');await b.leave();
});
