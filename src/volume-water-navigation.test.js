import test from 'node:test';import assert from 'node:assert/strict';
import {createPlanetVolume,volumeIceDistrict,vscale,vnorm,vsub,vdot} from '../shared/simulation/planet-volume.js';
import {volumeWaterBearing} from './volume-water-navigation.js';
test('field lead shows spherical distance and screen-relative direction, never a fake distance from atlas',()=>{
 const w=createPlanetVolume(7),site=volumeIceDistrict(w),position=[0,0,w.radius],forward=vnorm([site.radial[0],site.radial[1],0]),right=[forward[1],-forward[0],0];const a=volumeWaterBearing(w,position,{right,up:forward}),b=volumeWaterBearing(w,position,{right:forward,up:right});assert.ok(Math.abs(a.distance-site.distance)<.0001);assert.ok(Math.abs(a.angle)<.0001);assert.ok(Math.abs(b.angle-90)<.0001);assert.equal(volumeWaterBearing(w,site.center,{right,up:forward}).near,true);
});
