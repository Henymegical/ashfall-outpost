import test from 'node:test';import assert from 'node:assert/strict';
import {createPlanetVolume,volumeIceDistrict,vscale,vnorm,vsub,vdot} from '../shared/simulation/planet-volume.js';
import {volumeWaterBearing,volumeFieldReadiness,volumeFirstEntranceBearing,volumeLeadAvailable} from './volume-water-navigation.js';
test('field lead shows spherical distance and screen-relative direction, never a fake distance from atlas',()=>{
 const w=createPlanetVolume(7),site=volumeIceDistrict(w),position=[0,0,w.radius],forward=vnorm([site.radial[0],site.radial[1],0]),right=[forward[1],-forward[0],0];const a=volumeWaterBearing(w,position,{right,up:forward}),b=volumeWaterBearing(w,position,{right:forward,up:right});assert.ok(Math.abs(a.distance-site.distance)<.0001);assert.ok(Math.abs(a.angle)<.0001);assert.ok(Math.abs(b.angle-90)<.0001);assert.equal(volumeWaterBearing(w,site.center,{right,up:forward}).near,true);
});

test('field readiness reports actual personal supplies and base risk, never blocks the lead',()=>{
 const empty=volumeFieldReadiness({health:83,medgel:0,core:150});assert.equal(empty.severity,'warning');assert.ok(empty.text.includes('медгель 0'));
 const ready=volumeFieldReadiness({health:100,medgel:3,core:150});assert.equal(ready.severity,'ready');assert.ok(ready.text.includes('медгель 3'));
 assert.equal(volumeFieldReadiness({health:90,medgel:3,core:65}).severity,'critical');
 assert.equal(volumeFieldReadiness({health:90,medgel:3,core:150,phase:'wave'}).severity,'critical');
 assert.equal(volumeFieldReadiness({health:35,medgel:2,core:150}).severity,'critical');
});

test('starter bearing is the physical approach rather than a marker inside the hole; no industrial gate or medical-kit requirement',()=>{
 const w=createPlanetVolume(151),mouth=w.entrances[0],position=[0,0,w.radius],forward=vnorm([mouth.approach[0],mouth.approach[1],0]),right=[forward[1],-forward[0],0];
 const start=volumeFirstEntranceBearing(w,position,{right,up:forward});assert.ok(start.distance>100);assert.ok(Math.abs(start.angle)<.00001);assert.equal(volumeFirstEntranceBearing(w,mouth.approach,{right,up:forward}).near,true);
 assert.equal(volumeLeadAvailable('entrance',{}),true);assert.equal(volumeLeadAvailable('water',{}),false);assert.equal(volumeLeadAvailable('deep',{}),false);assert.equal(volumeFieldReadiness({health:100,medgel:0,requiresMedicalKit:false}).severity,'ready');
});
import {volumeStockLeadTarget,volumeSiteBearing} from './volume-water-navigation.js';
import {volumeUnitCenter} from '../shared/simulation/volume-grid.js';
test('warehouse bearing tracks actual stock and never points at a destroyed/emptied or wrong-kind unit',()=>{
 const w=createPlanetVolume(117167442),p={id:'actual',kind:'crate',volumeGrid:true,x:3296,y:3008,w:64,h:32,hp:100,iron:7},target=volumeStockLeadTarget([p],'actual','iron');assert.equal(target.quantity,7);assert.equal(volumeSiteBearing(w,volumeUnitCenter(w,p),{right:[1,0,0],up:[0,1,0]},target).near,true);p.iron=0;assert.equal(volumeStockLeadTarget([p],'actual','iron'),null);p.iron=9;p.hp=0;assert.equal(volumeStockLeadTarget([p],'actual','iron'),null);p.hp=100;p.kind='furnace';assert.equal(volumeStockLeadTarget([p],'actual','iron'),null);
});
