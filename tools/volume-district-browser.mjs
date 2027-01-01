import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {beginVolumeScreencast} from './volume-screencast.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {createPlanetVolume,naturalMouth,vdot,vsub,vnorm,vlength,vadd,vscale} from '../shared/simulation/planet-volume.js';
import {volumeGridGround} from '../shared/simulation/volume-chart.js';
import {unit,supply} from '../shared/simulation/factory.js';
import {volumeRaidDistrict} from '../shared/simulation/volume-combat.js';
import {baseThreat} from '../shared/simulation/surface-ecology.js';
import {physicalVolumeGridGround,volumeFootprintLevel,volumePlacementLevel,volumeUnitCenter,volumeDistanceToFootprint} from '../shared/simulation/volume-grid.js';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {createVolumePlayer} from '../shared/simulation/planet-volume-player.js';
import {RIFT_PROFILE} from '../shared/simulation/volume-rift-facility.js';
const mode=undefined;
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-district-'+label),chrome=process.env.CHROME_PATH;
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


 // Isolated QA scenario: decline to alter an ordinary campaign or wait two
 // minutes in the test. The machinery, physical coordinates, power supply,
 // raid and health changes nevertheless use the normal match/worker.
 const m=createMatch(0,7,{volume:true}),p=addPlayer(m,'local'),w=m.volumeWorld;
 const fixtureUnit=(id,kind,x,y,extra={})=>{const u={...unit(kind,x,y),volumeGrid:true,id,...extra};m.units.push(u);m.unitsById.set(id,u);return u;};
 const gen=fixtureUnit('qa-generator','machine',4064,3936),a=fixtureUnit('qa-furnace-a','furnace',4128,3936,{ore:8}),b=fixtureUnit('qa-furnace-b','furnace',4192,3936,{ore:8});supply(m.units);
 assert.ok([gen,a,b].every(u=>volumePlacementLevel(w,u)),'real placeable physical terrain');assert.ok(a.powered&&b.powered,'real remote power network');
 p.volumeActor=createVolumePlayer(w,{position:physicalVolumeGridGround(w,4608,4480,{accurate:true})});
 const focus=volumeRaidDistrict(m);assert.ok(focus?.remote&&focus.count>=2);const threat=baseThreat(m.units,0,{volume:true});m.volumeCombat.raidClock=threat.interval-18000;
 const save=serializeVolumeMatch(m);
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await call('Page.addScriptToEvaluateOnNewDocument',{source:"try{if(!localStorage.getItem('ashfall.volume.v2.7'))localStorage.setItem('ashfall.volume.v2.7',"+JSON.stringify(JSON.stringify(save))+");}catch{}"});
 await call('Page.navigate',{url:base+'/?world=volume&seed=7'});
 const warning=await until(()=>get("v.session&&s.snapshot.phase==='prepare'&&s.snapshot?.cave?.volumeRaidFocus?.remote&&!document.querySelector('#volume-raid-status').hidden&&({focus:s.snapshot.cave.volumeRaidFocus,text:document.querySelector('#volume-raid-status').textContent,phase:s.snapshot.phase})"),'real remote district warning',700);
 await shot('01-remote-district-warning');console.log('DISTRICT_WARNING',JSON.stringify(warning));
 const raid=await until(()=>get("s.snapshot.phase==='wave'&&Object.values(s.snapshot.volumeEnemies).some(e=>e.raid)&&({focus:s.snapshot.cave.volumeRaidFocus,raiders:Object.values(s.snapshot.volumeEnemies).filter(e=>e.raid),health:s.health,core:s.snapshot.coreHealth,gl:v.renderer.metrics.gl})"),'actual local raid spawn',500);
 assert.ok(raid.focus.remote&&raid.raiders.every(e=>vlength(vsub(e.position,raid.focus.position))<760));assert.equal(raid.gl,0);
 await shot('02-remote-fauna');console.log('DISTRICT_ACTUAL_RAID',JSON.stringify({focus:raid.focus,raiders:raid.raiders.map(e=>({id:e.id,position:e.position})),core:raid.core}));
 const hp=await until(()=>get("s.units.some(u=>u.id.startsWith('qa-')&&u.hp<u.maxHp)&&({units:s.units.filter(u=>u.id.startsWith('qa-')).map(u=>({id:u.id,hp:u.hp,max:u.maxHp})),core:s.snapshot.coreHealth,gl:v.renderer.metrics.gl})"),'actual remote infrastructure damage',1000);
 assert.equal(hp.gl,0);assert.equal(hp.core,150);await shot('03-remote-factory-damage');assert.deepEqual(errors,[]);console.log('DISTRICT_BROWSER_PASS',JSON.stringify({warning,hp,errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
