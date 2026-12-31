import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {connectLocal} from '../coop-build/src/coop/local-session.js';
import {vlength,vsub} from '../shared/simulation/planet-volume.js';

test('solo pause actually freezes authoritative time and motion, then resumes without stale input',async t=>{
 let snapshot;const session=connectLocal({seed:7,volume:true,onSnapshot:s=>snapshot=s,onResult:()=>{}});t.after(()=>session.close());
 await delay(140);assert.ok(snapshot);const id=session.playerId;session.send({type:'volume-move',seq:1,x:0,y:1,yaw:0});await delay(80);
 session.setPaused(true);const time=snapshot.time,point=[...snapshot.volumeActors[id].position];await delay(220);assert.equal(snapshot.time,time);assert.deepEqual(snapshot.volumeActors[id].position,point);
 session.send({type:'volume-move',seq:2,x:0,y:1,yaw:0});session.setPaused(false);await delay(180);assert.ok(snapshot.time>time);assert.ok(vlength(vsub(snapshot.volumeActors[id].position,point))<5,'no stale held movement on return');
});
