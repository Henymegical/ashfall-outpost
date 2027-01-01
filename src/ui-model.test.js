import test from 'node:test';
import assert from 'node:assert/strict';
import {baseServiceFeedback,buildingStatus,inspectionTarget,recipeState,isInspectableBuilding,buildingProfile,inspectionUIKey} from './ui-model.js';
import {createStartingUnits,unit,slots} from '../shared/simulation/factory.js';
import {CORE_HEALTH} from '../shared/simulation/world.js';

test('all real building types are inspectable; nature, empty and distant targets are rejected',()=>{
  const units=createStartingUnits();
  for(const k of slots)assert.equal(isInspectableBuilding(unit(k,0,0)),true);
  assert.equal(isInspectableBuilding({kind:'tree'}),false);
  assert.equal(isInspectableBuilding(null),false);
  const a=unit('lamp',0,0),b=unit('turret',500,500),c=unit('relay',40,0);
  const position={x:22,y:22};
  assert.equal(inspectionTarget(position,[a,b,c],b),a);
  assert.equal(inspectionTarget(position,[a,b,c],c),c);
  assert.equal(inspectionTarget({x:900,y:900},[a,b,c],c),null);
  assert.equal(inspectionTarget(position,[a,b,c],unit('lamp',0,0)),a);
  assert.equal(units.every(u=>buildingProfile(u.kind).description.length>0),true);
});

test('inspection status prioritizes lack of power and reports actual production, output and cargo capacity',()=>{
  const p={...unit('drill',0,0),powered:false,enabled:true,ore:8,elapsed:1000,deposit:{reserve:24}};
  assert.equal(buildingStatus(p).title,'Нет питания');
  assert.equal(buildingStatus({...p,powered:true}).title,'Выход заполнен');
  assert.equal(buildingStatus({...p,powered:true,ore:1}).title,'Добыча: Реголит');
  const mineral=buildingStatus({...p,powered:true,ore:1,hematite:6,deposit:{reserve:24,material:'hematite'}});assert.equal(mineral.title,'Добыча: Гематит');assert.equal(mineral.cargo,7);assert.equal(mineral.cargoCapacity,8);
  assert.equal(buildingStatus({...p,powered:true,ore:1}).progress,0.25);
  const furnace={...unit('furnace',0,0),powered:true,ore:0};
  assert.equal(buildingStatus(furnace).title,'Ожидает сырьё');
  assert.equal(buildingStatus({...furnace,ore:1}).title,'Спекание реголита');
  assert.equal(buildingStatus(furnace).cargoCapacity,88);
  const crate=buildingStatus({...unit('crate',0,0),ore:27,metal:13});
  assert.equal(crate.cargo,40);assert.equal(crate.cargoCapacity,120);assert.equal(crate.sharedCargo,true);
  const belt=buildingStatus({...unit('belt',0,0),powered:true,metal:1,elapsed:450});
  assert.equal(belt.cargoCapacity,1);assert.equal(belt.progress,.5);assert.equal(belt.sharedCargo,true);
});

test('relay health uses actual global core state, other equipment uses own hp; no cargo shown for inactive storage types',()=>{
  const p=unit('relay',0,0);
  const state=buildingStatus(p,{coreHealth:75,scanner:2});
  assert.equal(state.hpMax,CORE_HEALTH);assert.equal(state.hp,75);assert.equal(state.healthFraction,.5);
  assert.equal(state.progress,2/3);assert.equal(state.cargoCapacity,0);
  const lamp=buildingStatus({...unit('lamp',0,0),hp:42,powered:true});
  assert.equal(lamp.powerText,'Автономно');assert.equal(lamp.hp,42);assert.equal(lamp.healthFraction,.42);
  assert.equal(lamp.resourceList.length,0);
  const power=buildingStatus({...unit('machine',0,0),powered:true},{units:[p],powerOverride:true});
  assert.equal(power.detail,'Принудительное питание включено');
});
test('craft preview respects exact resource shortage, owned count and batch output',()=>{
  const a=recipeState('belt',3,{metal:2},{belt:7});
  assert.equal(a.max,2);assert.equal(a.canCraft,false);assert.equal(a.count,6);assert.equal(a.owned,7);
  assert.deepEqual(a.missing,[{key:'metal',need:3,have:2,missing:1}]);
  assert.equal(recipeState('belt',2,{metal:2}).canCraft,true);
  assert.equal(recipeState('relay',1,{}),null);
});
test('network UI key invalidates for health and cargo, but not every meaningless elapsed millisecond',()=>{
  const p={...unit('furnace',0,0),id:1};
  const key=inspectionUIKey(p);
  assert.deepEqual(key,inspectionUIKey({...p,elapsed:10}));
  assert.notDeepEqual(key,inspectionUIKey({...p,elapsed:120}));
  assert.notDeepEqual(key,inspectionUIKey({...p,hp:79}));
  assert.notDeepEqual(key,inspectionUIKey({...p,ore:1}));
});

