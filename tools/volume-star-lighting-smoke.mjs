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
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-star-lighting-'+label),chrome=process.env.CHROME_PATH;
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
 // Only choose the persisted visual clock for reproducible day/twilight/night comparisons.
 // No player resources, terrain, or completing a campaign are simulated here.
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 const m=createMatch(0,7);addPlayer(m,'local');const raw=serializeVolumeMatch(m);
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`const phase=new URL(location.href).searchParams.get('lightQA');if(phase!==null&&!sessionStorage.getItem('light-fixture-'+phase)){const save=${JSON.stringify(raw)};save.solarClock=Number(phase);localStorage.setItem('ashfall.volume.v2.7',JSON.stringify(save));sessionStorage.setItem('light-fixture-'+phase,'1');}`});
 const captures=[];
 for(const [name,clock] of [['day',0],['twilight',385000],['night',720000]]){
  await call('Page.navigate',{url:base+'/?cameraLegacy=1&seed=7&lightQA='+clock});
  const p=await until(async()=>{const p=await state();return p?.metrics?.chunks>=35&&await get('v.session&&s.snapshot&&v.natureMetrics?.views>100')&&p.metrics.starShadow&&p.camera.starDirection&&p;},name+' ready',700);await wait(1000);
  const reading=await get('({clock:s.snapshot.solarClock,star:v.camera.starDirection,air:v.camera.starAir,shadow:v.renderer.metrics.starShadow,modelShadow:v.surfaceDepthMetrics?.starShadow,gl:v.renderer.metrics.gl,phaserGl:s.game.renderer.gl.getError(),position:v.actor.position,rigid:v.rigidBatch?.metrics})');assert.ok(reading.clock>=clock&&reading.clock<clock+120000);assert.equal(reading.gl,0);assert.equal(reading.phaserGl,0);assert.equal(reading.shadow.supported,true);assert.equal(reading.modelShadow.supported,true);if(name==='day')assert.ok(reading.shadow.active&&reading.shadow.updates>0&&reading.shadow.triangles>0&&reading.modelShadow.active&&reading.modelShadow.triangles>0&&reading.modelShadow.triangles===reading.shadow.triangles);if(name==='night'){assert.equal(reading.shadow.active,false);assert.equal(reading.modelShadow.active,false);}await shot('01-'+name);captures.push({name,...reading});console.log('STAR_LIGHT_FRAME',JSON.stringify(captures.at(-1)));
  if(name==='day'){await evaluate('document.querySelector("[data-effect=starShadows]").click()');await until(()=>get('!v.camera.starShadows&&!v.renderer.metrics.starShadow.active&&!v.surfaceDepthMetrics.starShadow.active'),'real shadow option disabled');await shot('01-day-no-shadows');await evaluate('document.querySelector("[data-effect=starShadows]").click()');await until(()=>get('v.camera.starShadows&&v.renderer.metrics.starShadow.active&&v.surfaceDepthMetrics.starShadow.active'),'shadow option restored');await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await until(()=>get('v.camera.width===390&&v.camera.height===844&&v.surfaceDepthMetrics.starShadow.active'),'portrait physical shadows remain active');await shot('01-day-portrait');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await until(()=>get('v.camera.width===1280&&v.camera.height===800'),'desktop restored');}
  if(name==='twilight'||name==='night'){await evaluate('document.querySelector("#volume-dev-camera").click()');await call('Input.dispatchMouseEvent',{type:'mousePressed',x:640,y:425,button:'middle',buttons:4,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:640,y:190,buttons:4});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:640,y:190,button:'middle',buttons:0,clickCount:1});await until(()=>get('v.camera.pitch<.15'),'world horizon camera');await wait(800);await shot('02-'+name+'-horizon');if(name==='night'){const before=await get('v.camera.yaw');await call('Input.dispatchMouseEvent',{type:'mousePressed',x:640,y:425,button:'middle',buttons:4,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:840,y:425,buttons:4});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:840,y:425,button:'middle',buttons:0,clickCount:1});await until(()=>get('Math.abs(v.camera.yaw-('+before+'))>.8'),'celestial camera rotated');await wait(700);await shot('03-night-rotated');}}
 }
 assert.ok(captures[0].air[0]>captures[2].air[0]*2);assert.deepEqual(errors,[]);console.log('VOLUME_STAR_LIGHT_PASS',JSON.stringify(captures));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
