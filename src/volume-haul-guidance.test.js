import test from 'node:test';
import assert from 'node:assert/strict';
import {volumeHaulGuidance as guide} from './volume-haul-guidance.js';
const p={autoHematiteDelivered:60,autoGraphiteDelivered:5,autoIronDelivered:1},h={mode:'upper',powered:true};
test('guides actual automatic resource progress without asking for an impossible retarget',()=>{
 assert.match(guide(h,p,{atLower:true,canRetarget:true}),/графит 5\/30.*Перенеси нижнюю площадку/);
 assert.doesNotMatch(guide(h,p,{atLower:true,canRetarget:false}),/Перенеси нижнюю площадку/);
 assert.equal(guide({...h,mode:'trace'},p),'');
});
test('prioritizes clearing a blocked outlet or stopping and draining an exhausted head',()=>{
 const head={enabled:true,reason:'vein-exhausted-or-out-of-reach'};
 assert.match(guide({...h,head},p),/Останови резак/);
 assert.match(guide({...h,head:{...head,enabled:false}},p,{headCount:2}),/Дождись пустого буфера/);
 assert.match(guide({...h,head},p,{cargo:8}),/Освободи верхнюю выгрузку/);
 assert.match(guide({...h,head,powered:false},p,{stationPresent:false}),/Лебёдка разрушена/);
 assert.doesNotMatch(guide({...h,head},p,{cargo:8}),/Останови резак/);
});
test('explains automatic smelting after both ore targets are met',()=>{
 assert.match(guide(h,{...p,autoGraphiteDelivered:30}),/через дозатор в плавильню/);
 assert.equal(guide(h,{...p,autoGraphiteDelivered:30,autoIronDelivered:30}),'');
});

