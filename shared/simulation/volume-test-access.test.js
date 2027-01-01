import test from 'node:test';import assert from 'node:assert/strict';
import {createMatch,addPlayer,applyCommand} from './match.js';
import {serializeVolumeMatch} from './volume-match.js';
import {volumeHaulUnlocked} from './volume-haul-match.js';
import {volumeFeederUnlocked,volumeHeadUnlocked} from './volume-programme.js';
import {volumeBuildAvailable} from './factory.js';
import {parseCommand} from '../protocol/index.js';
test('local test-only access issues a one-time kit without fake evidence; raw flags cannot unlock campaign or network',()=>{
 const normal=createMatch(0,7,{volume:true}),a=addPlayer(normal,'local');a.stock.feeder=0;a.stock.freight=0;a.stock.drill=0;a.stock.assembler=0;a.stock.medbay=0;const raw=serializeVolumeMatch(normal);raw.research.volume.testAccess=true;
 const ordinary=createMatch(0,7,{volume:true,raw}),b=addPlayer(ordinary,'local');assert.equal(volumeBuildAvailable('feeder',ordinary.research.volume),false);assert.equal(volumeHaulUnlocked(ordinary.research.volume),false);assert.equal(volumeHeadUnlocked(ordinary.research.volume),false);assert.equal(b.stock.feeder,0);assert.equal(b.stock.assembler,0);assert.equal(b.stock.medbay,0);assert.equal(volumeBuildAvailable('medbay',ordinary.research.volume),false);assert.equal(volumeBuildAvailable('assembler',ordinary.research.volume),false);
 const trial=createMatch(0,7,{volume:true,raw,volumeTestAccess:true}),p=addPlayer(trial,'local');assert.equal(p.stock.feeder,5);assert.equal(p.stock.freight,5);assert.equal(p.stock.drill,5);assert.equal(p.stock.assembler,5);assert.equal(p.stock.medbay,5);assert.equal(volumeBuildAvailable('medbay',trial.research.volume),true);assert.ok(volumeFeederUnlocked(trial.research.volume)&&volumeHaulUnlocked(trial.research.volume)&&volumeHeadUnlocked(trial.research.volume));assert.equal(trial.research.volume.autoIronDelivered,0);assert.equal(trial.research.volume.haulMaterialDelivered,0);assert.equal(volumeBuildAvailable('assembler',trial.research.volume),true);assert.equal(trial.powerOverride,false);
 const r=applyCommand(trial,p,parseCommand({type:'build',id:1,kind:'feeder',x:3136,y:3040,dir:0,portLane:0}));assert.equal(r.error,null);assert.equal(p.stock.feeder,4);const saved=serializeVolumeMatch(trial),again=createMatch(0,7,{volume:true,raw:saved,volumeTestAccess:true}),q=addPlayer(again,'local');assert.equal(q.stock.feeder,4);assert.ok(again.research.volume.testAccess);assert.equal(createMatch(0,7,{volume:true,raw:saved}).research.volume.testAccess,undefined);
});
