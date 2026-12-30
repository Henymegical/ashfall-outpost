import test from 'node:test';
import assert from 'node:assert/strict';
import {createFogPreference} from './fog-settings.js';
test('fog preference updates live zones and is persisted without changing game state',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 const f=createFogPreference(storage),events=[],off=f.subscribe(v=>events.push(v));
 assert.equal(f.enabled,true);f.set(false);f.set(false);assert.deepEqual(events,[true,false]);
 assert.equal(createFogPreference(storage).enabled,false);off();f.set(true);assert.deepEqual(events,[true,false]);
 assert.equal(createFogPreference(storage,'off').enabled,false);
});
