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

import {createPlanetVolume} from '../shared/simulation/planet-volume.js';
import {volumeUnitCenter} from '../shared/simulation/volume-grid.js';
test('remote district warning distinguishes healthy core network from actual nearby coverage and supplies',()=>{
 const world=createPlanetVolume(151),site={kind:'furnace',x:3584,y:3008,w:64,h:32,hp:100,volumeGrid:true};
 const focus={remote:true,position:volumeUnitCenter(world,site)};
 const turret={kind:'turret',x:2880,y:3008,w:32,h:32,hp:100,volumeGrid:true,powered:true};
 const near={...turret,x:3520},repair={...near,kind:'repairbay',x:3488,stone:2};
 const distant=volumeRaidDefenseStatus([turret],150,focus,world);
 assert.equal(distant.ready,1);assert.equal(distant.local.ready,0);assert.equal(distant.severity,'critical');assert.match(distant.text,/Нет местной защиты/);
 const unsupplied=volumeRaidDefenseStatus([turret,near,repair],150,focus,world);
 assert.equal(unsupplied.local.ready,1);assert.equal(unsupplied.local.supplied,0);assert.equal(unsupplied.severity,'warning');
 const fed=volumeRaidDefenseStatus([turret,near,{...repair,stone:3}],150,focus,world);
 assert.equal(fed.local.supplied,1);assert.equal(fed.severity,'ready');
});
test('even a core-centered raid warns about outlying industrial machinery lacking local services',()=>{
 const world=createPlanetVolume(151),site={kind:'freight',x:3584,y:3008,w:64,h:64,hp:100,volumeGrid:true};
 const turret={kind:'turret',x:2880,y:3008,w:32,h:32,hp:100,volumeGrid:true,powered:true};
 const r=volumeRaidDefenseStatus([turret,site],150,{remote:false,position:volumeUnitCenter(world,turret)},world);
 assert.deepEqual(r.exposed,{total:1,unguarded:1,unserviced:1});assert.equal(r.severity,'warning');assert.match(r.text,/вне радиуса турелей 1\/1/);
});
test('the actual damaged logistics warn even if the core is intact and turrets powered',()=>{
 const r=volumeRaidDefenseStatus([{kind:'turret',hp:100,powered:true},{kind:'belt',hp:28,maxHp:100},{kind:'crate',hp:80,maxHp:100}],150);
 assert.equal(r.severity,'critical');assert.match(r.text,/Повреждено установок: 2 · минимум 28%/);
});
