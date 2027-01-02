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
const dist=resolve(process.argv[2]||'dist-hosted-test'),out=resolve('.dot-reports/hosted-browser');await mkdir(out,{recursive:true});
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
 return {call,evaluate,errors,websockets,async login(url){await call('Page.navigate',{url});await until(()=>evaluate('!!document.querySelector("#key")'),label+' unauthorized login');assert.equal(await evaluate('document.querySelector("#key").type'),'password');await evaluate('document.querySelector("#key").value='+JSON.stringify(accessKey)+';document.querySelector("form").requestSubmit()');console.log('LOGIN_SUBMIT',label);return until(async()=>{const v=await evaluate('({invite:document.querySelector("#coop-invite")?.value,status:document.querySelector("#coop-status")?.textContent,error:document.querySelector(".error")?.textContent})');if(v.error)throw Error(label+' '+v.error);if(v.status?.startsWith('Не удалось'))throw Error(label+' '+v.status);return v.invite||false;},label+' online invite');},async shot(name){const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,name+'.png'),Buffer.from(r.data,'base64'));}};
}
try{
 const a=await open('desktop');const invite=await a.login(origin+'/?coop=online&seed=7');assert.equal(new URL(invite).origin,origin);const roomId=new URL(invite).searchParams.get('room');assert.ok(roomId);const room=matchMaker.getLocalRoomById(roomId);assert.ok(room);await until(()=>room.clients.length===1,'first real browser joined');
 const b=await open('mobile',true);const second=await b.login(invite);assert.equal(new URL(second).searchParams.get('room'),roomId);await until(()=>room.clients.length===2&&room.state.volumeActors.size===2,'second device joined');assert.ok(a.websockets.includes(101)&&b.websockets.includes(101),'actual same-origin websocket handshake in browser');
 const cookies=await a.call('Network.getCookies',{urls:[origin]});assert.ok(cookies.cookies.some(c=>c.name==='ashfall_preview'&&c.httpOnly&&c.sameSite==='Lax'));await until(()=>a.evaluate('!!document.querySelector("#game-status")?.textContent&&!!document.querySelector("canvas")'),'desktop game ready');await until(()=>b.evaluate('!!document.querySelector("#game-status")?.textContent&&!!document.querySelector("canvas")'),'mobile game ready');await wait(1000);
 if(hudQA){const {version}=JSON.parse(await readFile(resolve('package.json'),'utf8')),expected=version+' · '+fixtureRevision.slice(0,7);assert.equal(await a.evaluate('document.querySelector("#game-version").textContent'),expected);assert.equal(await b.evaluate('document.querySelector("#game-version").textContent'),expected);console.log('HOSTED_HUD_IDENTITY_PASS',expected);}
 const player=room.match.players.get(room.clients[0].sessionId),actor=player.volumeActor,before=actor.travel;assert.ok(Number.isFinite(before));await a.call('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyW',key:'w',windowsVirtualKeyCode:87});await until(()=>actor.travel>before+8,'hosted player authoritative movement',180);await a.call('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyW',key:'w',windowsVirtualKeyCode:87});
 await until(()=>JSON.parse(room.state.volumeActors.get(room.clients[0].sessionId)).travel>before+8,'movement replicated through schema');await a.shot('desktop-online');await b.shot('mobile-online');
 if(process.env.VOLUME_CAVE_PEER_QA==='1'){
  // Isolated browser QA only. Two legal occupied locations from the actual
  // cave geometry, no grants or changes to a normal save/campaign.
  const world=room.match.volumeWorld,first=[778.0771931280334,122.35117683860685,2679.604535297],raised=p=>vadd(p,vscale(vnorm(p),16)),options=[[841.511,120.916,2648.181],[735.481,123.9,2713.531],[779.552,192.643,2681.485]],second=options.find(p=>volumeCanOccupy(world,p)&&lineClearVolume(world,raised(first),raised(p)));assert.ok(second&&volumeCanOccupy(world,first));
  const ids=room.clients.map(c=>c.sessionId);assert.equal(ids.length,2);
  for(const [i,p] of [first,second].entries()){const player=room.match.players.get(ids[i]);clearVolumeActor(player);player.volumeActor=createVolumePlayer(world,{position:p,health:player.health,travel:player.volumeActor.travel});player.zone='volume';}
  await until(()=>ids.every(id=>volumeDepth(world,JSON.parse(room.state.volumeActors.get(id)).position)>100),'both actual cave actors replicated',400);
  const deep=browser=>browser.evaluate('document.querySelector("#game-status")?.textContent.includes("глубина")&&!document.querySelector("#volume-cave-map-open")?.hidden&&document.querySelector("#volume-cave-map")?.hidden&&!document.querySelector("#volume-cave-camera-toggle")&&!document.querySelector("#volume-stable-cave-camera")');
  await until(async()=>room.clients.length===2&&await deep(a)&&await deep(b),'both connected physical cave views with optional notebook',400);const connectedAtView=room.clients.length;
  await a.shot('desktop-cave-interior');await b.shot('mobile-cave-interior');
  for(const client of [a,b])await client.evaluate('document.querySelector("#volume-cave-map-open").click()');
  const opened=browser=>browser.evaluate('!document.querySelector("#volume-cave-map")?.hidden&&!document.querySelector("#volume-cave-map canvas")?.hidden');
  await until(async()=>await opened(a)&&await opened(b),'open optional notebook on desktop and touchscreen',200);
  if(await a.evaluate('!!document.querySelector("#coop-panel-toggle")')){
   const collapsed=browser=>browser.evaluate('document.querySelector("#coop-panel").hidden&&document.querySelector("#coop-panel-toggle").getAttribute("aria-expanded")==="false"');
   await until(async()=>await collapsed(a)&&await collapsed(b),'cave notebook remains unobstructed in both browsers',200);
   await a.evaluate('document.querySelector("#coop-panel-toggle").click()');assert.equal(await a.evaluate('document.querySelector("#coop-panel").hidden'),false);await a.evaluate('document.querySelector("#coop-panel-toggle").click()');assert.ok(await collapsed(a));console.log('HOSTED_CAVE_PANEL_PASS');
  }
  await wait(1000);await a.shot('desktop-cave-peer');await b.shot('mobile-cave-peer');
  assert.equal(connectedAtView,2);assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);console.log('HOSTED_CAVE_PEERS_PASS',JSON.stringify({depths:ids.map(id=>volumeDepth(world,room.match.players.get(id).volumeActor.position)),connectedAtView,clientsAfterCapture:room.clients.length,errors:[a.errors,b.errors]}));
 }
 if(process.env.VOLUME_RESTART_QA==='1'){
  const epoch=room.match.epoch,ids=room.clients.map(c=>c.sessionId);room.match.coreHealth=0;room.match.phase='lost';room.match.wave=4;
  await until(async()=>!await a.evaluate('document.querySelector("#game-result").hidden')&&!await b.evaluate('document.querySelector("#game-result").hidden'),'both real browser peers see defeated core');await a.shot('desktop-defeat');
  const at=await a.evaluate('(()=>{const r=document.querySelector("#restart").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');await a.call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...at});await a.call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...at});
  await until(async()=>room.match.epoch===epoch+1&&room.match.coreHealth===150&&room.match.phase==='prepare'&&await a.evaluate('document.querySelector("#game-result").hidden')&&await b.evaluate('document.querySelector("#game-result").hidden'),'same room fully restarted for both browsers');assert.deepEqual(room.clients.map(c=>c.sessionId),ids);assert.equal(room.match.wave,0);assert.equal(room.match.volumeWorld.edits.size,0);
  const actor2=room.match.players.get(ids[0]).volumeActor,travel=actor2.travel;await a.call('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyW',key:'w',windowsVirtualKeyCode:87});await until(()=>actor2.travel>travel+8,'fresh actor moves after epoch restart');await a.call('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyW',key:'w',windowsVirtualKeyCode:87});await a.shot('desktop-restarted');await b.shot('mobile-restarted');console.log('HOSTED_RESTART_PASS',JSON.stringify({epoch:room.match.epoch,core:room.match.coreHealth,clients:room.clients.length,phase:room.match.phase,wave:room.match.wave,moved:actor2.travel-travel}));
 }
 assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);console.log('HOSTED_BROWSER_PASS',JSON.stringify({clients:room.clients.length,actors:room.state.volumeActors.size,desktopHandshake:a.websockets,mobileHandshake:b.websockets,moved:actor.travel-before}));
}finally{for(const socket of sockets)socket.close();for(const browser of browsers)browser.kill();await preview.server.gracefullyShutdown(false);await wait(300);for(const profile of profiles)await rm(profile,{recursive:true,force:true}).catch(()=>{});}
