import assert from 'node:assert/strict';
import {test} from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {matchMaker} from '@colyseus/core';
import {Client} from '@colyseus/sdk';
import {COMMAND_MESSAGE,RESULT_MESSAGE,ROOM_NAME,PROTOCOL_VERSION,parseCommand,readSnapshot} from '../shared/protocol/index.js';
import {shaftSite} from '../shared/simulation/cave-sector.js';
import {caveCanStand} from '../shared/simulation/cave.js';
import {createServer} from './server.js';
const place=(p,q)=>{p.x=q.x;p.y=q.y;};
const snap=c=>readSnapshot(c.state.toJSON(),c.sessionId);
const scope=(p,m,extra={})=>({zone:p.zone,caveSector:p.caveSector,epoch:m.epoch,afterMoveSeq:p.moveAck,...extra});
async function until(fn,label){for(let i=0;i<200;i++){if(fn())return;await delay(20);}assert.fail('Timeout: '+label);}

test('mine preserves optional origin scope while accepting legacy surface input',()=>{
 const action={type:'mine',id:1,targetId:null,zone:'cave',epoch:0,caveSector:2,afterMoveSeq:9};
 assert.deepEqual(parseCommand(action),action);
 assert.equal(parseCommand({...action,afterMoveSeq:-1}),null);assert.equal(parseCommand({...action,caveSector:4}),null);
 assert.equal(parseCommand({...action,epoch:undefined}),null);
 assert.deepEqual(parseCommand({type:'mine',id:1,targetId:'ore:legacy'}),{type:'mine',id:1,targetId:'ore:legacy'});
});

test('real co-op cave mining waits for accepted movement, rejects stale scopes and awards a competed vein once', {timeout:20000},async t=>{
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');t.after(()=>server.gracefullyShutdown(false));
 const endpoint=`http://127.0.0.1:${transport.server.address().port}`,opts={version:PROTOCOL_VERSION,seed:54};
 const a=await new Client(endpoint).create(ROOM_NAME,opts),b=await new Client(endpoint).joinById(a.roomId,opts);
 const events=new Map([[a,[]],[b,[]]]);for(const c of [a,b])c.onMessage(RESULT_MESSAGE,r=>events.get(c).push(r));let id=0;
 function transmit(c,type,extra){const n=++id;c.send(COMMAND_MESSAGE,{type,id:n,...extra});return n;}
 async function reply(c,n){await until(()=>events.get(c).some(r=>r.id===n),'result '+n);return events.get(c).find(r=>r.id===n).error;}
 async function command(c,type,extra){return reply(c,transmit(c,type,extra));}
 await until(()=>a.state?.players?.size===2&&b.state?.players?.size===2,'two players');
 const m=matchMaker.getLocalRoomById(a.roomId).match,pa=m.players.get(a.sessionId),pb=m.players.get(b.sessionId);
 place(pa,m.terrain.entry);place(pb,m.terrain.entry);m.expedition.stage='installed';
 assert.equal(await command(a,'cave-door',scope(pa,m)),null);assert.equal(await command(b,'cave-door',scope(pb,m)),null);
 const upper=m.cave;upper.enemies=[];upper.vents=[];place(pa,shaftSite(upper.layout));place(pb,shaftSite(upper.layout));
 assert.equal(await command(a,'cave-door',scope(pa,m)),null);assert.equal(await command(b,'cave-door',scope(pb,m)),null);
 const lower=m.caves.get(2);lower.enemies=[];lower.vents=[];
 const dist=(x,y)=>Math.hypot(x.x-y.x,x.y-y.y);let lane;
 for(const vein of lower.veins){for(let n=0;n<16;n++){const angle=n*Math.PI/8,dx=Math.cos(angle),dy=Math.sin(angle),outside={x:vein.x+dx*60,y:vein.y+dy*60},inside={x:outside.x-dx*12.25,y:outside.y-dy*12.25};if(caveCanStand(lower.layout,lower.veins,outside.x,outside.y)&&caveCanStand(lower.layout,lower.veins,inside.x,inside.y)&&lower.veins.every(v=>v===vein||Math.min(dist(v,outside),dist(v,inside))>=56)){lane={vein,outside,inside,dx,dy};break;}}if(lane)break;}
 assert.ok(lane,'isolated, walkable mining lane');const {vein,outside,inside,dx,dy}=lane,old=pa.bag.crystal+pb.bag.crystal,upperCount=upper.veins.length;
 // Invalid scopes are sent while already in range: without validation they
 // would start a valid mining action in this (incorrect) sector.
 place(pa,inside);place(pb,inside);
 for(const extra of [{zone:'surface'},{caveSector:1},{epoch:m.epoch+1}]){
  assert.equal(await command(a,'mine',{targetId:null,...scope(pa,m,extra)}),'wrong-zone');assert.equal(pa.mining,null);
 }
 assert.equal(await command(a,'mine',{targetId:null,...scope(pa,m,{afterMoveSeq:pa.lastMoveSeq+100})}),'out-of-range');assert.equal(pa.mining,null);
 // The first player is initially too far away: accepted sequenced movement
 // must be consumed before the same-turn F command can start mining.
 place(pa,outside);assert.equal(await command(a,'mine',{targetId:null,...scope(pa,m)}),'no-resource');
 // Queue several accepted fixed ticks to guarantee the interaction is evaluated
 // before the final packet moves the player, even under a catch-up tick.
 let seq=pa.lastMoveSeq;
 for(let i=0;i<8;i++)a.send(COMMAND_MESSAGE,{type:'move',x:0,y:0,seq:++seq,zone:'cave',caveSector:2,epoch:m.epoch});
 a.send(COMMAND_MESSAGE,{type:'move',x:1,y:0,seq:++seq,zone:'cave',caveSector:2,epoch:m.epoch,segments:[{x:1,y:0,ms:50,world:{x:-dx,y:-dy}}]});
 const q=transmit(a,'mine',{targetId:null,...scope(pa,m,{afterMoveSeq:seq})}),duplicate=transmit(a,'mine',{targetId:null,...scope(pa,m,{afterMoveSeq:seq})});
 assert.equal(await reply(a,q),null);assert.equal(await reply(a,duplicate),null);assert.equal(pa.moveAck,seq);assert.ok(dist(pa,vein)<56);
 assert.equal(await command(b,'mine',{targetId:null,...scope(pb,m)}),null);
 await until(()=>!snap(a).cave.veins.some(v=>v.id===vein.id)&&!snap(b).cave.veins.some(v=>v.id===vein.id),'shared vein depletion');
 await until(()=>!pa.mining&&!pb.mining,'both mining actions finished');assert.equal(pa.bag.crystal+pb.bag.crystal,old+3);assert.equal(upper.veins.length,upperCount);
 assert.equal(await command(a,'mine',{targetId:null,...scope(pa,m)}),'no-resource');assert.equal(pa.bag.crystal+pb.bag.crystal,old+3);
 await a.leave();await b.leave();
});
