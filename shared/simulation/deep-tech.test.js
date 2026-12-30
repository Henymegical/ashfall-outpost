import {test} from 'node:test';
import assert from 'node:assert/strict';
import {unit,supply,tick} from './factory.js';
import {createBag} from './world.js';
import {createGear,upgradeGear} from './expedition-gear.js';
import {craft,depositResource,capacity} from './inventory.js';
import {revealBeaconCoverage} from '../../src/surface-survey-state.js';
import {surfaceLoot} from './surface-ecology.js';
import {caveCreatureMembrane} from './cave-creatures.js';

test('reactor accepts three actual conveyor inputs, respects power and outputs only finished matrices',()=>{
 const b1=unit('belt',32,0,0),b2=unit('belt',32,32,0),f=unit('fabricator',64,0,0),out=unit('belt',128,0,0),crate=unit('crate',160,0),units=[b1,b2,f,out,crate];
 b1.resonite=1;b2.membrane=1;supply(units,true);tick(units,900);assert.equal(f.resonite,1);assert.equal(f.membrane,1);
 b1.alloy=1;b2.membrane=1;tick(units,900);assert.equal(f.alloy,1);assert.equal(f.membrane,2);assert.equal(crate.matrix,0);
 tick(units,4000);assert.equal(f.elapsed,4000);supply(units,false);tick(units,10000);assert.equal(f.elapsed,4000);assert.equal(crate.matrix,0);
 supply(units,true);tick(units,4000);assert.equal(f.resonite,0);assert.equal(f.membrane,0);assert.equal(f.alloy,0);assert.equal(out.matrix,1);tick(units,900);assert.equal(crate.matrix,1);tick(units,16000);assert.equal(crate.matrix,1);
});
test('deep research gates tier II, and new beacon only reveals with real power',()=>{
 const bag=createBag();for(const key of ['resonite','membrane','matrix'])assert.equal(bag[key],0);
 const station=unit('workbench',0,0),gear=createGear({suit:1,cutter:1}),player={x:65,y:30,zone:'surface',gear,bag:{...bag,metal:30,alloy:30,crystal:30,fiber:30,resonite:10}};
 supply([station],true);const old={...player.bag};assert.equal(upgradeGear(station,player,'suit',{stage:'installed'}).error,'materials');assert.deepEqual(player.bag,old);
 player.bag.matrix=6;assert.equal(upgradeGear(station,player,'suit',{stage:'installed'}).moved,2);assert.equal(upgradeGear(station,player,'cutter',{stage:'installed'}).moved,2);assert.equal(player.bag.matrix,1);
 const stock={};assert.equal(craft('beacon',1,player.bag,stock),1);assert.equal(player.bag.matrix,0);const beacon=unit('beacon',512,512),map=new Set();assert.equal(revealBeaconCoverage(map,[beacon],80,70),0);supply([beacon],true);assert.ok(revealBeaconCoverage(map,[beacon],80,70)>120);assert.ok(map.size<300);assert.equal(revealBeaconCoverage(map,[beacon],80,70),0);
 assert.equal(surfaceLoot({kind:'glider',id:'frontier:6:0'}).membrane,1);assert.equal(surfaceLoot({kind:'roottrap',id:'x'}).membrane,1);assert.equal(caveCreatureMembrane({species:'spitter'}),1);
});
