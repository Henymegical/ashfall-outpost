import test from 'node:test';import assert from 'node:assert/strict';import {volumeEcologyReadout} from './volume-ecology-status.js';
test('ecological readout reflects real projected pressure, warns above threshold and defers to active raid display',()=>{
 assert.equal(volumeEcologyReadout({state:'rising',exposure:84}).warning,true);
 assert.equal(volumeEcologyReadout({state:'falling',exposure:84}).warning,false);
 assert.equal(volumeEcologyReadout({state:'quiet',exposure:0}).text,'Эконагрузка 0% · тихо');
 assert.equal(volumeEcologyReadout({state:'raid',exposure:100}),null);
 assert.equal(volumeEcologyReadout(null),null);
});
