import test from 'node:test';import assert from 'node:assert/strict';
import {caveSectionPreparing,caveSectionLocalFallback} from './volume-section-readiness.js';
test('only a deep fully opening cut needs readiness; ordinary surface, entrance and actual cap do not',()=>{
 assert.equal(caveSectionPreparing(1,241,null),true);assert.equal(caveSectionPreparing(1,241,null,true),false,'computed fallback is not still loading');assert.equal(caveSectionPreparing(.6,241,null),false);assert.equal(caveSectionPreparing(1,24,null),false);assert.equal(caveSectionPreparing(1,241,{mask:new Uint8Array(4)}),false);
});
test('pending section permits only nearby loaded actual line-of-sight actors, not remote floating art',()=>{
 const actor=[0,0,2900],p=[50,0,2900],ok={loaded:()=>true,visible:()=>true};assert.equal(caveSectionLocalFallback(p,actor,ok),true);assert.equal(caveSectionLocalFallback([130,0,2900],actor,ok),false);assert.equal(caveSectionLocalFallback(p,actor,{...ok,loaded:()=>false}),false);assert.equal(caveSectionLocalFallback(p,actor,{...ok,visible:()=>false}),false);
});
