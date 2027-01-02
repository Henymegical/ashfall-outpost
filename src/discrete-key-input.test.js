import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDiscreteKeyGate} from './discrete-key-input.js';
test('one physical discrete key action even when the engine replays the native event',()=>{
 const accept=createDiscreteKeyGate(),a={type:'keydown',repeat:false,code:'KeyR'},b={...a};assert.equal(accept(a),true);assert.equal(accept(a),false);assert.equal(accept({type:'keyup',repeat:false,code:'KeyR'}),false);assert.equal(accept({...a,repeat:true}),false);assert.equal(accept(b),true);assert.equal(accept(b),false);
});
test('keyup gates stop actions independently, without blocking fresh presses',()=>{const accept=createDiscreteKeyGate('keyup'),event={type:'keyup',repeat:false,code:'KeyF'};assert.equal(accept(event),true);assert.equal(accept(event),false);assert.equal(accept({...event}),true);});