import {volumeHaulCargoOffer} from './volume-haul-guidance.js';
test('first capsule guidance shows manual progress, partial and mixed cargo before the head unlocks',()=>{
 const p={haulMaterialDelivered:0,autoHauled:0},h={mode:'lower',powered:true};assert.match(guide(h,p,{cargo:7,atLower:true}),/Первая доставка: 0\/8.*Загрузи ещё 1.*Можно смешивать/);assert.doesNotMatch(guide(h,p,{cargo:7,atLower:true}),/установи головку/);
 assert.match(guide(h,p,{cargo:8,atLower:true}),/Отправь груз наверх/);assert.match(guide({...h,mode:'up'},p),/Дождись фактической выгрузки/);assert.match(guide({...h,mode:'upper'},p,{cargo:8}),/Освободи верхнюю выгрузку/);assert.match(guide(h,{...p,haulMaterialDelivered:7},{atLower:true}),/Первая доставка: 7\/8.*Загрузи ещё 1/);
 assert.match(guide(h,{...p,haulMaterialDelivered:8},{atLower:true}),/установи головку/);assert.doesNotMatch(guide(h,{...p,haulMaterialDelivered:8},{atLower:true}),/Первая доставка/);
});
test('requested cargo quantity is clamped exactly to local bag, free capsule capacity and loaded material',()=>{
 const bag={hematite:7,stone:6};assert.deepEqual(volumeHaulCargoOffer(bag,{},'hematite',8),{count:0,free:8,available:7,loaded:0,load:7,unload:0});assert.equal(volumeHaulCargoOffer(bag,{hematite:7},'stone',4).load,1);
 assert.equal(volumeHaulCargoOffer(bag,{hematite:7,stone:1},'hematite',2).load,0);assert.equal(volumeHaulCargoOffer(bag,{hematite:7,stone:1},'hematite',2).unload,2);assert.equal(volumeHaulCargoOffer(bag,{},'water',8).load,0);assert.equal(volumeHaulCargoOffer(bag,{},'hematite',0).load,0);
});
import {volumeHaulFactoryGuidance} from './volume-haul-guidance.js';
import {unit} from '../shared/simulation/factory.js';
test('freight certification guidance uses the actual adjacent raw store, direct auto feeder and a belt to finished stock',()=>{
 const make=(...a)=>Object.assign(unit(...a),{powered:true}),station=make('freight',3200,3008,0),raw=make('crate',3264,3008,0),feeder=make('feeder',3264,3040,1),furnace=make('furnace',3264,3072,1),belt=make('belt',3264,3136,1),out=make('crate',3264,3168,0),p={autoHauled:15,autoHematiteDelivered:4,autoIronDelivered:0};
 assert.match(volumeHaulFactoryGuidance(station,[station],p),/подключи верхнюю выгрузку/);
 assert.match(volumeHaulFactoryGuidance(station,[station,raw],p),/Поставь дозатор прямо/);
 assert.match(volumeHaulFactoryGuidance(station,[station,raw,feeder],p),/соседнюю плавильню/);
 assert.match(volumeHaulFactoryGuidance(station,[station,raw,feeder,furnace],p),/«Авто»/);
 feeder.filter='auto';assert.match(volumeHaulFactoryGuidance(station,[station,raw,feeder,furnace],p),/хотя бы одну ленту/);
 assert.match(volumeHaulFactoryGuidance(station,[station,raw,feeder,furnace,belt,out],p),/Цепочка подключена/);
 assert.equal(volumeHaulFactoryGuidance(station,[station,raw],{...p,autoIronDelivered:30}),'');
});
test('a connected iron chain warns about wrong furnace recipe, exact next batch shortages and full output',()=>{
 const make=(...a)=>Object.assign(unit(...a),{powered:true}),station=make('freight',3200,3008,0),raw=make('crate',3264,3008,0),feeder=make('feeder',3264,3040,1),furnace=make('furnace',3264,3072,1),belt=make('belt',3264,3136,1),out=make('crate',3264,3168,0),p={autoHauled:15,autoHematiteDelivered:4,autoIronDelivered:0},units=[station,raw,feeder,furnace,belt,out];feeder.filter='auto';furnace.filter='silicon';
 assert.match(volumeHaulFactoryGuidance(station,units,p),/другой материал.*Железо/);furnace.filter='auto';assert.match(volumeHaulFactoryGuidance(station,units,p),/чтобы графит не расходовался/);
 furnace.filter='iron';raw.hematite=1;assert.match(volumeHaulFactoryGuidance(station,units,p),/гематит 1, графит 0.*не хватает 1 гематита и 1 графита/);
 feeder.hematite=1;furnace.resonite=1;assert.match(volumeHaulFactoryGuidance(station,units,p),/Сырьё для следующей порции есть/);
 out.ore=120;furnace.iron=1;assert.match(volumeHaulFactoryGuidance(station,units,p),/выход железа заполнен/);
});
test('certified ingredients are distinguished from manual stock and older snapshots do not invent provenance',()=>{
 const make=(...a)=>Object.assign(unit(...a),{powered:true}),station=make('freight',3200,3008,0),raw=make('crate',3264,3008,0),feeder=make('feeder',3264,3040,1),furnace=make('furnace',3264,3072,1),belt=make('belt',3264,3136,1),out=make('crate',3264,3168,0),p={autoHauled:15,autoHematiteDelivered:4,autoIronDelivered:0},units=[station,raw,feeder,furnace,belt,out];feeder.filter='auto';furnace.filter='iron';raw.hematite=2;raw.resonite=1;
 assert.doesNotMatch(volumeHaulFactoryGuidance(station,units,p),/Из них авто/);
 for(const u of [raw,feeder,furnace])Object.assign(u,{witnessHematite:0,witnessGraphite:0});raw.witnessHematite=1;raw.witnessGraphite=1;
 assert.match(volumeHaulFactoryGuidance(station,units,p),/Из них авто: 1\/1.*не хватает 1 автоматического гематита/);
 raw.witnessHematite=2;assert.match(volumeHaulFactoryGuidance(station,units,p),/Из них авто: 2\/1.*Сырьё для следующей порции есть/);
});
import {volumeFactoryMaintenanceWarning} from './volume-haul-guidance.js';
test('actual far warehouse coverage does not count core repairs or unloaded nodes and notices damaged machines',()=>{
 const make=(...a)=>Object.assign(unit(...a),{powered:true,volumeGrid:true}),output=make('crate',3328,3104,1),furnace=make('furnace',3264,3072,0),coreRepair=make('repairbay',2816,2944,0),near=make('repairbay',3392,3104,0),chain=[{unit:output,name:'склад железа'},{unit:furnace,name:'плавильня'}];coreRepair.stone=8;near.stone=1;
 assert.match(volumeFactoryMaintenanceWarning(chain,[output,furnace,coreRepair]),/склад железа.*Нет ремонтного узла в 224 м/);
 assert.match(volumeFactoryMaintenanceWarning(chain,[output,furnace,coreRepair,near]),/склад железа.*без реголита\/камня/);near.stone=6;assert.equal(volumeFactoryMaintenanceWarning(chain,[output,furnace,coreRepair,near]),'');
 furnace.hp=60;assert.match(volumeFactoryMaintenanceWarning(chain,[output,furnace,coreRepair,near]),/плавильня 60%.*2 оплаченных циклов/);near.powered=false;assert.match(volumeFactoryMaintenanceWarning(chain,[output,furnace,coreRepair,near]),/обесточен/);near.hp=0;assert.match(volumeFactoryMaintenanceWarning(chain,[output,furnace,coreRepair,near]),/Нет ремонтного узла/);
});
test('completed iron objective keeps real maintenance warning for an existing active chain without repeating progression',()=>{
 const make=(...a)=>Object.assign(unit(...a),{powered:true}),station=make('freight',3200,3008,0),raw=make('crate',3264,3008,0),feeder=make('feeder',3264,3040,1),furnace=make('furnace',3264,3072,1),belt=make('belt',3264,3136,1),out=make('crate',3264,3168,0),p={autoHauled:120,autoHematiteDelivered:60,autoGraphiteDelivered:30,autoIronDelivered:30};feeder.filter='auto';furnace.filter='iron';out.hp=35;
 const warning=volumeHaulFactoryGuidance(station,[station,raw,feeder,furnace,belt,out],p);assert.match(warning,/склад железа 35%.*Нет ремонтного узла/);assert.doesNotMatch(warning,/Цепочка подключена|партия|гематит/);
});
