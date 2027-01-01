import test from 'node:test';import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';import {Client} from '@colyseus/sdk';import {matchMaker} from '@colyseus/core';import {createServer} from './server.js';
import {COMMAND_MESSAGE,RESULT_MESSAGE,ROOM_NAME,PROTOCOL_VERSION} from '../shared/protocol/index.js';
import {createVolumePlayer} from '../shared/simulation/planet-volume-player.js';import {vadd,vscale,vnorm} from '../shared/simulation/planet-volume.js';
import {physicalVolumeGridGround,volumePlacementLevel} from '../shared/simulation/volume-grid.js';import {reconcileVolumeSurface} from '../shared/simulation/volume-match.js';import {unit} from '../shared/simulation/factory.js';
const until=async(fn,label,max=500)=>{for(let i=0;i<max;i++){const p=fn();if(p)return p;await delay(20);}assert.fail('Timeout '+label);};
test('two SDK peers use one authoritative radiator; coolant and unlock cannot be forged, shared mass is conserved',{timeout:30000},async t=>{
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');t.after(()=>server.gracefullyShutdown(false));const endpoint='http://127.0.0.1:'+transport.server.address().port,opts={version:PROTOCOL_VERSION,seed:7,world:'volume'},a=await new Client(endpoint).create(ROOM_NAME,opts),b=await new Client(endpoint).joinById(a.roomId,opts),peers=[a,b],results=new Map();const m=matchMaker.getLocalRoomById(a.roomId).match,w=m.volumeWorld;
 for(const c of peers){results.set(c,[]);c.onMessage('volume-reset',()=>{});c.onMessage('volume-chunk',()=>{});c.onMessage(RESULT_MESSAGE,r=>results.get(c).push(r));c.send('volume-ready',{});}await until(()=>peers.every(c=>c.state?.volumeActors?.size===2),'two live peers');
 const pa=m.players.get(a.sessionId),pb=m.players.get(b.sessionId),ground=(x,y)=>physicalVolumeGridGround(w,x,y,{accurate:true});for(const [p,g] of [[pa,ground(3104,3104)],[pb,ground(3104,3136)]]){p.volumeActor=createVolumePlayer(w,{position:vadd(g,vscale(vnorm(g),4))});p.zone='surface';}reconcileVolumeSurface(m,true);
 const cmd=async(c,id,type,fields={})=>{c.send(COMMAND_MESSAGE,{type,id,...fields});return until(()=>results.get(c).find(r=>r.id===id),'command '+id);};
 const build={kind:'cooler',x:3072,y:3008,dir:2,portLane:0};assert.ok(volumePlacementLevel(w,{...unit('cooler',build.x,build.y),volumeGrid:true}));const stock=pa.stock.cooler;
 assert.equal((await cmd(a,1,'build',{...build,research:{volume:{waterDelivered:999,testAccess:true}}})).error,'unavailable');assert.equal(pa.stock.cooler,stock);
 // Isolated test precondition representing a prior verified water shipment;
 // normal clients cannot set either this progress or the private cargo.
 m.research.volume.waterDelivered=4;pa.bag.water=6;
 assert.equal((await cmd(a,2,'build',{kind:'machine',x:3040,y:2944,dir:2,portLane:0})).error,null);assert.equal((await cmd(a,3,'build',{kind:'furnace',x:3136,y:3008,dir:2,portLane:0})).error,null);
 assert.equal((await cmd(a,4,'build',build)).error,null);assert.equal(pa.stock.cooler,stock-1);const [id,c]=[...m.unitsById].find(([id,p])=>p.kind==='cooler'),f=m.units.find(p=>p.kind==='furnace');f.ore=8;f.thermalD=620;
 assert.equal((await cmd(b,1,'transfer',{unitId:id,resource:'water',direction:'deposit',quantity:4,bag:{water:999}})).error,'unavailable');assert.equal(c.water,0);
 const moved=await cmd(a,5,'transfer',{unitId:id,resource:'water',direction:'deposit',quantity:99});assert.equal(moved.moved,4);assert.equal(pa.bag.water,2);
 await until(()=>peers.every(p=>p.state.units.get(id)?.water===4&&p.state.units.get(id)?.process==='cooling'),'shared actual active cooler');assert.equal(c.water,4);assert.ok(c.powered);assert.equal(m.powerOverride,false);
 await until(()=>peers.every(p=>{const progress=JSON.parse(p.state.research??'null')?.volume?.coolingDisplayMs;return Number.isFinite(progress)&&progress>=100&&progress<=10000;}),'both peers receive real projected cooling work');assert.equal(m.research.volume.coolingDisplayMs,undefined);assert.deepEqual([...a.state.bags.keys()],[a.sessionId]);assert.deepEqual([...b.state.bags.keys()],[b.sessionId]);
 assert.equal((await cmd(b,2,'transfer',{unitId:id,resource:'water',direction:'withdraw',quantity:1})).moved,1);await until(()=>c.process==='dry'&&c.water===3,'removing coolant stops powered loop');assert.equal(pb.bag.water,1);
 assert.equal((await cmd(b,3,'transfer',{unitId:id,resource:'water',direction:'deposit',quantity:1})).moved,1);await until(()=>c.process==='cooling'&&c.water===4,'same coolant resumes');assert.equal(pb.bag.water,0);
 assert.equal((await cmd(a,6,'demolish',{unitId:id})).error,null);await until(()=>peers.every(p=>!p.state.units.has(id)),'shared removal');assert.equal(pa.stock.cooler,stock);assert.equal(pa.bag.water,6);assert.equal(pb.bag.water,0);await a.leave();await b.leave();
});
