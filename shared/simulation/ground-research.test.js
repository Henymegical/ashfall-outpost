import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGroundResearch,recordResearch,recordFreightArrival,recordReserveUse,researchRequirements,researchReady} from './ground-research.js';
import {unit,supply} from './factory.js';
test('ground qualifications cannot be fabricated by construction alone; verifiable witnesses are bounded and persist',()=>{
 const research=createGroundResearch(),furnace=unit('furnace',64,0),synth=unit('synth',128,0),units=[furnace,synth];
 supply(units,true);
 assert.equal(researchReady(0,research,units),false);
 recordResearch(research,'metal',4);recordResearch(research,'alloy',2);
 assert.equal(researchReady(0,research,units),true);
 synth.enabled=false;supply(units,true);assert.equal(researchReady(0,research,units),false);
 const restored=createGroundResearch(JSON.parse(JSON.stringify(research)));
 assert.deepEqual(restored,research);recordResearch(restored,'metal',1e6);assert.equal(restored.metal,12);
 recordResearch(restored,'__proto__',1);assert.deepEqual(Object.keys(restored),Object.keys(research));
 assert.equal(createGroundResearch({cell:-3,iron:Infinity,copper:NaN}).cell,0);
 assert.equal(createGroundResearch({cell:-3,iron:Infinity,copper:NaN}).iron,0);
});
test('freight research distinguishes actual depth and automated delivery, reserve witnesses count whole real seconds',()=>{
 const r=createGroundResearch();
 for(let i=0;i<159;i++)recordReserveUse(r,50);assert.equal(r.reserveSeconds,7);recordReserveUse(r,50);assert.equal(r.reserveSeconds,8);
 recordFreightArrival(r,1,7,true);recordFreightArrival(r,4,4,false);
 assert.equal(r.freightDepth,4);assert.equal(r.freight,11);assert.equal(r.autoFreight,7);assert.equal(r.deepAuto,0);
 recordFreightArrival(r,8,2,true);assert.equal(r.deepAuto,2);assert.equal(r.freightDepth,8);
 recordFreightArrival(r,2,2,false);assert.equal(r.freightDepth,8);
 assert.equal(researchRequirements(7,r,[]).find(q=>q.label.includes('Автоматически')).value,2);
});
import {tick,advanceEnergy} from './factory.js';
import {assembleRocketModule} from './base-services.js';
import {loadFreight,freightDuration,caveFreightSite} from './freight.js';
import {surveyCave} from './cave-layout.js';
import {createMatch,addPlayer,applyCommand,stepMatch} from './match.js';
test('real furnace → synth → warehouse and battery discharge qualify stages; stock and idle machines never do',()=>{
 const r=createGroundResearch(),core=unit('relay',0,128),generator=unit('machine',128,128),
   battery=unit('battery',192,128),furnace=unit('furnace',64,0,0),synth=unit('synth',128,0,0),crate=unit('crate',192,0);
 const units=[core,generator,battery,furnace,synth,crate],bag={alloy:6,metal:8,crystal:6};
 furnace.ore=4;synth.crystal=2;supply(units);
 assert.equal(assembleRocketModule(0,{stage:'open'},bag,{research:r,units}).error,'research-incomplete');
 assert.deepEqual(bag,{alloy:6,metal:8,crystal:6});
 for(let t=0;t<22000;t+=50){advanceEnergy(units,50,false,r);tick(units,50,[],null,[],r);}
 assert.equal(r.metal,4);assert.equal(r.alloy,2);assert.equal(r.exported,6);assert.equal(crate.alloy,2);
 assert.equal(assembleRocketModule(0,{stage:'open'},bag,{research:r,units}).moved,1);
 assert.equal(r.reserveSeconds,0);generator.enabled=false;
 for(let t=0;t<8000;t+=50){advanceEnergy(units,50,false,r);tick(units,50,[],null,[],r);}
 assert.equal(r.reserveSeconds,8);assert.equal(researchReady(1,r,units),false,'generator must be restored');
 generator.enabled=true;advanceEnergy(units,50,false,r);
 assert.equal(researchReady(1,r,units),true);assert.equal(assembleRocketModule(1,{stage:'open'},bag,{research:r,units}).moved,1);
 const before=r.reserveSeconds;generator.enabled=false;advanceEnergy(units,10000,true,r);assert.equal(r.reserveSeconds,before);
});
test('freight research begins on actual arrival, not cargo loading or a paused timer',()=>{
 const r=createGroundResearch(),lift=unit('freight',0,0,0),layout=surveyCave(4,10000),site=caveFreightSite(layout);
 lift.freightLevel=1;supply([lift],true);
 const player={...site,zone:'cave',bag:{hematite:4}};assert.equal(loadFreight(lift,player,layout,'hematite',4,true).moved,4);
 assert.equal(r.freight,0);tick([lift],freightDuration(4)-1,[],null,[],r);assert.equal(r.freight,0);
 supply([lift],false);tick([lift],5000,[],null,[],r);assert.equal(r.freightDepth,0);assert.equal(lift.hematite,0);
 supply([lift],true);tick([lift],1,[],null,[],r);assert.equal(lift.hematite,4);assert.equal(r.freight,4);assert.equal(r.freightDepth,4);assert.equal(r.deepAuto,4);
 tick([lift],20000,[],null,[],r);assert.equal(r.freight,4);
});
test('seeded authoritative world rejects ingredient-only advancement atomically; shared evidence comes from actual factory completion',()=>{
 const m=createMatch(0,10000),a=addPlayer(m,'a'),b=addPlayer(m,'b'),core=m.units.find(p=>p.kind==='relay');
 Object.assign(a,{x:core.x+core.w/2,y:core.y+core.h+10});Object.assign(a.bag,{alloy:6,crystal:5,metal:6});
 const cmd={type:'rocket-module'};assert.equal(applyCommand(m,a,cmd).error,'research-incomplete');assert.equal(a.bag.alloy,6);assert.equal(m.rocketModules,0);
 const gen=unit('machine',1344,960),f=unit('furnace',1088,1088,0),s=unit('synth',1152,1088,0);
 m.units.push(gen,f,s);f.ore=4;s.crystal=2;supply(m.units);m.online=true;
 for(let t=0;t<22000;t+=50)stepMatch(m,50);
 assert.equal(m.research.metal,4);assert.equal(m.research.alloy,2);
 assert.equal(applyCommand(m,a,cmd).moved,1);assert.equal(m.rocketModules,1);assert.equal(a.bag.alloy,4);assert.equal(b.bag.alloy,0);
 assert.equal(applyCommand(m,a,cmd).error,'research-incomplete');assert.equal(m.rocketModules,1);
});
