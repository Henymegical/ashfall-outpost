import test from 'node:test';import assert from 'node:assert/strict';import {volumeRaidReturn} from './volume-raid-return.js';
test('core-centered attacks warn distant surface players earlier than nearby players',()=>{
 const focus={remote:false,position:[0,0,3072]};
 const near=volumeRaidReturn({focus,position:[50,0,3072]}),far=volumeRaidReturn({focus,position:[1800,0,2450]});
 assert.ok(far.window>near.window&&far.distance>1700);assert.equal(near.cave,false);
 assert.equal(volumeRaidReturn({focus:{...focus,remote:true},position:[1800,0,2450]}).window,far.window);
});
test('closed or unknown cave journal never pretends that straight distance is a walkable path',()=>{
 const focus={position:[0,0,3072]},position=[0,0,2740],unknown=volumeRaidReturn({focus,position,depth:330});
 assert.equal(unknown.distance,null);assert.ok(unknown.window>=90);assert.match(unknown.label,/не записан/);
 const short=volumeRaidReturn({focus,position,depth:330,trail:{known:true,surface:[100,0,3072],length:700}});
 const long=volumeRaidReturn({focus,position,depth:330,trail:{known:true,surface:[100,0,3072],length:2500}});
 assert.ok(long.window>short.window);assert.ok(long.distance>2500);assert.match(long.label,/журналу/);
});