test('expedition machines show synthesis, charged healing and rocket progress without inventing dispatch results',()=>{
  const synth={kind:'synth',enabled:true,powered:true,metal:2,crystal:1,alloy:0,elapsed:2500};
  assert.equal(buildingStatus(synth).title,'Синтез композита');
  assert.equal(buildingStatus(synth).progress,.5);
  assert.equal(buildingStatus({...synth,alloy:8}).title,'Выход заполнен');
  assert.equal(buildingStatus({...synth,metal:1}).title,'Ожидает материалы');
  const med={kind:'medbay',enabled:true,powered:true,fiber:1,elapsed:4500};
  assert.equal(buildingStatus(med,{health:40}).title,'Готова к лечению');
  assert.equal(buildingStatus(med,{health:40}).canHeal,true);
  assert.equal(buildingStatus(med,{health:100}).canHeal,false);
  assert.equal(buildingStatus({...med,elapsed:100},{health:40}).canHeal,false);
  assert.equal(buildingStatus({...med,powered:false},{health:40}).canHeal,false);
  assert.equal(buildingStatus({...med,fiber:0},{health:40}).canHeal,false);
  const relay=buildingStatus(unit('relay',0,0),{scanner:2,rocketModules:1,sampleStage:'installed'});
  assert.equal(relay.progress,1/9);
  assert.equal(relay.progressLabel,'Наземная подготовка 1 / 9');
  assert.match(relay.detail,/Образец установлен/);
});

test('delivered sample status, capped heal estimate and authoritative service feedback are precise',()=>{
  const relay=buildingStatus(unit('relay',0,0),{scanner:0,rocketModules:0,sampleStage:'delivered'});
  assert.match(relay.detail,/Образец доставлен/);
  assert.doesNotMatch(relay.detail,/Нужен образец/);
  const med=buildingStatus({kind:'medbay',enabled:true,powered:true,fiber:1,elapsed:4500},{health:80});
  assert.equal(med.canHeal,true);assert.equal(med.healAmount,20);
  assert.equal(baseServiceFeedback('heal',{error:null,moved:20}),'Медстанция: +20 здоровья');
  assert.equal(baseServiceFeedback('heal',{error:'full'}),'Здоровье полное');
  assert.equal(baseServiceFeedback('rocket-module',{error:null,moved:1}),'Технологическая ступень подтверждена');
  assert.match(baseServiceFeedback('rocket-module',{error:'full'}),/ступени/);
  assert.equal(baseServiceFeedback('transfer',{error:null,moved:1}),null);
  assert.equal(baseServiceFeedback('heal',{error:'out-of-range'}),null);
});

