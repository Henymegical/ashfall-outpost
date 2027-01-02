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
