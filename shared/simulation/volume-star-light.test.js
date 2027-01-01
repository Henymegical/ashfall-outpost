import test from 'node:test';import assert from 'node:assert/strict';
import {volumeStarDirection,volumeCelestialDirection,volumeStarIllumination,volumeStarObjectTint,solarClock,VOLUME_SOLAR_PERIOD_MS} from './volume-star-light.js';
import {createMatch,stepMatch} from './match.js';import {serializeVolumeMatch} from './volume-match.js';import {projectMatch} from '../protocol/match-state.js';import {vnorm,vdot,vlength,vscale} from './planet-volume.js';
test('world star unit direction, opposing hemispheres and day cycle',()=>{
 const s=volumeStarDirection(0),later=volumeStarDirection(VOLUME_SOLAR_PERIOD_MS/2);assert.ok(Math.abs(vlength(s)-1)<1e-10);assert.ok(vdot(s,later)<0);assert.deepEqual(volumeStarDirection(VOLUME_SOLAR_PERIOD_MS),s);
 assert.equal(volumeStarIllumination(s,s).day,1);const night=volumeStarIllumination(vscale(s,-1),s);assert.equal(night.day,0);assert.equal(night.direct,0);
 const twilight=volumeStarIllumination(vnorm([s[2],0,-s[0]]),s);assert.ok(twilight.day>0&&twilight.day<1);assert.deepEqual(volumeStarObjectTint(vscale(s,-1),s,1),[1,1,1]);
});
test('solar clock advances only simulation, survives restore and appears in protocol',()=>{
 const m=createMatch(0,7);assert.equal(m.solarClock,0);stepMatch(m,150);assert.equal(m.solarClock,150);const raw=serializeVolumeMatch(m),copy=createMatch(0,7,{raw});assert.equal(copy.solarClock,150);assert.equal(projectMatch(copy).solarClock,100);copy.phase='lost';stepMatch(copy,500);assert.equal(copy.solarClock,150);assert.equal(solarClock(-1),VOLUME_SOLAR_PERIOD_MS-1);assert.equal(solarClock(Infinity),0);
});

test('distant starfield rotates with the same authoritative world phase, not the camera',()=>{const initial=volumeStarDirection(0);for(const t of [12300,180000,420000,1000000]){const inertial=volumeCelestialDirection(volumeStarDirection(t),t);assert.ok(inertial.every((n,i)=>Math.abs(n-initial[i])<1e-10));}});
