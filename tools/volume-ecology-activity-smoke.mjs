import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {beginVolumeScreencast} from './volume-screencast.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {projectPlanetPoint,planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {createUndergroundHead} from '../shared/simulation/volume-underground-head.js';
import {volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {createPlanetVolume,naturalMouth,starterGeologyBodies,planetSurfaceRadius,vdot,vsub,vnorm,vlength,vadd,vscale} from '../shared/simulation/planet-volume.js';
import {physicalVolumeGridGround as volumeGridGround} from '../shared/simulation/volume-grid.js';
import {unit} from '../shared/simulation/factory.js';
const mode=process.env.VOLUME_COOP,resumeFile=process.env.VOLUME_ECOLOGY_RESUME,resume=JSON.parse(await readFile(resumeFile,'utf8'));assert.ok(resume?.haul?.head&&!resume.haul.head.enabled&&resume.haul.capsule.mode==='upper'&&Object.values(resume.haul.head.buffer).every(n=>!n),'genuine drained idle head checkpoint');
// Clock-only test fixture: simulate a recently disturbed settlement close to
// its former raid threshold; retain the genuine terrain, fauna and infrastructure.
resume.combat.raidClock=209900;
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-first-mine-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'ashfall-volume-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png'};
const server=createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://localhost').pathname,f=resolve(root,'.'+decodeURIComponent(path==='/'?'/index.html':path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}let data=await readFile(f);
 if(/[/\\]assets[/\\]index-[^/\\]+\.js$/.test(f))data=Buffer.from(data.toString('utf8').replace(/new ([\w$]+)\.Game\(\{type:\1\.AUTO,parent:"game"/,'window.__ashTestGame=new $1.Game({type:$1.AUTO,parent:"game"'));
 res.setHeader('content-type',mime[extname(f)]||'application/octet-stream');res.end(data);
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const reserve=createServer();await new Promise(r=>reserve.listen(0,'127.0.0.1',r));const debugPort=reserve.address().port;await new Promise(r=>reserve.close(r));
const browser=spawn(chrome,['--headless=new',...(process.env.VOLUME_GPU_QA==='1'&&process.platform==='win32'?['--enable-gpu','--use-angle=d3d11']:[]),'--remote-debugging-port='+debugPort,'--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{stdio:'ignore',windowsHide:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let socket;
try{
 let port;for(let i=0;i<200;i++){try{const r=await fetch('http://127.0.0.1:'+debugPort+'/json/version');if(r.ok){port=debugPort;break;}}catch{}await wait(250);}
 assert.ok(port);if(process.env.VOLUME_GPU_QA==='1')await volumeBrowserGpu(port);const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});let id=0;const pending=new Map(),errors=[];
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);console.log('JSERROR',errors.at(-1));}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},60000).unref();});
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return "+expression+"})()");
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 const state=()=>get("({position:v.actor.position,frame:v.actor.frame,depth:v.world.radius-Math.hypot(...v.actor.position),yaw:v.yaw,camera:v.camera,travel:v.actor.travel,edits:v.world.edits.size,phase:s.snapshot?.phase,core:s.snapshot?.coreHealth,health:v.actor.health,units:s.units.map(p=>({kind:p.kind,x:p.x,y:p.y,powered:p.powered})),metrics:v.renderer.metrics,mode:s.volumeMode,status:document.querySelector('#game-status').textContent})");
 const until=async(fn,label,max=400)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const press=async(code,down=true)=>call('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code:code.length===1?'Key'+code:code,key:code.length===1?code.toLowerCase():code,windowsVirtualKeyCode:code.length===1?code.charCodeAt(0):code==='Escape'?27:0});
 const tap=async(code)=>{await press(code);await press(code,false);await wait(130);};
 const pointer=async(p,type='mouseMoved',extra={})=>call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...extra});
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});let preload;if(resume)preload=await call('Page.addScriptToEvaluateOnNewDocument',{source:'if(location.origin==='+JSON.stringify(base)+')localStorage.setItem("ashfall.volume.v2.7",'+JSON.stringify(JSON.stringify(resume))+')'});await call('Page.navigate',{url:base+'/?world=volume&seed=7'+(mode?'&coop='+mode:'')});
 const start=await until(async()=>{const p=await state();return p?.metrics?.chunks>=8&&await get('!!v.session&&!!s.snapshot')&&p;},'actual Planet scene and 3D terrain');
 if(preload)await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:preload.identifier});assert.equal(start.mode,true);assert.ok(start.metrics.triangles>0);await shot('01-ashfall-volume');console.log('start',JSON.stringify(start));

 const oldWave=await get('s.snapshot.wave');const idle=await get('({phase:s.snapshot.phase,wave:s.snapshot.wave,remaining:s.snapshot.nextWaveAt-s.snapshot.time,pressure:s.snapshot.threatLevel})');assert.ok(idle.remaining>180000&&idle.phase!=='wave');await shot('02-quiet-camp');await wait(1500);assert.equal(await get('s.snapshot.wave'),oldWave);assert.ok(await get('s.snapshot.nextWaveAt-s.snapshot.time')>180000);console.log('QUIET_CAMP_PASS',JSON.stringify(idle));
 await until(()=>evaluate("!document.querySelector('[data-haul-action=head-toggle]').hidden"),'near mounted cutter');await evaluate("document.querySelector('[data-haul-action=head-toggle]').click()");await until(()=>get('s.snapshot.volumeHaul.head.enabled'),'real cutter started');
 const active=await until(()=>get("s.snapshot.phase==='wave'&&Object.values(s.snapshot.volumeEnemies??{}).some(e=>e.raid)&&({phase:s.snapshot.phase,wave:s.snapshot.wave,head:s.snapshot.volumeHaul.head.process,raiders:Object.values(s.snapshot.volumeEnemies).filter(e=>e.raid).length})"),'actual working source provokes real raid',800);assert.equal(active.wave,oldWave+1);assert.ok(active.raiders>=2);await shot('03-real-disturbance');console.log('WORKING_SOURCE_RAID',JSON.stringify(active));
 await evaluate("document.querySelector('[data-haul-action=head-toggle]').click()");await until(()=>get('!s.snapshot.volumeHaul.head.enabled'),'real cutter stopped');const after=await get("({wave:s.snapshot.wave,phase:s.snapshot.phase,remaining:Object.values(s.snapshot.volumeEnemies??{}).filter(e=>e.raid).length})");assert.equal(after.wave,active.wave);assert.ok(after.remaining>0||after.phase==='prepare','a real wave remains active or the fortified base has completed it');await shot('04-source-stopped');assert.deepEqual(errors,[]);console.log('VOLUME_ECOLOGY_ACTIVITY_PASS',JSON.stringify({oldWave,active,after,errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
