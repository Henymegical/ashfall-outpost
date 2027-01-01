import {createVolumePlayer,volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {clearVolumeActor} from '../shared/simulation/volume-match.js';
import {lineClearVolume} from '../shared/simulation/volume-combat.js';
import {vadd,vscale,vnorm,volumeDepth} from '../shared/simulation/planet-volume.js';
import {createHostedPreview} from '../server/hosted.js';
import {matchMaker} from '@colyseus/core';
import {randomBytes} from 'node:crypto';
import {mkdtemp,readFile,rm,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
import assert from 'node:assert/strict';
const chrome=process.env.CHROME_PATH;if(!chrome)throw Error('CHROME_PATH required');
const dist=resolve(process.argv[2]||'dist-hosted-test'),out=resolve('.dot-reports/hosted-auth-recovery');await mkdir(out,{recursive:true});
const accessKey=randomBytes(24).toString('base64url'),secret=randomBytes(32).toString('base64url');
const hudQA=process.env.VOLUME_HUD_IDENTITY_QA==='1',fixtureRevision='0123456789abcdef0123456789abcdef01234567';if(hudQA)process.env.RENDER_GIT_COMMIT=fixtureRevision;
const preview=createHostedPreview({accessKey,secret,secure:false,dist,gracefullyShutdown:false});await preview.listen(0,'127.0.0.1');const origin='http://127.0.0.1:'+preview.transport.server.address().port;
const profiles=[],browsers=[],sockets=[];
preview.transport.server.on('request',(req,res)=>{res.on('finish',()=>{if(req.method==='POST'||res.statusCode>=400&&req.url==='/')console.log('HTTP',req.method,req.url?.split('?')[0],res.statusCode,req.headers.origin??'absent');});});
const until=async(fn,label,max=600)=>{for(let i=0;i<max;i++){const value=await fn();if(value)return value;await wait(150);}throw Error('Timeout '+label);};
async function open(label,mobile=false){
 const profile=await mkdtemp(join(tmpdir(),'ashfall-hosted-browser-'));profiles.push(profile);
 const browser=spawn(chrome,['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--disable-background-networking','--disable-background-timer-throttling','--disable-renderer-backgrounding','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{stdio:'ignore'});browsers.push(browser);
 const port=await until(async()=>{try{return(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];}catch{return false;}},label+' Chrome',100);
 const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json(),socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);sockets.push(socket);await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});
 let seq=0;const pending=new Map(),errors=[],websockets=[];socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);}else if(m.method==='Network.webSocketHandshakeResponseReceived'){websockets.push(m.params.response.status);}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));setTimeout(()=>{if(pending.delete(id))reject(Error('CDP timeout '+method));},60000).unref();});
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 await call('Page.enable');await call('Runtime.enable');await call('Network.enable');await call('Emulation.setDeviceMetricsOverride',{width:mobile?844:process.env.VOLUME_CAVE_PEER_QA==='1'?960:1280,height:mobile?390:process.env.VOLUME_CAVE_PEER_QA==='1'?600:800,deviceScaleFactor:1,mobile});if(mobile)await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
 return {port,call,evaluate,errors,websockets,async login(url){await call('Page.navigate',{url});await until(()=>evaluate('!!document.querySelector("#key")'),label+' unauthorized login');assert.equal(await evaluate('document.querySelector("#key").type'),'password');await evaluate('document.querySelector("#key").value='+JSON.stringify(accessKey)+';document.querySelector("form").requestSubmit()');console.log('LOGIN_SUBMIT',label);return until(async()=>{const v=await evaluate('({invite:document.querySelector("#coop-invite")?.value,status:document.querySelector("#coop-status")?.textContent,error:document.querySelector(".error")?.textContent})');if(v.error)throw Error(label+' '+v.error);if(v.status?.startsWith('Не удалось'))throw Error(label+' '+v.status);return v.invite||false;},label+' online invite');},async shot(name){const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,name+'.png'),Buffer.from(r.data,'base64'));}};
}
try{
 const a=await open('desktop');const invite=await a.login(origin+'/?coop=online&seed=7'),roomId=new URL(invite).searchParams.get('room'),room=matchMaker.getLocalRoomById(roomId);assert.ok(room);
 await until(()=>room.clients.length===1,'actual protected browser joined');const id=room.clients[0].sessionId;await until(()=>a.evaluate('!!document.querySelector("#game-status")?.textContent'),'world ready');
 const originalBag={...room.match.players.get(id).bag},connected=()=>room.clients.length===1&&room.match.players.get(id)?.connected;
 const socket=()=>[...preview.transport.wss.clients].find(w=>w.readyState===1);
 // Fault injection in this isolated test only; the valid cookie must keep the seat.
 const firstHandshake=a.websockets.length;socket().terminate();await until(async()=>a.websockets.length>firstHandshake&&connected()&&await a.evaluate('document.querySelector("#coop-status").textContent.includes("Кооператив")'),'valid-cookie browser reconnect',250);
 assert.deepEqual(room.match.players.get(id).bag,originalBag);assert.equal(room.clients[0].sessionId,id);
 console.log('HOSTED_COOKIE_VALID_RECONNECT_PASS');
 // Simulate an actual expired/lost access cookie; not a bypass of authorization.
 const authHandshake=a.websockets.length;await a.call('Network.deleteCookies',{name:'ashfall_preview',url:origin});socket().terminate();
 await until(()=>a.evaluate('document.querySelector("#coop-status").textContent.includes("Доступ истёк")&&!document.querySelector("#coop-reauth").hidden'),'actual access-expired status',250);
 await wait(1000);assert.ok(await a.evaluate('document.querySelector("#coop-status").textContent.includes("Доступ истёк")&&!document.querySelector("#coop-reauth").hidden'));assert.equal(room.match.players.get(id)?.connected,false);const link=await a.evaluate('({href:document.querySelector("#coop-reauth").href,target:document.querySelector("#coop-reauth").target})');assert.equal(new URL(link.href).origin,origin);assert.equal(new URL(link.href).pathname,'/login');assert.equal(new URL(link.href).searchParams.get('next'),'/reconnect-auth');assert.equal(link.target,'_blank');await a.shot('auth-lost');
 const target=await a.evaluate('(()=>{const r=document.querySelector("#coop-reauth").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()');await a.call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...target});await a.call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...target});
 const tab=await until(async()=>{const pages=await(await fetch('http://127.0.0.1:'+a.port+'/json/list')).json();return pages.find(p=>p.type==='page'&&p.url.startsWith(origin+'/login'));},'separate same-origin login tab',200);
 const ws=new WebSocket(tab.webSocketDebuggerUrl);sockets.push(ws);await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});let tid=0;const queued=new Map();ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=queued.get(m.id);queued.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}});const tc=(method,params={})=>new Promise((resolve,reject)=>{const i=++tid;queued.set(i,{resolve,reject});ws.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(queued.delete(i))reject(Error('CDP timeout '+method));},30000).unref();});const te=async expression=>{const r=await tc('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value;};
 await tc('Page.enable');await tc('Runtime.enable');await until(()=>te('!!document.querySelector("#key")'),'real login form',100);assert.equal(await te('document.querySelector("#key").type'),'password');await te('document.querySelector("#key").value='+JSON.stringify(accessKey)+';document.querySelector("form").requestSubmit()');
 await until(()=>te('document.body?.textContent?.includes("Доступ восстановлен")'),'authenticated return page',250);
 await until(async()=>a.websockets.length>authHandshake&&connected()&&await a.evaluate('document.querySelector("#coop-status").textContent.includes("Кооператив")&&document.querySelector("#coop-reauth").hidden'),'same original player restored after actual authentication',250);
 assert.equal(room.clients[0].sessionId,id);assert.deepEqual(room.match.players.get(id).bag,originalBag);assert.deepEqual(a.errors,[]);await a.shot('auth-restored');console.log('HOSTED_AUTH_RECOVERY_BROWSER_PASS',JSON.stringify({sameSeat:true,inventoryPreserved:true,clients:room.clients.length,errors:a.errors}));
}finally{for(const socket of sockets)socket.close();for(const browser of browsers)browser.kill();await preview.server.gracefullyShutdown(false);await wait(300);for(const profile of profiles)await rm(profile,{recursive:true,force:true}).catch(()=>{});}
