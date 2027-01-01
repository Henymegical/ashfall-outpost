import {unit,supply} from '../shared/simulation/factory.js';
import {VOLUME_SOLAR_PERIOD_MS} from '../shared/simulation/volume-star-light.js';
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
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-local-light-'+label),chrome=process.env.CHROME_PATH;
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
 // A visual-only fixture: normal powered machines and one lamp, no
 // override power and no changes to campaign evidence. Night gives contrast.
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 const m=createMatch(0,7);addPlayer(m,'local');for(const [id,kind,x,y] of [['qa-light-generator','machine',3008,2944],['qa-light-lamp','lamp',3104,3104],['qa-light-crate','crate',3136,3104]]){const p={...unit(kind,x,y,0),volumeGrid:true,id};m.units.push(p);m.unitsById.set(id,p);}supply(m.units);m.solarClock=VOLUME_SOLAR_PERIOD_MS/2;assert.ok(m.unitsById.get('qa-light-lamp').powered);assert.equal(m.powerOverride,false);const raw=serializeVolumeMatch(m);
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('localLightFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('localLightFixture','1');}`});await call('Page.navigate',{url:base+'/?seed=7'});
 const ready=await until(async()=>{const p=await state();return p?.metrics?.chunks>=30&&await get('v.session&&s.snapshot&&v.phaserSurfaceLight?.field?.count&&v.lightMetrics?.lampShadows?.ready>=1&&s.units.find(p=>p.id==="qa-light-crate")?.view?.visible')&&p;},'powered night fixture',700);await wait(800);
 const read=()=>get('({field:v.phaserSurfaceLight.metrics,lampShadows:v.lightMetrics?.lampShadows,fieldWorker:v.lightMetrics?.fieldWorker,terrain:v.renderer.metrics.surfaceLightCount,shadow:v.renderer.metrics.starShadow.active,crate:s.units.find(p=>p.id==="qa-light-crate")?.view?.volumeStarTint??null,power:s.snapshot.units["qa-light-lamp"].powered,gl:s.game.renderer.gl.getError(),worldGl:v.renderer.metrics.gl})');
 const on=await read();assert.equal(on.power,true);assert.ok(on.field.count>0&&on.field.uploads>0&&on.terrain>0);assert.ok(on.fieldWorker.async&&on.fieldWorker.revision>0,'actual field worker published texture');assert.ok(on.lampShadows.ready>=1&&!on.lampShadows.failed&&on.lampShadows.blockedTexels>0,'actual worker mask contains blocked ground');assert.equal(on.shadow,false);assert.equal(on.gl,0);assert.equal(on.worldGl,0);await shot('01-powered-night');
 await evaluate('document.querySelector("[data-effect=lights]").click()');await until(()=>get('!v.surfaceLightField&&!v.phaserSurfaceLight.field'),'local light disabled in both contexts');await wait(800);const off=await read();assert.equal(off.field.count,0);assert.equal(off.gl,0);assert.ok(on.crate[0]>off.crate[0]+.015,'reflected warm light reaches adjacent crate');await shot('02-local-light-off');
 await evaluate('document.querySelector("[data-effect=lights]").click()');await until(()=>get('v.phaserSurfaceLight.field?.count>0'),'local light restored');const restored=await read();assert.equal(restored.gl,0);
 // The world-space shadow must not be rebuilt or moved by an actual camera orbit.
 await call('Input.dispatchMouseEvent',{type:'mousePressed',x:640,y:425,button:'middle',buttons:4,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:840,y:425,buttons:4});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:840,y:425,button:'middle',buttons:0,clickCount:1});await until(()=>get('Math.abs(v.camera.yaw-v.yaw)>.8'),'camera rotated');await wait(700);const turned=await read();assert.equal(turned.lampShadows.generation,restored.lampShadows.generation);assert.equal(turned.lampShadows.blockedTexels,restored.lampShadows.blockedTexels);await shot('03-camera-rotated');
 // Actual ordinary authority dismantling command, not direct mutation of the fixture.
 await get('(v.dispatch("demolish",{unitId:"qa-light-crate"}),true)');await until(()=>get('!s.snapshot.units["qa-light-crate"]'),'real crate removal',500);await until(()=>get('v.lightMetrics?.lampShadows?.generation>'+turned.lampShadows.generation+'&&v.lightMetrics.lampShadows.ready>=1'),'worker updates changed physical casing',500);const after=await read();assert.ok(after.lampShadows.blockedTexels<turned.lampShadows.blockedTexels,'removed casing casts no shadow');assert.equal(after.gl,0);await shot('04-crate-removed');assert.deepEqual(errors,[]);console.log('VOLUME_LOCAL_LIGHT_PASS',JSON.stringify({on,off,restored,turned,after,errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
