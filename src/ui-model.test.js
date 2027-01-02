import test from 'node:test';
import assert from 'node:assert/strict';
import {buildingStatus,recipeState,isInspectableBuilding,buildingProfile} from './ui-model.js';
import {unit,slots} from '../shared/simulation/factory.js';
import {CORE_HEALTH} from '../shared/simulation/world.js';
test('only actual planetary structures are inspectable',()=>{
 for(const kind of slots){assert.ok(isInspectableBuilding(unit(kind,3072,3072)));assert.ok(buildingProfile(kind).description.length);}
 for(const kind of ['tree','dock','synth','workbench','caveprobe'])assert.equal(isInspectableBuilding({kind}),false);
});
test('core and equipment show independent health, and a medical charge is finite',()=>{
 const core=buildingStatus({...unit('relay',3072,3072),volumeGrid:true},{coreHealth:75});
 assert.equal(core.hpMax,CORE_HEALTH);assert.equal(core.healthFraction,.5);assert.equal(core.cargoCapacity,0);
 const lamp=buildingStatus({...unit('lamp',3072,3072),volumeGrid:true,hp:42,powered:true});
 assert.equal(lamp.healthFraction,.42);assert.equal(lamp.powerText,'Автономно');
 const med={...unit('medbay',3072,3072),volumeGrid:true,powered:true,fiber:1,elapsed:4500};
 assert.equal(buildingStatus(med,{health:80}).healAmount,20);assert.equal(buildingStatus(med,{health:80}).canHeal,true);assert.equal(buildingStatus({...med,fiber:0},{health:80}).canHeal,false);
});
test('craft preview respects exact material shortage, owned count and output stack',()=>{
 const r=recipeState('belt',3,{metal:2},{belt:7});assert.equal(r.max,2);assert.equal(r.count,6);assert.equal(r.owned,7);assert.equal(r.canCraft,false);assert.equal(recipeState('relay',1,{}),null);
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

test('planet battery shows actual energy in kWh and rate; new recipe requires cells ',()=>{
 const p={...unit('battery',3136,3040),volumeGrid:true,powered:true,elapsed:7200,process:'discharging:42.00'},s=buildingStatus(p,{units:[p],online:true});assert.match(s.progressLabel,/2,00 \/ 4,00 кВт·ч/);assert.match(s.title,/42 кВт/);assert.equal(s.progress,.5);const v=recipeState('battery',1,{iron:4,copper:2,cell:2},{},true);assert.ok(v.canCraft);assert.equal(recipeState('battery',1,{iron:4,copper:2,cell:1}).canCraft,false);
});

test('hot planetary furnace shows casing temperature, thermal rejection and reduced throughput',()=>{
 const p={...unit('furnace',3136,3040),volumeGrid:true,powered:true,ore:8,thermalD:623},block={...unit('machine',3072,3040),volumeGrid:true},s=buildingStatus(p,{units:[p,block],online:true});assert.match(s.detail,/Корпус 62°C/);assert.match(s.detail,/теплоотвод 84%/);assert.match(s.detail,/темп 59%/);assert.equal(s.title,'Ограничение теплоотводом');
});

test('radiator communicates dry, paired, active and actual retained coolant',()=>{
 const f={...unit('furnace',3136,3040),volumeGrid:true,powered:true,thermalD:650},c={...unit('cooler',3072,3040),volumeGrid:true,powered:true,water:0};const units=[f,c];let s=buildingStatus(c,{units,online:true});assert.equal(s.title,'Нужны 4 порции воды');assert.match(s.progressLabel,/0 \/ 4/);c.water=4;c.thermalD=100;c.elapsed=9000;c.process='cooling';s=buildingStatus(c,{units,online:true});assert.equal(s.title,'Отводит тепло');assert.match(s.detail,/Плавильня 65°C/);assert.match(s.detail,/вода не расходуется/);assert.match(buildingStatus(f,{units,online:true}).detail,/Радиатор \+/);c.enabled=false;assert.equal(buildingStatus(c,{units,online:true}).title,'Контур отключён');assert.equal(recipeState('cooler',1,{iron:3,copper:3,metal:2},{},true).canCraft,true);assert.equal(recipeState('cooler',1,{},{}).canCraft,false);
});

test('demand feeder shows a local machine request and honest wait state',()=>{const U=(...args)=>({...unit(...args),volumeGrid:true,powered:true}),raw=U('crate',3200,2976,0),feeder=U('feeder',3168,2976,2),furnace=U('furnace',3104,2976,3),units=[raw,feeder,furnace];feeder.filter='auto';raw.hematite=2;assert.match(buildingStatus(feeder,{units,online:true}).title,/Буфер готов или ждёт/);raw.resonite=1;assert.match(buildingStatus(feeder,{units,online:true}).title,/Запрошено: Гематит/);assert.match(buildingStatus(feeder,{units,online:true}).detail,/Локальный запрос/);assert.equal(buildingStatus(feeder,{units:[raw,feeder],online:true}).title,'Нужен соседний получатель');});

test('cargo line presentation distinguishes a gap, healthy empty line, traffic and a full receiver',async()=>{
 const {cargoRouteDiagnostic}=await import('./ui-model.js');const U=(...args)=>Object.assign(unit(...args),{powered:true});
 const drill=U('drill',3200,3040,0),belt=U('belt',3264,3040,0),warehouse=U('crate',3296,3040,0),units=[drill,belt];
 assert.match(cargoRouteDiagnostic(drill,units).title,/Разрыв/);assert.equal(cargoRouteDiagnostic(drill,units).tone,'neutral');units.push(warehouse);
 assert.match(cargoRouteDiagnostic(drill,units).title,/груза нет/);drill.hematite=2;belt.hematite=1;
 assert.equal(cargoRouteDiagnostic(drill,units).tone,'positive');assert.match(cargoRouteDiagnostic(drill,units).detail,/На выходе: 2 · в пути: 1/);
 warehouse.ore=120;assert.match(cargoRouteDiagnostic(drill,units).title,/заполнен/);assert.match(cargoRouteDiagnostic(drill,units).detail,/Гематит: нет места/);
});
test('cooling panel shows actual accumulated programme work, without rounding early verification up',()=>{
 const f={...unit('furnace',3136,3040),volumeGrid:true,powered:true,thermalD:650},c={...unit('cooler',3072,3040),volumeGrid:true,powered:true,water:4};
 const status=buildingStatus(c,{units:[f,c],online:true,volumeProgramme:{coolingVerified:0,coolingDisplayMs:9600}});
 assert.match(status.detail,/Проверка этапа: 9,6 \/ 10 с/);assert.doesNotMatch(buildingStatus(c,{units:[f,c],volumeProgramme:{coolingVerified:1,coolingDisplayMs:10000}}).detail,/Проверка этапа/);
});
test('fixed furnace recipe names the selected batch even when its reactants are missing',()=>{
 const f={...unit('furnace',3136,3040),volumeGrid:true,powered:true,filter:'silicon',cassiterite:6,resonite:4};
 const status=buildingStatus(f,{units:[f],online:true});
 assert.equal(status.title,'Ожидает сырьё');assert.match(status.detail,/кварца/);assert.match(status.detail,/кремний/);assert.doesNotMatch(status.detail,/касситерита/);
});

test('consumer power diagnostic distinguishes missing core, missing source, physical range and actual local allocation',async()=>{
 const {supply}=await import('../shared/simulation/factory.js');const U=(...args)=>({...unit(...args),volumeGrid:true}),core=U('relay',2880,3040),gen=U('machine',3008,2944),near=U('furnace',3136,3040),far=U('furnace',4000,3040);
 const diagnostic=(p,units)=>{supply(units);return buildingStatus(p,{units}).powerDiagnostic;};
 assert.equal(diagnostic(near,[gen,near]).status,'no-core');assert.equal(diagnostic(near,[core,near]).status,'no-source');
 const d=diagnostic(far,[core,gen,near,far]);assert.equal(d.status,'range');assert.match(d.detail,/480 м/);assert.match(d.detail,/30 кВт/);
 const powered=diagnostic(near,[core,gen,near,far]);assert.equal(powered.status,'powered');assert.match(powered.title,/30 кВт/);assert.match(powered.detail,/Генератор/);
 near.enabled=false;assert.equal(diagnostic(near,[core,gen,near]).status,'off');near.enabled=true;near.hp=0;assert.match(diagnostic(near,[core,gen,near]).detail,/восстанови/);
 assert.equal(buildingStatus(near,{units:[core,gen,near],powerOverride:true}).powerDiagnostic.status,'override');
});
test('consumer power diagnostic explains shortfall of individual nearby sources without pooling them',async()=>{
 const {supply}=await import('../shared/simulation/factory.js');const U=(...args)=>({...unit(...args),volumeGrid:true}),core=U('relay',2880,3040),gen=U('machine',3008,2944),units=[core,gen];for(let x=3072;x<=3328;x+=64)for(let y=2880;y<=3168;y+=64)units.push(U('furnace',x,y));supply(units);const failed=units.find(p=>p.kind==='furnace'&&!p.powered),d=buildingStatus(failed,{units}).powerDiagnostic;assert.equal(d.status,'capacity');assert.match(d.detail,/Нужно 30 кВт/);assert.match(d.detail,/у одного источника/);
});
test('a direct furnace-to-crate route warns before certified output is lost',async()=>{
 const {cargoRouteDiagnostic}=await import('./ui-model.js');const U=(...args)=>Object.assign(unit(...args),{powered:true});
 const furnace=U('furnace',3104,2976,0),direct=U('crate',3168,2976,0),belt=U('belt',3168,2976,0),out=U('crate',3200,2976,0);furnace.iron=1;
 assert.match(cargoRouteDiagnostic(furnace,[furnace,direct]).detail,/для зачёта.*лента/);
 assert.doesNotMatch(cargoRouteDiagnostic(furnace,[furnace,belt,out]).detail,/для зачёта.*лента/);
});
test('core repair notice uses the physical coverage, live power and paid cycles, not distant buildings',async()=>{
 const {coreRepairDiagnostic,coreRepairNotice}=await import('./ui-model.js'),core=unit('relay',2880,3040,2),near=Object.assign(unit('repairbay',2816,2944,0),{powered:true}),far=Object.assign(unit('repairbay',3264,3072,0),{powered:true,stone:8}),programme={ironDelivered:1};
 assert.match(coreRepairNotice([core,far],144,programme),/Нет ремонта ядра/);assert.equal(coreRepairNotice([core,far],150,programme),'' );
 near.powered=false;assert.match(coreRepairNotice([core,near,far],150,programme,{exposure:80}),/без питания/);near.powered=true;assert.match(coreRepairNotice([core,near,far],144,programme),/без запаса/);
 near.stone=3;assert.match(coreRepairNotice([core,near,far],144,programme),/Последний цикл/);near.stone=6;near.ore=1;assert.equal(coreRepairDiagnostic(core,[core,near,far]).cycles,3);assert.equal(coreRepairNotice([core,near,far],144,programme),'');assert.equal(coreRepairDiagnostic(core,[core,near,far]).nearby,1);
});
