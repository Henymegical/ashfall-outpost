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
import {unit} from '../shared/simulation/factory.js';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {createVolumePlayer} from '../shared/simulation/planet-volume-player.js';
import {RIFT_PROFILE} from '../shared/simulation/volume-rift-facility.js';
const mode=undefined;
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-campaign-'+label),chrome=process.env.CHROME_PATH;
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


 const save=JSON.parse(await readFile(process.env.VOLUME_CAMPAIGN_ORIGIN_SAVE??'.dot-reports/volume-mission-yard-ordinary-departure45-view-exact/ordinary-departed-save.json','utf8'));assert.equal(save.research.volume.firstDeparture,1);assert.equal(save.players.local.bag.iron,2);
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await call('Page.addScriptToEvaluateOnNewDocument',{source:"try{if(!localStorage.getItem('ashfall.volume.v2.7'))localStorage.setItem('ashfall.volume.v2.7',"+JSON.stringify(JSON.stringify(save))+");}catch{}"});
 await call('Page.navigate',{url:base+'/?world=volume&seed=7'});
 const start=await until(()=>get("v.session&&s.snapshot?.research?.volume?.firstDeparture===1&&!document.querySelector('#volume-campaign-travel').hidden&&({seed:v.world.seed,bag:s.snapshot.bag.iron,units:s.units.length,edits:v.world.edits.size})"),'normal departed yard with travel panel',700);
 await shot('01-origin-embarkation');console.log('CAMPAIGN_ORIGIN',JSON.stringify(start));assert.equal(start.bag,2);
 await evaluate("document.querySelector('#volume-campaign-travel select').value='iron';document.querySelector('#volume-campaign-travel input').value='2';document.querySelector('#volume-campaign-travel button').click()");
 const rift=await until(()=>get("v.session&&s.snapshot?.volumeRift&&v.world.riftFacility&&!document.querySelector('#volume-campaign-travel').hidden&&({seed:v.world.seed,bag:s.snapshot.bag.iron,units:s.units.length})"),'same URL independent Rift planet',700);
 assert.notEqual(rift.seed,7);assert.equal(rift.bag,2);assert.equal(rift.units,2);const ledger=JSON.parse(await evaluate("localStorage.getItem('ashfall.volume.campaign.v1.7')"));assert.equal(ledger.active,'rift');assert.equal(ledger.worlds.origin.players.local.bag.iron,0);assert.equal(ledger.ledger.length,1);await shot('02-rift-new-base');console.log('CAMPAIGN_RIFT',JSON.stringify(rift));
 await evaluate("document.querySelector('#volume-campaign-travel select').value='iron';document.querySelector('#volume-campaign-travel input').value='1';document.querySelector('#volume-campaign-travel button').click()");
 const returned=await until(()=>get("v.session&&v.world.seed===7&&s.snapshot?.research?.volume?.firstDeparture===1&&s.snapshot.bag.iron===1&&({units:s.units.length,bag:s.snapshot.bag.iron,seed:v.world.seed})"),'normal origin restored with returned cargo',700);
 const done=JSON.parse(await evaluate("localStorage.getItem('ashfall.volume.campaign.v1.7')"));assert.equal(done.active,'origin');assert.equal(done.worlds.rift.players.local.bag.iron,1);assert.equal(done.ledger.length,2);assert.equal(done.worlds.origin.units.length,ledger.worlds.origin.units.length);assert.equal(returned.units,start.units);assert.deepEqual(errors,[]);await shot('03-return');console.log('CAMPAIGN_BROWSER_PASS',JSON.stringify({start,rift,returned,ledger:done.ledger,errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
