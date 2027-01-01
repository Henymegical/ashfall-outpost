import test from 'node:test';import assert from 'node:assert/strict';import {volumeEcologyReadout} from './volume-ecology-status.js';
test('ecological readout reflects real projected pressure, warns above threshold and defers to active raid display',()=>{
 assert.equal(volumeEcologyReadout({state:'rising',exposure:84}).warning,true);
 assert.equal(volumeEcologyReadout({state:'falling',exposure:84}).warning,false);
 assert.equal(volumeEcologyReadout({state:'quiet',exposure:0}).text,'Эконагрузка 0% · тихо');
 assert.equal(volumeEcologyReadout({state:'raid',exposure:100}),null);
 assert.equal(volumeEcologyReadout(null),null);
});
test('power-panel guidance explains actual causes and approximate quiet recovery, not a promise of safety',async()=>{
 const {volumeEcologyDetails}=await import('./volume-ecology-status.js');
 assert.match(volumeEcologyDetails({state:'falling',calmSeconds:143}),/2:23/);
 assert.match(volumeEcologyDetails({state:'rising',haulActive:true,activity:1.2,noise:9}),/шахтная линия/);
 assert.match(volumeEcologyDetails({state:'quiet'}),/Местная фауна/);
 assert.equal(volumeEcologyDetails({state:'raid'}),'');
});
