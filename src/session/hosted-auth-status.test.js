import test from 'node:test';import assert from 'node:assert/strict';
import {hostedPreviewAuthStatus} from './colyseus-session.js';
const where={origin:'https://game.example',href:'https://game.example/?coop=online'},headers={'get':()=> 'application/json'};
test('only same-origin protected preview reports missing access cookie',async()=>{
 let called=0;const get=async(url,options)=>{called++;assert.equal(url.href,'https://game.example/preview-status');assert.equal(options.credentials,'same-origin');assert.equal(options.cache,'no-store');return {status:401,ok:false,headers};};
 assert.equal(await hostedPreviewAuthStatus(where.origin,where,get),'required');assert.equal(await hostedPreviewAuthStatus('http://127.0.0.1:2567',where,get),'unknown');assert.equal(called,1);
});
test('successful JSON health means authentication present; transport failure is never reported as missing credentials',async()=>{
 assert.equal(await hostedPreviewAuthStatus(where.origin,where,async()=>({status:200,ok:true,headers})),'valid');
 assert.equal(await hostedPreviewAuthStatus(where.origin,where,async()=>({status:404,ok:false,headers})),'unknown');
 assert.equal(await hostedPreviewAuthStatus(where.origin,where,async()=>{throw Error('offline');}),'unknown');
 assert.equal(await hostedPreviewAuthStatus(where.origin,where,async()=>({status:200,ok:true,headers:{get:()=> 'text/html'}})),'unknown');
});
