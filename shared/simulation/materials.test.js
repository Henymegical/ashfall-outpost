import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MATERIALS,SMELTING,smeltingJob} from './materials.js';
import {caveOreAt,geologicalExcavationReward} from './ore-geology.js';
import {surveyCave} from './cave-layout.js';
import {createBag,createProps} from './world.js';
import {unit,supply,tick} from './factory.js';
import {depositResource,withdrawResource,capacity,conveyorResources} from './inventory.js';
import {createMatch,addPlayer,applyCommand,stepMatch} from './match.js';
import {projectMatch} from '../protocol/match-state.js';
import {readSnapshot,PROTOCOL_VERSION} from '../protocol/index.js';
test('every real material has a distinct identity and is carried through the authoritative bag and cargo',()=>{
 const b=createBag(),match=createMatch(0,10000),p=addPlayer(match,'p');assert.ok(PROTOCOL_VERSION>=18);
 assert.ok(Object.keys(MATERIALS).every(k=>Object.hasOwn(b,k)&&Object.hasOwn(unit('crate',0,0),k)));
 p.bag.hematite=3;p.bag.copper=1;const snapshot=readSnapshot(projectMatch(match),'p');
 assert.deepEqual(snapshot.bag,p.bag);assert.equal(snapshot.bag.hematite,3);
 assert.equal(conveyorResources.includes('medgel'),false);
});
test('surface regolith never becomes iron; specific ores require their own processing inputs and time',()=>{
 const furnace=unit('furnace',0,0),belt=unit('belt',64,0,0),crate=unit('crate',96,0,0);furnace.dir=0;belt.inDir=0;
 const units=[furnace,belt,crate];supply(units,true);
 const bag={ore:1,hematite:2,cuprite:2,resonite:2};
 for(const [k,n] of Object.entries(bag))assert.equal(depositResource(furnace,bag,k,n),n);
 assert.equal(furnace.iron,0);assert.equal(smeltingJob(furnace).id,'ceramic');tick([furnace],3000);
 assert.equal(furnace.metal,1);assert.equal(furnace.iron,0);assert.equal(furnace.ore,0);
 tick([furnace],5599);assert.equal(furnace.iron,0);tick([furnace],1);assert.equal(furnace.iron,1);assert.equal(furnace.hematite,0);assert.equal(furnace.resonite,1);
 tick([furnace],5400);assert.equal(furnace.copper,1);assert.equal(furnace.cuprite,0);assert.equal(furnace.resonite,0);
 tick([furnace],20000);assert.equal(furnace.iron,1);assert.equal(furnace.copper,1);
 for(let i=0;i<8;i++)tick(units,900);
 assert.equal(crate.metal+crate.iron+crate.copper,3);
 assert.equal(withdrawResource(crate,bag,'iron',1),1);assert.equal(bag.iron,1);
});
test('seeded cave mineral veins are coherent and ordinary rock has a deterministic host-rock yield',()=>{
 for(const seed of [54,8237,10000])for(const sector of [1,2,3]){
  const layout=surveyCave(sector,seed),clone=surveyCave(sector,seed);
  const known=layout.digSites[0].ids;assert.ok(known.length>=2);
  assert.equal(new Set(known.map(id=>caveOreAt(layout,id).key)).size,1);
  let rare=0,host=0;
  for(let id=0;id<layout.grid.length*layout.grid[0].length;id++){
   assert.deepEqual(caveOreAt(layout,id),caveOreAt(clone,id));
   const ore=caveOreAt(layout,id);if(ore){rare++;assert.ok(ore.grade>0);assert.equal(geologicalExcavationReward(layout,id)[ore.key],ore.grade);}else host++;
  }
  assert.ok(rare>20&&host>rare);
 }
});
test('two miners cannot duplicate a wall mineral, and it remains personal after manual return',()=>{
 const m=createMatch(0,10000),c=m.cave,a=addPlayer(m,'a'),b=addPlayer(m,'b'),site=c.layout.digSites[0],id=site.ids[0],v=c.veins.find(x=>x.id===id),from={x:(site.x+.5)*64,y:(site.y+.5)*64};
 const dx=(v.x-from.x)/64,dy=(v.y-from.y)/64;Object.assign(a,{zone:'cave',x:v.x-dx*48,y:v.y-dy*48});Object.assign(b,{zone:'cave',x:a.x,y:a.y});c.enemies=[];c.vents=[];
 const ore=caveOreAt(c.layout,id);
 for(const p of [a,b])assert.equal(applyCommand(m,p,{type:'mine',targetId:'wall:'+id}).error,null);
 for(let i=0;i<55;i++)stepMatch(m);
 assert.equal(a.bag[ore.key]+b.bag[ore.key],ore.grade);assert.ok(c.layout.dug.has(id));
 const miner=a.bag[ore.key]?a:b;Object.assign(miner,c.layout.exit);assert.equal(applyCommand(m,miner,{type:'cave-door'}).error,null);assert.equal(miner.zone,'surface');assert.equal(miner.bag[ore.key],ore.grade);
});
test('starter grotto exposes actual hematite, graphite and cuprite leads near the entrance without a boss quest',async()=>{
 const {earlyGeologyLeads}=await import('./ore-geology.js'),{wallMineCandidate}=await import('./cave-excavation.js');
 for(let seed=0;seed<128;seed++){
  const l=surveyCave(1,seed),leads=earlyGeologyLeads(l);
  for(const material of ['hematite','resonite','cuprite']){
   const lead=[...leads].find(([,v])=>v.key===material&&v.approach);assert.ok(lead,`seed ${seed} missing ${material}`);
   const [id,v]=lead,cols=l.grid[0].length,x=(id%cols+.5)*64,y=(Math.floor(id/cols)+.5)*64,dx=Math.sign(x-v.approach.x),dy=Math.sign(y-v.approach.y);
   assert.ok(v.distance<=10);assert.ok(wallMineCandidate(l,{x:x-dx*48,y:y-dy*48},id));assert.equal(caveOreAt(l,id).key,material);assert.ok(caveOreAt(l,id).grade>=2);
  }
 }
});
test('the industrial material catalogue has one visible family per key, with no duplicate or hidden resources',async()=>{
 const {MATERIAL_GROUPS}=await import('./materials.js'),keys=MATERIAL_GROUPS.flatMap(g=>g.keys);
 assert.equal(keys.length,new Set(keys).size);assert.deepEqual([...keys].sort(),Object.keys(MATERIALS).sort());
});
