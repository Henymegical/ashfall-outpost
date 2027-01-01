import test from 'node:test';
import assert from 'node:assert/strict';
import {restoreHabitatRecovery,scheduleHabitatRecovery,advanceHabitatRecovery,HABITAT_RECOVERY_MS,habitatGenerationId,canonicalHabitatId} from './volume-habitat-recovery.js';
const home=[0,0,3072],surface={id:'surface:pz:4:8:0',kind:'grazer',home,cave:false},cave={id:'cave:branch:1',kind:'runner',home,cave:true};
test('ordinary habitats recover away from players and industry but not while occupied or disturbed',()=>{
 const r=new Map(),k=new Set([surface.id,cave.id]);assert.ok(scheduleHabitatRecovery(r,surface));assert.ok(scheduleHabitatRecovery(r,cave));assert.equal(scheduleHabitatRecovery(r,{...cave,id:'cave:rare',kind:'warden'}),false);assert.equal(scheduleHabitatRecovery(r,{...surface,raid:true}),false);
 advanceHabitatRecovery(r,k,5000,[home],[],null,()=>true);assert.equal(r.get(surface.id).remaining,HABITAT_RECOVERY_MS);
 advanceHabitatRecovery(r,k,5000,[],[{position:home}],{position:home},()=>true);assert.equal(r.get(surface.id).remaining,HABITAT_RECOVERY_MS);assert.equal(r.get(cave.id).remaining,HABITAT_RECOVERY_MS*2);
 advanceHabitatRecovery(r,k,HABITAT_RECOVERY_MS/2,[],[],null);assert.equal(r.get(surface.id).remaining,HABITAT_RECOVERY_MS);advanceHabitatRecovery(r,k,HABITAT_RECOVERY_MS/2,[],[],null,()=>true);const restored=restoreHabitatRecovery(JSON.parse(JSON.stringify([...r.values()])),k);
 assert.equal(restored.get(surface.id).remaining,HABITAT_RECOVERY_MS/2);
 assert.deepEqual(advanceHabitatRecovery(restored,k,HABITAT_RECOVERY_MS/2,[],[],null,()=>true),[{id:surface.id,habitat:surface.id}]);assert.ok(k.has(surface.id)&&k.has(cave.id));assert.notEqual(habitatGenerationId(surface.id,1),surface.id);assert.equal(canonicalHabitatId(habitatGenerationId(surface.id,1)),surface.id);
 assert.deepEqual(advanceHabitatRecovery(restored,k,HABITAT_RECOVERY_MS,[],[],null,()=>true),[{id:cave.id,habitat:cave.id}]);
});
