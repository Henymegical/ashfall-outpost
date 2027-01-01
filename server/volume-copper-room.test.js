import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {Client} from '@colyseus/sdk';
import {matchMaker} from '@colyseus/core';
import {createServer} from './server.js';
import {COMMAND_MESSAGE,RESULT_MESSAGE,ROOM_NAME,PROTOCOL_VERSION} from '../shared/protocol/index.js';
import {createPlanetVolume,applyVolumeEdits,vlength,vsub,vscale,vnorm,vadd,volumeGeology} from '../shared/simulation/planet-volume.js';
import {createVolumePlayer} from '../shared/simulation/planet-volume-player.js';
import {physicalVolumeGridGround,canonicalVolumeCell} from '../shared/simulation/volume-grid.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {volumeCopperSurvey} from '../shared/simulation/volume-copper-survey.js';
import {reconcileVolumeSurface} from '../shared/simulation/volume-match.js';
async function until(fn,label){for(let i=0;i<350;i++){const value=fn();if(value)return value;await delay(20);}assert.fail('Timeout: '+label);}

test('two SDK peers share actual finite copper cuts, private copper bags and geological evidence on one planet',{timeout:20000},async t=>{
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');t.after(()=>server.gracefullyShutdown(false));const endpoint='http://127.0.0.1:'+transport.server.address().port,opts={version:PROTOCOL_VERSION,seed:7,world:'volume'},a=await new Client(endpoint).create(ROOM_NAME,opts),b=await new Client(endpoint).joinById(a.roomId,opts),m=matchMaker.getLocalRoomById(a.roomId).match,w=m.volumeWorld,replicas=new Map([[a,createPlanetVolume(7)],[b,createPlanetVolume(7)]]),results=[];
 for(const c of [a,b]){c.onMessage('volume-reset',()=>{});c.onMessage('volume-chunk',msg=>applyVolumeEdits(replicas.get(c),msg.edits));c.onMessage(RESULT_MESSAGE,r=>results.push(r));c.send('volume-ready',{});}await until(()=>a.state?.volumeActors?.size===2&&b.state?.volumeActors?.size===2,'peers');
 const pa=m.players.get(a.sessionId),pb=m.players.get(b.sessionId),center=canonicalVolumeCell(volumeCopperSurvey(w).radial),ground=(x,y)=>physicalVolumeGridGround(w,x,y,{accurate:true}),target=ground(center.x+16,center.y+16),first=ground(center.x-32,center.y+16),second=ground(center.x+16,center.y+64);for(const [p,g] of [[pa,first],[pb,second]]){p.volumeActor=createVolumePlayer(w,{position:vadd(g,vscale(vnorm(g),4))});p.zone='surface';}reconcileVolumeSurface(m,true);await until(()=>JSON.parse(a.state.volumeActors.get(a.sessionId)).position[0]<-500&&JSON.parse(b.state.volumeActors.get(b.sessionId)).position[0]<-500,'actual shared district position fixture');
 const aim=p=>{const origin=vadd(p.volumeActor.position,vscale(p.volumeActor.frame.up,16)),direction=vnorm(vsub(target,origin)),hit=raycastVolume(w,origin,direction,78);assert.ok(hit&&hit.material==='cuprite');return direction;};const da=aim(pa),db=aim(pb);a.send(COMMAND_MESSAGE,{type:'volume-mine',id:1,direction:da,bag:{cuprite:999}});a.send(COMMAND_MESSAGE,{type:'volume-mine-stop',id:2});b.send(COMMAND_MESSAGE,{type:'volume-mine',id:1,direction:db,bag:{cuprite:999}});b.send(COMMAND_MESSAGE,{type:'volume-mine-stop',id:2});
 await until(()=>pa.bag.cuprite+pb.bag.cuprite>0&&[a,b].every(c=>replicas.get(c).edits.size>0),'real copper and replicated terrain');await until(()=>!pa.volumeMine&&!pb.volumeMine,'finite actions complete');await until(()=>[a,b].every(c=>[...w.edits].every(([id,d])=>replicas.get(c).edits.get(id)===d)),'both peers have final shared cut');const total=pa.bag.cuprite+pb.bag.cuprite;assert.ok(total>0&&total<32);assert.equal(total,m.research.volume.catalogue.cuprite.manual);assert.ok(w.mined.size>=total);assert.deepEqual([...a.state.bags.keys()],[a.sessionId]);assert.deepEqual([...b.state.bags.keys()],[b.sessionId]);await until(()=>a.state.bags.get(a.sessionId).cuprite===pa.bag.cuprite&&b.state.bags.get(b.sessionId).cuprite===pb.bag.cuprite,'wire copper amount');assert.equal(a.state.bags.get(a.sessionId).water,0);assert.equal(b.state.bags.get(b.sessionId).water,0);assert.equal(JSON.parse(a.state.research).volume.catalogue.cuprite.manual,total);assert.equal(JSON.parse(a.state.research).volume.copperProduced,0);assert.equal(JSON.parse(b.state.research).volume.copperDelivered,0);await a.leave();await b.leave();
});
