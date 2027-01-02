import test from 'node:test';
import assert from 'node:assert/strict';
import {connectVolumeLocalWorker} from './volume-local-session.js';
import {createVolumeSaveLifecycle} from './volume-save-lifecycle.js';
test('pagehide cannot mix a newer player bag with older terrain; worker confirmation writes the complete authoritative packet',async()=>{
 const original=globalThis.Worker,old={version:2,players:{local:{bag:{stone:10},actor:{position:[0,0,3072]}}},volumeWorld:{edits:[]}},newer={version:2,players:{local:{bag:{stone:9},actor:{position:[0,0,3071]}}},volumeWorld:{edits:[['0:0:191',-80,1]]}};
 let worker;
 class FakeWorker{
  constructor(){worker=this;this.posts=[];}
  postMessage(message){this.posts.push(message);if(message.kind==='init')queueMicrotask(()=>{this.emit('ready',{playerId:'local',roomId:null});this.emit('save',JSON.stringify(old));});}
  emit(kind,data){this.onmessage({data:{kind,data}});}
  terminate(){}
 }
 globalThis.Worker=FakeWorker;let session;
 try{
  session=await connectVolumeLocalWorker({seed:7,raw:old,onSnapshot(){},onResult(){}});
  // Simulate the interval between a new render snapshot and its complete save.
  worker.emit('snapshot',{bag:newer.players.local.bag,volumeActors:{local:newer.players.local.actor},players:{local:{}}});
  assert.deepEqual(session.save(),old);assert.equal(session.saveText(),JSON.stringify(old));
  let saved;const page=createVolumeSaveLifecycle(()=>({setItem:(k,v)=>{saved=v;}}),'seed',()=>session);
  assert.equal(page.save(),true);assert.deepEqual(JSON.parse(saved),old);
  const pending=page.saveAsync(),id=worker.posts.findLast(p=>p.kind==='save-confirm').id;worker.emit('save-confirm',{id,saveText:JSON.stringify(newer)});
  assert.equal(await pending,true);assert.deepEqual(JSON.parse(saved),newer);assert.deepEqual(session.save(),newer);
  // A raw object caller still receives an owned, exact snapshot.
  const rawPending=session.saveAsync(),rawId=worker.posts.findLast(p=>p.kind==='save-confirm').id;worker.emit('save-confirm',{id:rawId,saveText:JSON.stringify(newer)});
  const copy=await rawPending;copy.players.local.bag.stone=99;assert.equal(session.save().players.local.bag.stone,9);
  const late=page.saveAsync(),lateId=worker.posts.findLast(p=>p.kind==='save-confirm').id;page.retire();worker.emit('save-confirm',{id:lateId,saveText:JSON.stringify(old)});
  assert.equal(await late,false);assert.deepEqual(JSON.parse(saved),newer);
 }finally{session?.close();globalThis.Worker=original;}
});

import {Worker as NodeWorker} from 'node:worker_threads';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {vnorm,vadd,vscale,vsub,vlength,manualVolumeDigPlan,VOLUME_DIG_REACH} from '../shared/simulation/planet-volume.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
test('actual simulation worker acknowledges a real excavation with one coherent serialized save',async()=>{
 const original=globalThis.Worker;
 const code=`import {parentPort,workerData} from 'node:worker_threads';globalThis.self={postMessage:data=>parentPort.postMessage(data),close:()=>parentPort.close()};await import(workerData);parentPort.on('message', data=>self.onmessage({data}));`;
 class Shim{
  constructor(url){this.w=new NodeWorker(new URL('data:text/javascript,'+encodeURIComponent(code)),{workerData:url.href,execArgv:[]});this.w.on('message',data=>this.onmessage?.({data}));this.w.on('error',e=>this.onerror?.(e));}
  postMessage(data){this.w.postMessage(data);}
  terminate(){this.w.terminate();}
 }
 globalThis.Worker=Shim;let s;
 try{
  const m=createMatch(0,7,{volume:true}),p=addPlayer(m,'local'),a=p.volumeActor,w=m.volumeWorld,head=vadd(a.position,vscale(a.frame.up,16));let direction;
  for(const d of [a.frame.forward,a.frame.right,vscale(a.frame.forward,-1),vscale(a.frame.right,-1)])for(const slope of [-.4,-.7,-1]){const dir=vnorm(vadd(d,vscale(a.frame.up,slope))),hit=raycastVolume(w,head,dir,VOLUME_DIG_REACH);if(hit&&vlength(vsub(manualVolumeDigPlan(w,hit).center,a.position))<=VOLUME_DIG_REACH){direction=dir;break;}}
  assert.ok(direction);let snap;
  s=await connectVolumeLocalWorker({seed:7,raw:serializeVolumeMatch(m),onSnapshot:x=>snap=x,onResult(){}});
  const before=await s.saveAsync();assert.equal(before.volumeWorld.edits.length,0);s.send({type:'volume-mine',id:1,direction});
  for(let i=0;i<120&&!snap?.volumeRevision;i++)await new Promise(r=>setTimeout(r,50));
  const cached=JSON.parse(s.saveText());assert.ok(cached.volumeWorld.edits.length>0,'complete rock edits reached the main thread before changed snapshot');assert.ok(cached.players.local.bag.ore>before.players.local.bag.ore);
  s.setPaused(true);const confirmed=await s.saveTextAsync(),after=JSON.parse(confirmed);
  assert.ok(after.volumeWorld.edits.length>=cached.volumeWorld.edits.length);assert.deepEqual(JSON.parse(s.saveText()),after);
 }finally{s?.close();globalThis.Worker=original;}
});
