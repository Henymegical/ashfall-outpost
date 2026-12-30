import {test} from 'node:test';
import assert from 'node:assert/strict';
import {baseRadio,raidCountdown,preparationHint} from './expedition-alert.js';
test('radio warns only early enough to decide, prioritizes active attack and loss',()=>{
 assert.equal(baseRadio({phase:'prepare',coreHealth:150,nextWaveIn:35000}),'');
 assert.match(baseRadio({phase:'prepare',coreHealth:150,nextWaveIn:20001}),/0:21/);
 assert.match(baseRadio({phase:'wave',coreHealth:115}),/115\/150/);
 assert.match(baseRadio({phase:'lost',coreHealth:0}),/разрушено/);
 assert.equal(raidCountdown(Infinity),'');
 assert.match(preparationHint([]),/генератор/);assert.match(preparationHint([{kind:'machine',enabled:true}]),/турель/);
 assert.match(preparationHint([{kind:'machine',enabled:true},{kind:'turret',powered:true}]),/1/);
});
