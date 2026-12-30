import {test} from 'node:test';import assert from 'node:assert/strict';import {surfacePropChanges} from './surface-prop-stream.js';
test('far static art streams around explorer without removing collision/resource data or reviving mined objects',()=>{
 const original={kind:'rock',x:200,y:200,w:32,h:32,hp:3},near={kind:'rock',x:14010,y:12900,w:32,h:32,hp:3},destroyed={kind:'tree',x:14040,y:12900,w:32,h:32,hp:0},old={kind:'rock',x:5500,y:5000,w:32,h:32,hp:3,view:{scene:true}},ore={kind:'deposit',x:14050,y:12900,w:32,h:32,reserve:0};
 const props=[original,near,destroyed,old,ore],result=surfacePropChanges(props,{x:14000,y:12900},1800);
 assert.deepEqual(result.load,[near,ore]);assert.deepEqual(result.unload,[old]);assert.equal(props.length,5);assert.equal(destroyed.hp,0);assert.equal(ore.reserve,0);
});
