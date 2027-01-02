import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {planetSurfaceRadius,createPlanetVolume,vsub,vnorm,vlength,vadd,vscale} from '../shared/simulation/planet-volume.js';
import {volumeUnitCenter} from '../shared/simulation/volume-grid.js';
import {createVolumePlayer,volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-building-fog-'+label),chrome=process.env.CHROME_PATH;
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
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const get=expression=>evaluate("(()=>{const s=window.__fadeScene??window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return "+expression+"})()");
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 const state=()=>get("({position:v.actor.position,frame:v.actor.frame,depth:v.world.radius-Math.hypot(...v.actor.position),yaw:v.yaw,camera:v.camera,travel:v.actor.travel,edits:v.world.edits.size,units:s.units.map(p=>({kind:p.kind,x:p.x,y:p.y,powered:p.powered})),metrics:v.renderer.metrics,mode:s.volumeMode,status:document.querySelector('#game-status').textContent})");
 const until=async(fn,label,max=400)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 // Test the actual opaque-to-fading path with a real built base, no
 // materials/scene geometry modified. Inject only a transient visual opacity
 // for a reproducible handoff between the existing two render paths.
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 const seed=512,m=createMatch(0,seed),player=addPlayer(m,'local'),w=m.volumeWorld,relay=m.units.find(p=>p.kind==='relay'),basePoint=volumeUnitCenter(w,relay,{accurate:true}),basis=planetTangentBasis(basePoint),f=vadd(vscale(basis.forward,Math.cos(-Math.PI/6)),vscale(basis.right,Math.sin(-Math.PI/6))),n=vnorm(vadd(basePoint,vscale(f,-580))),r=planetSurfaceRadius(w,n),hit=raycastVolume(w,vscale(n,r+80),vscale(n,-1),180);assert.ok(hit);const position=vadd(hit.point,vscale(n,2));assert.ok(volumeCanOccupy(w,position));player.volumeActor=createVolumePlayer(w,{position});m.solarClock=0;const raw=serializeVolumeMatch(m);
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('fadeFixture')){localStorage.setItem('ashfall.volume.v2.${seed}',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('fadeFixture','1');}`});await call('Page.navigate',{url:base+'/?seed='+seed});
 for(let i=0;i<3;i++){await call('Input.dispatchMouseEvent',{type:'mouseWheel',x:650,y:390,deltaX:0,deltaY:110});await wait(250);}
 const core=()=>get(`(()=>{const p=s.units.find(p=>p.kind==='relay'),o=p?.view;return o&&({alpha:o.alpha,direct:!!o.volumeDirectRigid,lit:o.gpuMesh?.lit??false,lightKey:o.gpuMesh?.lightKey??'',tint:o.volumeStarTint,fog:p.volumeFog,tintFill:o.tintFill,shadow:v.surfaceDepthMetrics?.starShadow,ground:v.renderer.metrics.starShadow,gl:v.renderer.metrics.gl,phaserGl:s.game.renderer.gl.getError(),x:o.x,y:o.y,width:o.displayWidth,height:o.displayHeight,camera:v.camera});})()`);
 let attempts=0;const ready=await until(async()=>{const p=await core();if(++attempts%40===0)console.log('FADE_READY_DIAG',JSON.stringify({p,scene:await get('({chunks:v.renderer.metrics.chunks,units:s.units.map(p=>({kind:p.kind,alpha:p.view?.alpha,direct:!!p.view?.volumeDirectRigid})),nature:v.natureMetrics?.views,ready:v.surfaceDepthReady})')}));return p?.direct&&p.fog>.15&&p.shadow?.active&&await get('v.session&&v.renderer.metrics.chunks>=30&&v.natureMetrics?.views>60')&&p;},'prepared physical core and terrain',700);
 assert.equal(ready.gl,0);assert.equal(ready.phaserGl,0);await shot('01-core-opaque');
 // The next actual game update must select the fallback, not a bypassed
 // renderer or painted test mock. Pause only after the update has run.
 const sample=await evaluate(`(async()=>{const s=window.__ashTestGame.scene.getScenes(true)[0],p=s.units.find(p=>p.kind==='relay');window.__fadeScene=s;return await new Promise(resolve=>{p.volumeOpacity=.985;s.events.once('postupdate',()=>{s.scene.pause();resolve({alpha:p.view.alpha,direct:!!p.view.volumeDirectRigid,lit:p.view.gpuMesh.lit,lightKey:p.view.gpuMesh.lightKey,tint:p.view.volumeStarTint,fog:p.volumeFog,tintFill:p.view.tintFill});});});})()`);
 assert.ok(sample.alpha<.998&&!sample.direct&&sample.lit,JSON.stringify(sample));assert.deepEqual(sample.tint,[1,1,1]);console.log('BUILDING_FOG_HANDOFF',JSON.stringify({directFog:ready.fog,fallbackFog:sample.fog,tintFill:sample.tintFill,alpha:sample.alpha}));if(process.env.VOLUME_BUILDING_FOG_EXPECT==='1')assert.ok(Math.abs(sample.tintFill-(3+sample.fog))<.001,'fallback must preserve nonzero distance fog');await wait(300);const faded=await core();assert.equal(faded.gl,0);assert.equal(faded.phaserGl,0);await shot('02-core-faded-same-light');
 await evaluate('window.__fadeScene.scene.resume();true');const restored=await until(async()=>{const p=await core();return p?.direct&&p.alpha>=.998&&p;},'return to direct opaque pass',500);await shot('03-core-restored');assert.equal(restored.gl,0);assert.equal(restored.phaserGl,0);
 assert.deepEqual(errors,[]);console.log('BUILDING_FOG_PASS',JSON.stringify({directFog:ready.fog,sample,restoredFog:restored.fog}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
