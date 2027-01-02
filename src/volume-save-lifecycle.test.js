import test from 'node:test';
import assert from 'node:assert/strict';
import {createVolumeSaveLifecycle} from './volume-save-lifecycle.js';
const storage=()=>{const map=new Map();return {setItem:(k,v)=>map.set(k,v),getItem:k=>map.get(k)??null,removeItem:k=>map.delete(k)};};
test('restart retires the old seed writer and a late worker response without touching another seed',async()=>{
 const store=storage(),key='ashfall.volume.v2.7',other='ashfall.volume.v2.8',lost={phase:'lost',coreHealth:0};store.setItem(other,'different seed');let resolve;
 const s={save:()=>lost,saveAsync:()=>new Promise(r=>resolve=r)},page=createVolumeSaveLifecycle(()=>store,key,()=>s);
 assert.equal(page.save(),true);assert.equal(JSON.parse(store.getItem(key)).coreHealth,0);const inFlight=page.saveAsync();assert.equal(page.discard(),true);assert.equal(page.save(),false);resolve(lost);assert.equal(await inFlight,false);assert.equal(store.getItem(key),null);assert.equal(store.getItem(other),'different seed');
 const fresh=createVolumeSaveLifecycle(()=>store,key,()=>({save:()=>({phase:'prepare',coreHealth:150})}));assert.equal(fresh.save(),true);assert.equal(JSON.parse(store.getItem(key)).coreHealth,150);assert.equal(page.save(),false);
});
test('empty or unavailable worker cache does not overwrite the last successful save',()=>{
 const store=storage(),key='seed';store.setItem(key,'last good save');const page=createVolumeSaveLifecycle(()=>store,key,()=>({save:()=>null}));assert.equal(page.save(),false);assert.equal(store.getItem(key),'last good save');
});

test('worker JSON text passes to storage unchanged and late text is retired on reset',async()=>{
 const store=storage(),key='seed',old='{"bag":{"stone":3},"edits":[]}',next='{"bag":{"stone":2},"edits":[1]}';let resolve;
 const session={save(){throw Error('must not deserialize and reserialize worker save');},saveText:()=>old,saveTextAsync:()=>new Promise(r=>resolve=r)},page=createVolumeSaveLifecycle(()=>store,key,()=>session);
 assert.ok(page.save());assert.equal(store.getItem(key),old);
 const pending=page.saveAsync();resolve(next);assert.equal(await pending,true);assert.equal(store.getItem(key),next);
 const late=page.saveAsync();assert.equal(page.discard(),true);resolve(old);assert.equal(await late,false);assert.equal(store.getItem(key),null);
});