import {expeditionUIProgress} from './ui-model.js';
test('current multiplayer expedition state overrides a stale local cave map after returning to the base',()=>{
 const scene={expedition:{scanner:0,sample:{stage:'carried'},rocketModules:0},snapshot:{cave:{scanner:1,expedition:{stage:'installed'},rocketModules:2}}};
 assert.deepEqual(expeditionUIProgress(scene),{scanner:1,sampleStage:'installed',rocketModules:2});
 assert.deepEqual(expeditionUIProgress({expedition:scene.expedition}),{scanner:0,sampleStage:'carried',rocketModules:0});
});
test('furnace status distinguishes missing graphite from complete inputs with blocked output',async()=>{
 const {smeltingPlan}=await import('../shared/simulation/materials.js');
 const p={...unit('furnace',0,0),powered:true,enabled:true,hematite:2};
 const missing=smeltingPlan(p).rows.find(r=>r.id==='iron');assert.equal(missing.state,'missing');assert.match(missing.description,/2 гематита \+ 1 графита → 1 железо/);assert.match(missing.status,/1 графита/);
 const filled={...p,resonite:1,iron:8};assert.equal(buildingStatus(filled).title,'Выход заполнен');assert.equal(smeltingPlan(filled).rows.find(r=>r.id==='iron').state,'full');
 const ready={...filled,iron:0};assert.equal(buildingStatus(ready).title,'Восстановление гематита');assert.equal(smeltingPlan(ready).rows.find(r=>r.id==='iron').state,'active');
});
test('surface freight terminal presents actual shared buffer, receiver state and a real cargo position',()=>{
 const a={...unit('dock',0,0),powered:true,routeTo:'dock:960:0',filter:'hematite',hematite:4,elapsed:3000},b={...unit('dock',960,0),powered:true};
 const base=buildingStatus(a,{units:[a,b],surfaceTransport:{carriers:[]}});assert.equal(base.cargoCapacity,16);assert.equal(base.cargo,4);assert.equal(base.title,'Готов к отправке');
 const carrier={source:'dock:0:0',target:'dock:960:0',id:'surface-cargo:1',x:528,y:32,resource:'hematite',count:8,returning:false,status:'outbound'};
 const state=buildingStatus(a,{units:[a,b],surfaceTransport:{carriers:[carrier]}});assert.equal(state.title,'Груз в пути');assert.equal(state.progress,.5);assert.match(state.detail,/Гематит ×8/);
 assert.equal(buildingStatus(b,{units:[a,b]}).title,'Приёмный терминал');
});

test('spherical drill reports actual physical material and shows all tailings, not legacy fixed reserve',()=>{
 const p={...unit('drill',3200,3136),volumeGrid:true,powered:true,process:'stone',elapsed:1200};
 const s=buildingStatus(p);assert.equal(s.title,'Добыча: Базальт');assert.ok(s.resourceList.includes('stone')&&s.resourceList.includes('resonite'));assert.ok(!s.detail.includes('Запас жилы'));
 assert.equal(buildingStatus({...p,stone:1}).title,'Ожидает вывода груза');
 const f={...unit('furnace',3296,3136),volumeGrid:true,powered:true,stone:2};
 assert.equal(buildingStatus(f).title,'Отвод породы');assert.ok(buildingStatus(f).resourceList.includes('stone'));
});

test('doser inspection identifies real missing warehouse, blocked outlet and selected material',()=>{
 const p={...unit('feeder',3200,2944,3),volumeGrid:true,powered:true,filter:'hematite'},src={...unit('crate',3200,2976,0),volumeGrid:true,powered:true,hematite:4},dest={...unit('belt',3200,2912,3),volumeGrid:true,powered:true};
 assert.equal(buildingStatus(p,{units:[p]}).title,'Нужен склад за дозатором');
 assert.equal(buildingStatus(p,{units:[p,src]}).title,'Загрузка из склада');p.hematite=1;
 assert.equal(buildingStatus(p,{units:[p,src]}).title,'Подключите выход конвейером');
 assert.equal(buildingStatus(p,{units:[p,src,dest]}).title,'Выдача материала');dest.powered=false;
 assert.equal(buildingStatus(p,{units:[p,src,dest]}).title,'Выход без питания');dest.powered=true;dest.ore=1;
 assert.equal(buildingStatus(p,{units:[p,src,dest]}).title,'Выход заполнен или не принимает груз');
});

