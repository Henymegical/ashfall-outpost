import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createVolumeSolarPreview,solarPreviewLabel,solarElevationLabel} from './volume-solar-preview.js';
import {VOLUME_SOLAR_PERIOD_MS,volumeStarDirection} from '../shared/simulation/volume-star-light.js';
test('visual clock follows authoritative phase by default and reset restores sync',()=>{
 const s=createVolumeSolarPreview();assert.equal(s.advance(40000,100),40000);assert.ok(s.synchronized);s.seek(.5);assert.equal(s.clock,VOLUME_SOLAR_PERIOD_MS/2);assert.equal(s.synchronized,false);assert.equal(s.advance(40000,200),VOLUME_SOLAR_PERIOD_MS/2+200);s.reset(47000);assert.equal(s.clock,47000);assert.equal(s.rate,1);assert.ok(s.synchronized);
});
test('preview rate pause, acceleration, wrap and clamping do not change the supplied server clock',()=>{
 const s=createVolumeSolarPreview(),server=12345;s.advance(server);s.setRate(0);assert.equal(s.advance(server+500,500),server);s.setRate(8);assert.equal(s.advance(server+500,250),server+2000);s.seek(.9999);assert.ok(s.advance(server,500)<4000);s.setRate(100);assert.equal(s.rate,8);s.setRate(-1);assert.equal(s.rate,0);assert.equal(solarPreviewLabel(0),'00:00');assert.equal(solarPreviewLabel(VOLUME_SOLAR_PERIOD_MS/2),'12:00');assert.match(solarElevationLabel(0,[0,0,3072]),/°$/);
});
