import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createVolumeSolarPreview,solarPreviewMinute,solarPreviewLabel,solarElevationLabel,solarLocalTimeLabel} from './volume-solar-preview.js';
import {VOLUME_SOLAR_PERIOD_MS,volumeStarDirection} from '../shared/simulation/volume-star-light.js';
test('visual clock follows authoritative phase by default and reset restores sync',()=>{
 const s=createVolumeSolarPreview();assert.equal(s.advance(40000,100),40000);assert.ok(s.synchronized);s.seek(.5);assert.equal(s.clock,VOLUME_SOLAR_PERIOD_MS/2);assert.equal(s.synchronized,false);assert.equal(s.advance(40000,200),VOLUME_SOLAR_PERIOD_MS/2+200);s.reset(47000);assert.equal(s.clock,47000);assert.equal(s.rate,1);assert.ok(s.synchronized);
});
test('preview rate pause, acceleration, wrap and clamping do not change the supplied server clock',()=>{
 const s=createVolumeSolarPreview(),server=12345;s.advance(server);s.setRate(0);assert.equal(s.advance(server+500,500),server);s.setRate(8);assert.equal(s.advance(server+500,250),server+2000);s.seek(.9999);assert.ok(s.advance(server,500)<4000);s.setRate(100);assert.equal(s.rate,8);s.setRate(-1);assert.equal(s.rate,0);assert.equal(solarPreviewLabel(0),'00:00');assert.equal(solarPreviewLabel(VOLUME_SOLAR_PERIOD_MS/2),'12:00');assert.match(solarElevationLabel(0,[0,0,3072]),/°$/);
});

test('all 1440 slider positions keep the exact minute and label without rounding backwards',()=>{
 const s=createVolumeSolarPreview(),perMinute=VOLUME_SOLAR_PERIOD_MS/1440;for(let i=0;i<1440;i++){const expected=String(Math.floor(i/60)).padStart(2,'0')+':'+String(i%60).padStart(2,'0');assert.equal(solarPreviewMinute(s.seek(i/1440)),i);assert.equal(solarPreviewLabel(s.clock),expected);assert.equal(solarPreviewLabel((i+1)*perMinute-1),expected);}assert.equal(solarPreviewMinute(VOLUME_SOLAR_PERIOD_MS),0);assert.equal(solarPreviewLabel(-1),'23:59');
});
test('pause restores the actual preview speed and reset restores synchronized 1x',()=>{
 const s=createVolumeSolarPreview();s.advance(1000);s.setRate(3.75);assert.equal(s.togglePause(),0);assert.equal(s.advance(40000,500),1000);assert.equal(s.togglePause(),3.75);assert.equal(s.advance(40000,400),2500);s.reset(3000);assert.equal(s.togglePause(),0);assert.equal(s.togglePause(),1);
});

 test('local time label varies with longitude while global phase remains unchanged',()=>{
 const star=volumeStarDirection(0),p=[star[0],0,star[2]];assert.equal(solarPreviewLabel(0),'00:00');assert.equal(solarLocalTimeLabel(0,p),'12:00');assert.equal(solarLocalTimeLabel(0,p.map(n=>-n)),'00:00');assert.equal(solarLocalTimeLabel(0,[0,1,0]),'полюс');
});