test('planetary generator shows reserved power and an explicit capacity fault, not a vague lack of range',async()=>{
 const {supply}=await import('../shared/simulation/factory.js');const core={...unit('relay',2880,3040),volumeGrid:true},gen={...unit('machine',3008,2944),volumeGrid:true},units=[core,gen];
 for(let x=3072;x<=3328;x+=64)for(let y=2880;y<=3168;y+=64)units.push({...unit('furnace',x,y),volumeGrid:true});supply(units);
 const summary=buildingStatus(gen,{units,online:true});assert.equal(summary.title,'Перегрузка поля питания');assert.match(summary.detail,/кВт/);assert.match(summary.detail,/без мощности/);assert.ok(summary.progress<=1);
 const unpowered=units.find(p=>p.kind==='furnace'&&!p.powered);assert.ok(unpowered);const status=buildingStatus(unpowered,{units,online:true});assert.equal(status.powerText,'Не хватает мощности');assert.match(status.powerState,/30 кВт/);
});

test('planet battery shows actual energy in kWh and rate; new recipe requires cells and leaves legacy recipe intact',()=>{
 const p={...unit('battery',3136,3040),volumeGrid:true,powered:true,elapsed:7200,process:'discharging:42.00'},s=buildingStatus(p,{units:[p],online:true});assert.match(s.progressLabel,/2,00 \/ 4,00 кВт·ч/);assert.match(s.title,/42 кВт/);assert.equal(s.progress,.5);const v=recipeState('battery',1,{iron:4,copper:2,cell:2},{},true);assert.ok(v.canCraft);assert.equal(recipeState('battery',1,{iron:4,copper:2,cell:2}).canCraft,false);
});

test('hot planetary furnace shows casing temperature, thermal rejection and reduced throughput',()=>{
 const p={...unit('furnace',3136,3040),volumeGrid:true,powered:true,ore:8,thermalD:623},block={...unit('machine',3072,3040),volumeGrid:true},s=buildingStatus(p,{units:[p,block],online:true});assert.match(s.detail,/Корпус 62°C/);assert.match(s.detail,/теплоотвод 84%/);assert.match(s.detail,/темп 59%/);assert.equal(s.title,'Ограничение теплоотводом');
});

test('radiator communicates dry, paired, active and actual retained coolant',()=>{
 const f={...unit('furnace',3136,3040),volumeGrid:true,powered:true,thermalD:650},c={...unit('cooler',3072,3040),volumeGrid:true,powered:true,water:0};const units=[f,c];let s=buildingStatus(c,{units,online:true});assert.equal(s.title,'Нужны 4 порции воды');assert.match(s.progressLabel,/0 \/ 4/);c.water=4;c.thermalD=100;c.elapsed=9000;c.process='cooling';s=buildingStatus(c,{units,online:true});assert.equal(s.title,'Отводит тепло');assert.match(s.detail,/Плавильня 65°C/);assert.match(s.detail,/вода не расходуется/);assert.match(buildingStatus(f,{units,online:true}).detail,/Радиатор \+/);c.enabled=false;assert.equal(buildingStatus(c,{units,online:true}).title,'Контур отключён');assert.equal(recipeState('cooler',1,{iron:3,copper:3,metal:2},{},true).canCraft,true);assert.equal(recipeState('cooler',1,{},{}),null);
});

test('demand feeder shows a local machine request and honest wait state',()=>{const U=(...args)=>({...unit(...args),volumeGrid:true,powered:true}),raw=U('crate',3200,2976,0),feeder=U('feeder',3168,2976,2),furnace=U('furnace',3104,2976,3),units=[raw,feeder,furnace];feeder.filter='auto';raw.hematite=2;assert.match(buildingStatus(feeder,{units,online:true}).title,/Буфер готов или ждёт/);raw.resonite=1;assert.match(buildingStatus(feeder,{units,online:true}).title,/Запрошено: Гематит/);assert.match(buildingStatus(feeder,{units,online:true}).detail,/Локальный запрос/);assert.equal(buildingStatus(feeder,{units:[raw,feeder],online:true}).title,'Нужен соседний получатель');});
