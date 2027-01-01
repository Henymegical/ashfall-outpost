import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {createPlanetVolume,vsub,vnorm,vlength,vadd,vscale} from '../shared/simulation/planet-volume.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-solar-preview-'+label),chrome=process.env.CHROME_PATH;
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
 // Use the real UI and ordinary local simulation, not a test time override.
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.navigate',{url:base+'/?seed=7'});
 const meta=()=>get('({clock:v.camera.solarClock,authoritative:s.snapshot?.solarClock,rate:v.solarPreview?.rate,synchronized:v.solarPreview?.synchronized,star:v.camera.starDirection,phase:v.camera.starPhase,gl:v.renderer.metrics.gl,phaserGl:s.game.renderer.gl.getError(),shadow:v.renderer.metrics.starShadow,modelShadow:v.surfaceDepthMetrics?.starShadow})');
 const sync=await until(async()=>{const p=await meta();return p?.synchronized&&p.clock===p.authoritative&&p.shadow.active&&await get('v.session&&v.renderer.metrics.chunks>=30')&&p;},'normal authoritative day',700);assert.equal(sync.rate,1);assert.equal(sync.gl,0);assert.equal(sync.phaserGl,0);
 await evaluate('document.querySelector("#volume-solar-preview summary").click();true');await until(()=>evaluate('document.querySelector("#volume-solar-preview").open'),'actual DEV panel open');
 await evaluate('document.querySelector("#volume-solar-pause").click();true');const paused=await until(async()=>{const p=await meta();return p&&!p.synchronized&&p.rate===0&&p;},'visual clock paused');
 const seek=async value=>evaluate(`(()=>{const e=document.querySelector('#volume-solar-phase');e.value=${value};e.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
 for(const minute of [13,26,61,1439]){await seek(minute);await until(async()=>{const p=await meta();return p.clock===minute*1000&&p.rate===0;},`exact minute ${minute}`);const ui=await evaluate(`({minute:Number(document.querySelector('#volume-solar-phase').value),label:document.querySelector('#volume-solar-time').value})`);assert.equal(ui.minute,minute);assert.equal(ui.label,String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0'));}
 await seek(0);const day=await until(async()=>{const p=await meta();return p.clock===0&&p.shadow.active&&p.modelShadow.active&&p;},'day slider position');await shot('01-day-controls');const localMinutes=async()=>{const text=await evaluate('document.querySelector("#volume-solar-status").textContent');const m=text.match(/Местное солнечное время · (\d\d):(\d\d)/);assert.ok(m,'local apparent time visible: '+text);return Number(m[1])*60+Number(m[2]);};const localDay=await localMinutes();
 await seek(720);const night=await until(async()=>{const p=await meta();return p.clock===720000&&!p.shadow.active&&!p.modelShadow.active&&p;},'night slider position');assert.ok(night.authoritative<120000&&night.phase>3.1&&night.phase<3.2);await wait(300);assert.equal((await meta()).clock,night.clock);await shot('02-night-controls');const localNight=await localMinutes();assert.equal((localNight-localDay+1440)%1440,720,'half rotation changes the same location by 12 hours');
 await seek(385);const dusk=await until(async()=>{const p=await meta();return p.clock===385000&&p.shadow.active&&p;},'twilight slider');await shot('03-twilight-controls');
 await evaluate(`(()=>{const e=document.querySelector('#volume-solar-rate');e.value=4;e.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);const accelerated=await until(async()=>{const p=await meta();return p.rate===4&&p.clock>dusk.clock+100&&p;},'preview runs at 4x');
 await evaluate('document.querySelector("#volume-solar-pause").click();true');const customPaused=await until(async()=>{const p=await meta();return p.rate===0&&p;},'pause at 4x');await wait(300);assert.equal((await meta()).clock,customPaused.clock);await evaluate('document.querySelector("#volume-solar-pause").click();true');const customResumed=await until(async()=>{const p=await meta();return p.rate===4&&p.clock>customPaused.clock&&p;},'resume retains 4x');
 await evaluate('document.querySelector("#volume-solar-sync").click();true');const restored=await until(async()=>{const p=await meta();return p.synchronized&&p.rate===1&&p.clock===p.authoritative&&p;},'actual authoritative time restored');assert.deepEqual(errors,[]);assert.ok([day,night,dusk,accelerated,customPaused,customResumed,restored].every(p=>p.gl===0&&p.phaserGl===0));await shot('04-synchronized-controls');console.log('VOLUME_SOLAR_PREVIEW_PASS',JSON.stringify({sync,paused,day,night,dusk,accelerated,customPaused,customResumed,restored,localDay,localNight,errors}));

}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
