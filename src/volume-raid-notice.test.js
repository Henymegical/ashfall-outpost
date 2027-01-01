import test from 'node:test';import assert from 'node:assert/strict';
import {volumeRaidDefenseStatus} from './volume-raid-notice.js';
test('raid warning reports real living powered defenses and the actual core, not a fictional coverage guarantee',()=>{
 const units=[{kind:'turret',hp:100,powered:true,enabled:true},{kind:'turret',hp:50,powered:false,enabled:true},{kind:'turret',hp:50,powered:true,enabled:false},{kind:'turret',hp:0,powered:true},{kind:'machine',hp:100,powered:true}];const r=volumeRaidDefenseStatus(units,144);assert.equal(r.ready,1);assert.equal(r.total,3);assert.equal(r.core,144);assert.equal(r.severity,'warning');assert.ok(r.text.includes('1/3'));assert.equal(volumeRaidDefenseStatus(units,40).severity,'critical');assert.equal(volumeRaidDefenseStatus([],150).text,'Турелей нет · ядро 150/150');assert.equal(volumeRaidDefenseStatus([units[0]],150).severity,'ready');
});

test('raid maintenance counts only powered supplied stations and real finite patch charges',()=>{
 const turret={kind:'turret',hp:100,powered:true,enabled:true};
 const repairs=[{kind:'repairbay',hp:100,volumeGrid:true,powered:true,stone:7,ore:1},{kind:'repairbay',hp:50,volumeGrid:true,powered:true,stone:2,ore:0},{kind:'repairbay',hp:100,volumeGrid:true,powered:false,stone:8,ore:3}];
 const r=volumeRaidDefenseStatus([turret,...repairs],150);assert.equal(r.supplied,1);assert.equal(r.repairTotal,3);assert.equal(r.patches,3);assert.equal(r.severity,'warning');assert.ok(r.text.includes('1/3'));
});
