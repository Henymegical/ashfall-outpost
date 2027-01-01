import test from 'node:test';import assert from 'node:assert/strict';
import {CAVE_NOTE_LIMIT,caveNoteWrite,caveNoteRemove,caveNotesNearby,restoreCaveNotes} from './volume-cave-notebook.js';
test('personal notes are immutable, typed and only replace a nearby mark on the same radial floor',()=>{
 const p=[0,0,2900],a=caveNoteWrite([],p,'fork');assert.equal(a.status,'added');p[0]=100;assert.deepEqual(a.notes[0].position,[0,0,2900]);
 const b=caveNoteWrite(a.notes,[8,0,2900],'ore');assert.equal(b.status,'updated');assert.equal(b.notes.length,1);assert.equal(a.notes[0].kind,'fork');
 const c=caveNoteWrite(b.notes,[8,0,2882],'danger');assert.equal(c.notes.length,2,'stacked galleries deserve distinct notes');
 assert.equal(caveNoteWrite(c.notes,[0,0,2900],'fake').status,'invalid');
 assert.equal(caveNoteRemove(c.notes,[8,0,2882]).notes[0].kind,'ore');assert.equal(caveNoteRemove(c.notes,[400,0,2900]).status,'missing');
});
test('historical notes are clipped to the local depth band and range, never projected as a route',()=>{
 const marks=restoreCaveNotes([{kind:'ore',position:[50,0,2900]},{kind:'fork',position:[0,0,2800]},{kind:'camp',position:[700,0,2900]},{kind:'danger',position:[15,0,2903]}]);
 const local=caveNotesNearby(marks,[0,0,2900]);assert.equal(local.length,2);assert.equal(local[0].kind,'danger');assert.ok(local[0].distance<20);assert.equal(local[1].kind,'ore');assert.ok(!('path' in local[0]));
});
test('old saves, unknown types, invalid coordinates and oversized future lists are safe',()=>{
 const p=[0,0,2900];assert.deepEqual(restoreCaveNotes(undefined),[]);
 const notes=Array.from({length:60},(_,i)=>({kind:'fork',position:[i*30,0,2900]}));assert.equal(restoreCaveNotes(notes).length,CAVE_NOTE_LIMIT);
 assert.equal(caveNoteWrite(restoreCaveNotes(notes),[0,100,2900],'camp').status,'full');
 assert.deepEqual(restoreCaveNotes([{kind:'__proto__',position:p},{kind:'ore',position:[0,0,NaN]},{kind:'ore',position:p},{kind:'camp',position:p}]),[{kind:'ore',position:p}]);
});
