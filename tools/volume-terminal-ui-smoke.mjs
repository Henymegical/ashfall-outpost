import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {unit,supply} from '../shared/simulation/factory.js';
import {VOLUME_FIELD_GEAR} from '../shared/simulation/volume-field-gear.js';
import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {createPlanetVolume,vsub,vnorm,vlength,vadd,vscale} from '../shared/simulation/planet-volume.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-terminal-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'exostratum-volume-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png'};
const server=createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://localhost').pathname,f=resolve(root,'.'+decodeURIComponent(path==='/'?'/index.html':path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}let data=await readFile(f);
 if(/[/\\]assets[/\\]index-[^/\\]+\.js$/.test(f))data=Buffer.from(data.toString('utf8').replace(/new ([\w$]+)\.Game\(\{type:\1\.AUTO,parent:"game"/,'window.__ashTestGame=new $1.Game({type:$1.AUTO,parent:"game"'));
 res.setHeader('content-type',mime[extname(f)]||'application/octet-stream');res.end(data);
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const browser=spawn(chrome,['--headless=new',...(process.env.VOLUME_GPU_QA==='1'&&process.platform==='win32'?['--enable-gpu','--use-angle=d3d11']:[]),'--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{stdio:'ignore',windowsHide:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let socket;
try{
 let port;for(let i=0;i<80;i++){try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];if(port)break;}catch{}await wait(250);}
 assert.ok(port);if(process.env.VOLUME_GPU_QA==='1')await volumeBrowserGpu(port);const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});let id=0;const pending=new Map(),errors=[];
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);console.log('JSERROR',errors.at(-1));}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},60000).unref();});
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return "+expression+"})()");
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 const state=()=>get("({position:v.actor.position,frame:v.actor.frame,depth:v.world.radius-Math.hypot(...v.actor.position),yaw:v.yaw,camera:v.camera,travel:v.actor.travel,edits:v.world.edits.size,units:s.units.map(p=>({kind:p.kind,x:p.x,y:p.y,powered:p.powered})),metrics:v.renderer.metrics,mode:s.volumeMode,status:document.querySelector('#game-status').textContent})");
 const until=async(fn,label,max=400)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 // The new UI uses real game data and real pause state, not a static mockup.
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 if(process.env.VOLUME_FIELD_GEAR_QA==='1'){
  const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'local'),generator={...unit('machine',3008,2944),volumeGrid:true};
  m.units.push(generator);m.unitsById.set('field-gear-browser-generator',generator);supply(m.units);assert.ok(m.units.find(p=>p.kind==='relay').powered);
  Object.assign(m.research.volume,{handMined:8,depth:150,returnedSurveys:1});
  for(const [k,n] of Object.entries(VOLUME_FIELD_GEAR.cutter.cost))a.bag[k]=n;
  // Isolated fixture certifies the prior survey. The actual survey itself
  // is exercised by the ordinary cave route, mining and save/return tests.
  const raw=serializeVolumeMatch(m);await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('gearFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('gearFixture','1');}`});
 }
 await call('Page.navigate',{url:base+'/?cameraLegacy=1&seed=7'});
 await until(async()=>{const p=await state();return p?.metrics?.chunks>=8&&await get('v.session&&s.snapshot&&v.natureMetrics?.views>100')&&p;},'game and HUD ready',700);await wait(700);
 assert.equal(await evaluate('document.querySelectorAll("#slots .slot").length'),16);assert.ok(await evaluate('document.fonts.check("16px ExostratumDisplay")'));await shot('01-terminal-hud');
 if(process.env.VOLUME_DEV_CAMERA_QA==='1'){
  const before=await get('({yaw:v.camera.yaw,pitch:v.camera.pitch,normalYaw:v.yaw,pos:v.actor.position,edits:v.world.edits.size})');
  assert.equal(await get('v.devCamera.enabled'),false);
  await evaluate('document.querySelector("#volume-dev-camera").click()');await until(()=>get('v.devCamera.enabled'),'DEV mode enabled');
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:640,y:390,button:'middle',buttons:4,clickCount:1});
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:850,y:235,buttons:4});
  await until(()=>get('v.devCamera.dragging&&v.camera.pitch<.35&&Math.abs(v.camera.yaw-v.yaw)>.8'),'actual middle drag changes yaw and horizon');
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:850,y:235,button:'middle',buttons:0,clickCount:1});
  await until(()=>get('!v.devCamera.dragging'),'release stops free orbit');await shot('01a-dev-horizon');
  const moved=await get('({yaw:v.camera.yaw,pitch:v.camera.pitch,normalYaw:v.yaw,pos:v.actor.position,edits:v.world.edits.size})');
  assert.equal(moved.normalYaw,before.normalYaw);assert.equal(moved.edits,before.edits);
  const movement=await get('({position:v.actor.position,travel:Object.values(s.snapshot.volumeActors)[0].travel,right:v.camera.right,up:v.camera.up})');
  await call('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyW',key:'w',windowsVirtualKeyCode:87});
  await until(()=>get('Object.values(s.snapshot.volumeActors)[0].travel>'+ (movement.travel+16)),'real movement after free orbit');
  await call('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyW',key:'w',windowsVirtualKeyCode:87});
  const end=await get('Object.values(s.snapshot.volumeActors)[0].position'),delta=end.map((x,i)=>x-movement.position[i]),dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0);
  assert.ok(dot(delta,movement.up)>1&&Math.abs(dot(delta,movement.right))<Math.hypot(...delta)*.3,'W follows actual camera forward, not old 90 degree orbit');
  await call('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyS',key:'s',windowsVirtualKeyCode:83});await until(()=>get('Math.hypot(...Object.values(s.snapshot.volumeActors)[0].position.map((x,i)=>x-'+JSON.stringify(movement.position)+'[i]))<12'),'reverse returns to UI fixture');await call('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyS',key:'s',windowsVirtualKeyCode:83});

  await evaluate('document.querySelector("#volume-dev-camera").click()');await until(()=>get('!v.devCamera.enabled&&Math.abs(v.camera.pitch-Math.PI/4)<.001&&Math.abs(v.camera.yaw-v.yaw)<.001'),'ordinary view restored');
  await shot('01b-normal-camera-restored');console.log('VOLUME_DEV_CAMERA_PASS',JSON.stringify({before,moved,restored:true}));
 }

 await evaluate('document.querySelector("#bag").click()');await until(()=>evaluate('!document.querySelector("#shade").hidden&&document.querySelectorAll("#cards .slot").length===16'),'actual inventory');await shot('02-terminal-inventory');
 await evaluate('document.querySelector("#craft-tab").click()');await until(()=>evaluate('!document.querySelector("#craft-page").hidden&&document.querySelectorAll("#recipe-list button").length>0'),'actual recipe catalog');await shot('03-terminal-crafting');
 await evaluate('document.querySelector("#journal-tab").click()');await until(()=>evaluate('!document.querySelector("#journal-page").hidden'),'actual journal');if(process.env.VOLUME_PROGRAMME_QA==='1'){
  assert.equal(await evaluate('document.querySelectorAll("#journal-goals .journal-goal").length'),18);
  const guidance=await evaluate(`(()=>{const card=document.querySelector('[data-journal-focus]'),focus=document.querySelector('.journal-goal.current');if(!card||!focus)return null;return {number:Number(card.dataset.journalFocus),title:card.querySelector('strong').textContent,requirement:card.querySelector('.journal-next-requirement span').textContent,action:card.querySelector('p').textContent,visible:card.getBoundingClientRect().width>0,selected:focus.querySelector('strong').textContent};})()`);
  assert.ok(guidance?.visible&&guidance.title===guidance.selected&&guidance.action.length>15);if(process.env.VOLUME_FIELD_GEAR_QA!=='1'){assert.equal(guidance.number,1);assert.ok(guidance.action.includes('F'));}console.log('VOLUME_JOURNAL_GUIDANCE_PASS',JSON.stringify(guidance));
  assert.ok(await evaluate('document.querySelector("#journal-goals").textContent.includes("Геологоразведка")&&!document.querySelector("#journal-goals").textContent.includes("подъёмник")'));
 }await shot('04-terminal-journal');await evaluate('document.querySelector("#close").click()');
 const crate=await get('(()=>{const p=s.units.find(p=>p.kind==="crate");return {x:p.view.x,y:p.view.y};})()');let target=null;
 for(const [dx,dy] of [[0,-8],[0,-15],[0,-22],[0,-28],[-8,-12],[8,-12],[0,0]]){const pos={x:crate.x+dx,y:crate.y+dy};await call('Input.dispatchMouseEvent',{type:'mouseMoved',...pos});await wait(180);if(await get('s.targetUnit()?.kind==="crate"')){target=pos;break;}}
 assert.ok(target,'true crate collision visible');await call('Input.dispatchMouseEvent',{type:'mousePressed',...target,button:'right',buttons:2,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...target,button:'right',buttons:0,clickCount:1});await until(()=>evaluate('!document.querySelector("#machine-page").hidden&&!document.querySelector("#shade").hidden'),'actual storage inspection');await shot('04a-terminal-machine');await evaluate('document.querySelector("#close").click()');
 if(process.env.VOLUME_PROGRAMME_QA==='1'){
  // Reach the physical starter relay by ordinary movement before opening it.
  const goal=await get('(()=>{const p=s.units.find(p=>p.kind==="relay");return p.volumeApprox})()');assert.ok(goal);
  const held=new Set(),press=async(k,down)=>call('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code:'Key'+k,key:k.toLowerCase(),windowsVirtualKeyCode:k.charCodeAt(0)}),keys=async(next)=>{for(const k of [...held])if(!next.includes(k)){await press(k,false);held.delete(k);}for(const k of next)if(!held.has(k)){await press(k,true);held.add(k);}};
  const dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0);let reached=false;
  for(let i=0;i<180;i++){const p=await state(),d=vsub(goal,p.position),h=vsub(d,vscale(p.frame.up,dot(d,p.frame.up)));if(vlength(h)<80){reached=true;break;}const c=Math.cos(p.yaw),r=Math.sin(p.yaw),right=vadd(vscale(p.frame.right,c),vscale(p.frame.forward,r)),forward=vadd(vscale(p.frame.forward,c),vscale(p.frame.right,-r)),x=dot(h,right),y=dot(h,forward);await keys((Math.abs(x)>.42*Math.abs(y)?(x<0?'A':'D'):'')+(Math.abs(y)>.42*Math.abs(x)?(y<0?'S':'W'):''));await wait(80);}
  await keys('');assert.ok(reached,'approached actual relay');
  const relay=await get('(()=>{const p=s.units.find(p=>p.kind==="relay");return {x:p.view.x,y:p.view.y};})()');let point=null;
  for(const [dx,dy] of [[0,-10],[0,-25],[0,-40],[0,-55],[-20,-20],[20,-20],[0,0]]){const pos={x:relay.x+dx,y:relay.y+dy};await call('Input.dispatchMouseEvent',{type:'mouseMoved',...pos});await wait(180);if(await get('s.targetUnit()?.kind==="relay"')){point=pos;break;}}
  assert.ok(point,'physical relay picked under cursor');await call('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'right',buttons:2,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'right',buttons:0,clickCount:1});
  await until(()=>evaluate('!document.querySelector("#research-checklist")?.hidden&&document.querySelectorAll("#research-list h4").length===18'),'real relay programme');
  assert.equal(await evaluate('!!document.querySelector("#machine-rocket")||!!document.querySelector("#machine-scanner")'),false);
  assert.ok(await evaluate('!document.querySelector("#machine-action-hint").textContent.includes("Сканер")&&document.querySelectorAll("#research-list details[open]").length===1'));
  await evaluate('document.querySelector("#research-list details:not([open]) summary").click()');assert.equal(await evaluate('document.querySelectorAll("#research-list details[open]").length'),2);
  await evaluate('document.querySelectorAll("#research-list details[open]")[0].querySelector("summary").click()');

  await shot('04b-field-programme');console.log('VOLUME_FIELD_PROGRAMME_UI_PASS');
  if(process.env.VOLUME_FIELD_GEAR_QA==='1'){
   assert.equal(await get('s.gear.cutter'),0);await until(()=>evaluate('!document.querySelector("[data-gear=cutter]").disabled&&document.querySelector("[data-gear=suit]").disabled'),'real field recipe readiness');
   await shot('04c-field-gear-ready');await evaluate('document.querySelector("[data-gear=cutter]").click()');
   const gear=await until(()=>get('s.gear.cutter===1&&({gear:s.gear,bag:s.snapshot.bag})'),'actual authoritative cutter install');
   for(const k of Object.keys(VOLUME_FIELD_GEAR.cutter.cost))assert.equal(gear.bag[k],0);
   await until(()=>evaluate('document.querySelector("[data-gear=cutter]")?.disabled&&document.querySelector("[data-gear=cutter]").textContent.includes("установлено")'),'rendered installed module is disabled');await shot('04d-field-gear-installed');
   await evaluate('document.querySelector("#close").click()');
   await until(()=>evaluate('JSON.parse(localStorage.getItem("ashfall.volume.v2.7"))?.players?.local?.gear?.cutter===1'),'worker persisted installed gear');
   await call('Page.reload');await until(()=>get('v.session&&s.snapshot&&s.gear.cutter===1'),'installed cutter survives reload');
   console.log('VOLUME_FIELD_GEAR_PASS',JSON.stringify({gear:gear.gear,paid:Object.keys(VOLUME_FIELD_GEAR.cutter.cost),restored:true}));
  }else await evaluate('document.querySelector("#close").click()');
 }

 await evaluate('document.querySelector("#exostratum-menu-toggle").click()');await until(()=>get('v.menuOpen&&s.snapshot'),'pause open');await wait(300);const frozen=await get('s.snapshot.time');await wait(400);assert.equal(await get('s.snapshot.time'),frozen,'authoritative solo clock is actually paused');await shot('05-terminal-pause');await evaluate('document.querySelector("#terminal-save").click()');await until(()=>evaluate('document.querySelector("#pause-notice").textContent==="Сохранено локально"'),'confirmed worker save');
 await evaluate('document.querySelector("[data-menu-page=graphics]").click()');await until(()=>evaluate('!document.querySelector("[data-menu-content=graphics]").hidden'),'graphics panel');await evaluate('document.querySelector("[data-effect=grade]").click()');await until(()=>get('v.camera.grade'),'real graphics toggle');await shot('06-terminal-settings');await evaluate('document.querySelector("#terminal-graphics-reset").click()');await until(()=>get('!v.camera.grade'),'graphics reset');
 await evaluate('document.querySelector("[data-menu-page=controls]").click()');await until(()=>evaluate('!document.querySelector("[data-menu-content=controls]").hidden'),'controls panel');await shot('07-terminal-controls');await evaluate('document.querySelector("#pause-close").click()');await until(()=>get('!v.menuOpen&&s.snapshot.time>'+frozen),'resume authoritative game');
 await call('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});await wait(600);if(!await get('v.touchEnabled'))await evaluate('document.querySelector("#touch-controls-toggle").click()');await until(()=>get('v.touchEnabled'),'actual landscape touch controls');await shot('08-terminal-mobile-hud');
 await evaluate('document.querySelector("#exostratum-menu-toggle").click()');await until(()=>get('v.menuOpen'),'mobile pause');await shot('09-terminal-mobile-pause');await evaluate('document.querySelector("[data-menu-page=graphics]").click()');await shot('10-terminal-mobile-settings');await evaluate('document.querySelector("#pause-close").click()');
 await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await wait(600);await shot('11-terminal-portrait-hud');assert.ok(await evaluate('(()=>{const a=document.querySelector("#vitals").getBoundingClientRect(),b=document.querySelector("#right").getBoundingClientRect();return a.right<=b.left+1;})()'),'portrait HUD and controls do not overlap');
 await evaluate('document.querySelector("#bag").click()');await until(()=>evaluate('!document.querySelector("#shade").hidden'),'portrait inventory');await shot('12-terminal-portrait-inventory');await evaluate('document.querySelector("#close").click()');
 const resumed=await get('s.snapshot.time');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Emulation.setTouchEmulationEnabled',{enabled:false});await call('Page.navigate',{url:base+'/?cameraLegacy=1&seed=7&coop=local'});
 await until(async()=>{const p=await state();return p?.metrics?.chunks>=8&&await get('v.session&&s.snapshot')&&await evaluate('document.querySelector("#terminal-save").hidden')&&p;},'shared session UI ready');await evaluate('document.querySelector("#exostratum-menu-toggle").click()');const live=await get('s.snapshot.time');await until(()=>get('v.menuOpen&&s.snapshot.time>'+live),'cooperative menu does not pause world');assert.ok(await evaluate('document.querySelector("#pause-status").textContent.includes("продолжает жить")'));await shot('13-terminal-coop-menu');
 assert.deepEqual(errors,[]);console.log('VOLUME_TERMINAL_UI_PASS',JSON.stringify({frozen,resumed,coopContinues:true,errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
