import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Client} from '@colyseus/sdk';
import {createHostedPreview} from './hosted.js';
import {createPreviewAuth,localReturnPath} from './hosted-auth.js';
import {ROOM_NAME,PROTOCOL_VERSION} from '../shared/protocol/index.js';
import {setTimeout as wait} from 'node:timers/promises';

test('hosted access cookies expire and cannot be forged, return paths stay local',()=>{
 let time=1000;const auth=createPreviewAuth({accessKey:'fixture-access-key',secret:'fixture-cookie-secret-32-characters-long',secure:true,clock:()=>time,ttlMs:3000});
 assert.equal(auth.verifyKey('fixture-access-key'),true);assert.equal(auth.verifyKey('incorrect'),false);
 const cookie=auth.cookie();assert.ok(cookie.includes('HttpOnly')&&cookie.includes('Secure'));const only=cookie.split(';')[0];assert.equal(auth.authenticated(only),true);assert.equal(auth.authenticated(only+'x'),false);time=5000;assert.equal(auth.authenticated(only),false);
 assert.equal(localReturnPath('//example.com'),'/');assert.equal(localReturnPath('/?world=volume&room=abc'),'/?world=volume&room=abc');
 assert.equal(auth.sameOrigin('https://ashfall.test','ashfall.test'),true);assert.equal(auth.sameOrigin('https://other.test','ashfall.test'),false);
});

test('protected hosted preview blocks static and matchmaking without login; two real SDK clients join same room after login',{timeout:20000},async t=>{
 const dist=await mkdtemp(join(tmpdir(),'ashfall-hosted-test-'));await writeFile(join(dist,'index.html'),'<html><head></head><body>EXOSTRATUM TEST</body></html>');await writeFile(join(dist,'fixture.js'),'// fixture');
 const commit='a'.repeat(40),version=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8')).version;
 const preview=createHostedPreview({accessKey:'fixture-access-key',secret:'fixture-cookie-secret-32-characters-long',secure:false,dist,gracefullyShutdown:false,buildCommit:commit});
 await preview.listen(0,'127.0.0.1');t.after(async()=>{await preview.server.gracefullyShutdown(false);await rm(dist,{recursive:true,force:true});});
 const origin='http://127.0.0.1:'+preview.transport.server.address().port,roomPath='/matchmake/create/'+ROOM_NAME,options={world:'volume',version:PROTOCOL_VERSION,seed:7};
 const post=(path,body,headers={})=>fetch(origin+path,{method:'POST',headers:{Origin:origin,...headers},body,redirect:'manual'});
 const health=await fetch(origin+'/healthz');assert.equal(health.status,200);assert.equal(await health.text(),'ok');assert.equal(health.headers.get('x-exostratum-version'),version);assert.equal(health.headers.get('x-exostratum-commit'),commit.slice(0,7));
 const release=await fetch(origin+'/release-info');assert.equal(release.status,200);assert.equal(release.headers.get('cache-control'),'private, no-store');assert.deepEqual(await release.json(),{version,commit:commit.slice(0,7)});
 assert.equal((await fetch(origin+'/')).status,401);assert.equal((await fetch(origin+'/fixture.js')).status,401);assert.equal((await fetch(origin+'/preview-status')).status,401);assert.equal((await fetch(origin+'/release-info/extra')).status,401);
 assert.equal((await post(roomPath,JSON.stringify(options),{'Content-Type':'application/json'})).status,401);
 const login=await post('/login',new URLSearchParams({key:'fixture-access-key',next:'/?world=volume&coop=online'}));assert.equal(login.status,303);assert.equal(login.headers.get('location'),'/?world=volume&coop=online');
 const cookie=login.headers.get('set-cookie').split(';')[0];assert.ok(cookie);
 const recoveryDenied=await fetch(origin+'/reconnect-auth');assert.equal(recoveryDenied.status,401);const recovery=await fetch(origin+'/reconnect-auth',{headers:{Cookie:cookie}});assert.equal(recovery.status,200);assert.ok((await recovery.text()).includes('Доступ восстановлен'));
 const page=await fetch(origin+'/',{headers:{Cookie:cookie}});assert.equal(page.status,200);assert.ok((await page.text()).includes('exostratum-build-commit\" content=\"'+commit+'\"'));const status=()=>fetch(origin+'/preview-status',{headers:{Cookie:cookie}}).then(r=>r.json());assert.deepEqual(await status(),{rooms:0,connected:0,protocol:PROTOCOL_VERSION,commit});
 assert.equal((await post(roomPath,JSON.stringify(options),{Cookie:cookie,Origin:'https://other.test','Content-Type':'application/json'})).status,403);
 const a=await new Client(origin,{headers:{Cookie:cookie,Origin:origin}}).create(ROOM_NAME,options);
 const b=await new Client(origin,{headers:{Cookie:cookie,Origin:origin}}).joinById(a.roomId,options);
 for(let i=0;i<100&&a.state?.volumeActors?.size!==2;i++)await wait(30);
 assert.equal(a.state.volumeActors.size,2);assert.equal(b.roomId,a.roomId);const active=await status();assert.equal(active.rooms,1);assert.equal(active.connected,2);assert.equal(active.protocol,PROTOCOL_VERSION);assert.ok(!('roomId' in active)&&!('players' in active));await a.leave();await b.leave();
 for(let i=0;i<100&&(await status()).rooms!==0;i++)await wait(30);assert.deepEqual(await status(),{rooms:0,connected:0,protocol:PROTOCOL_VERSION,commit});
});
