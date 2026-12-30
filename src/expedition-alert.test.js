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
 assert.match(preparationHint([{kind:'machine',enabled:true},{kind:'turret',powered:true}]),/Бур/);assert.match(preparationHint([{kind:'machine',enabled:true},{kind:'turret',powered:true},{kind:'drill',powered:true}]),/плавильню/);
});

import {defenseTelemetry} from './expedition-alert.js';
test('radio identifies disabled and failing defenses while the core still has health',()=>{
 const t={kind:'turret',powered:false,hp:28,maxHp:100};
 assert.deepEqual(defenseTelemetry({first:t,second:{kind:'relay'}}),{total:1,active:0,critical:1});
 assert.match(baseRadio({phase:'prepare',coreHealth:150,defenses:defenseTelemetry([t])}),/без питания/);
 assert.match(baseRadio({phase:'prepare',coreHealth:150,defenses:defenseTelemetry([{...t,powered:true}])}),/ремонта/);
 assert.match(baseRadio({phase:'wave',coreHealth:150,defenses:defenseTelemetry([])}),/Нет активных турелей/);
});
