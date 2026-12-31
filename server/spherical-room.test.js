import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {matchMaker} from '@colyseus/core';
import {Client,CloseCode} from '@colyseus/sdk';
import {createServer} from './server.js';
import {SPHERE_ROOM_NAME,SPHERE_PROTOCOL,SPHERE_COMMAND,SPHERE_RESULT,parseSphereCommand} from '../shared/protocol/spherical.js';
import {chartRadial,canonicalChart,cellKey,planetDistance,tangentFrame} from '../shared/simulation/planet-sphere.js';
import {planetCellMaterial,sphereCellCenter} from '../shared/simulation/spherical-world.js';
async function until(fn,label){for(let i=0;i<600;i++){const value=fn();if(value)return value;await delay(20);}assert.fail('Timeout: '+label);}
test('sphere command has no coordinate injection or excessive movement time',()=>{
 const c=parseSphereCommand({type:'move',x:0,y:1,yaw:0,quick:true,seq:1,up:[0,0,1],dt:90000});assert.deepEqual(c,{type:'move',seq:1,x:0,y:1,yaw:0,quick:true});
 assert.equal(parseSphereCommand({...c,x:100}),null);
 assert.equal(parseSphereCommand({type:'mine',seq:2,cell:'px:999999:1'}),null);
});
test('two actual spherical clients cross an edge, see shared finite ore, preserve private bags and place persistent world marker',{timeout:30000},async t=>{
 const {server,transport}=createServer({gracefullyShutdown:false});await server.listen(0,'127.0.0.1');t.after(()=>server.gracefullyShutdown(false));
 const endpoint='http://127.0.0.1:'+transport.server.address().port,opts={version:SPHERE_PROTOCOL,seed:17};
 const a=await new Client(endpoint).create(SPHERE_ROOM_NAME,opts),b=await new Client(endpoint).joinById(a.roomId,opts),room=matchMaker.getLocalRoomById(a.roomId),wa=room.world.players.get(a.sessionId),wb=room.world.players.get(b.sessionId);
 const events=new Map([[a,[]],[b,[]]]);for(const c of [a,b])c.onMessage(SPHERE_RESULT,r=>events.get(c).push(r));
 await until(()=>a.state?.players?.size===2&&b.state?.players?.size===2,'peers');
 const read=(c,id)=>{const p=c.state.players.get(id);return [p.nx,p.ny,p.nz];};
 const start=chartRadial('px',65520,32768),tangent=chartRadial('px',65535,32768);wa.frame=tangentFrame(start,tangent);room.syncPlayer(wa);
 a.send(SPHERE_COMMAND,{type:'move',seq:1,x:0,y:1,yaw:0,quick:true});
 await until(()=>canonicalChart(read(b,a.sessionId)).face==='py','physical seam crossed');
 a.send(SPHERE_COMMAND,{type:'move',seq:2,x:0,y:0,yaw:0,quick:false});
 await until(()=>a.state.players.get(a.sessionId).ack>=2,'stopped');
 assert.ok(planetDistance(start,read(b,a.sessionId))<1800,'no arbitrary warp');
 let cell;for(let j=0;j<20&&!cell;j++)for(let i=0;i<20;i++){const p={face:'py',i,j};if(planetCellMaterial(p,room.world.seed)){cell=p;break;}}
 const id=cellKey(cell),radial=sphereCellCenter(cell),m=planetCellMaterial(cell,room.world.seed);
 // Only a test fixture puts miners near one physical, canonical deposit.
 wa.frame=tangentFrame(radial);wb.frame=tangentFrame(radial);room.syncPlayer(wa);room.syncPlayer(wb);
 let sa=2,sb=0;
 async function action(c,cmd){c.send(SPHERE_COMMAND,cmd);return until(()=>events.get(c).find(v=>v.seq===cmd.seq),'command');}
 for(let i=0;i<m.reserve;i++){const c=i%2?a:b;const r=await action(c,{type:'mine',seq:c===a?++sa:++sb,cell:id});assert.equal(r.error,null);}
 await until(()=>a.state.reserves.get(id)===0&&b.state.reserves.get(id)===0,'finite deposit');assert.equal((await action(a,{type:'mine',seq:++sa,cell:id})).error,'depleted');
 assert.deepEqual([...a.state.bags.keys()],[a.sessionId]);assert.deepEqual([...b.state.bags.keys()],[b.sessionId]);
 assert.equal(wa.bag[m.resource]+wb.bag[m.resource],m.reserve);
 const owner=wa.bag[m.resource]>=2?a:b;const built=await action(owner,{type:'beacon',seq:owner===a?++sa:++sb});assert.equal(built.error,null);await until(()=>a.state.beacons.has(built.id)&&b.state.beacons.has(built.id),'shared marker');
 const before=read(b,a.sessionId),bagBefore={...wa.bag};let reconnected=false;a.reconnection.minUptime=0;a.onReconnect(()=>{reconnected=true;});a.connection.close(CloseCode.MAY_TRY_RECONNECT);await until(()=>!b.state.players.get(a.sessionId).connected,'drop');await until(()=>reconnected&&b.state.players.get(a.sessionId).connected,'reconnect');assert.ok(planetDistance(before,read(b,a.sessionId))<1e-6);assert.deepEqual({...wa.bag},bagBefore);assert.deepEqual([...a.state.bags.keys()],[a.sessionId]);
 await a.leave();await b.leave();
});
