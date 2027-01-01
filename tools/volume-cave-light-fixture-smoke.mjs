import {createVolumePlayer,volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {vlength,vsub,volumeDepth} from '../shared/simulation/planet-volume.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-cave-light-fixture-'+label),chrome=process.env.CHROME_PATH;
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
 // Test the production shaders in an actual traversable cave save. The
 // fixture is a position walked to in the ordinary seed-7 cave regression.
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 const m=createMatch(0,7),player=addPlayer(m,'local'),world=m.volumeWorld,position=[778.0771931280334,122.35117683860685,2679.604535297];assert.ok(volumeDepth(world,position)>120&&volumeCanOccupy(world,position));player.volumeActor=createVolumePlayer(world,{position});player.zone='volume';const raw=serializeVolumeMatch(m);
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('caveLightFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('caveLightFixture','1');}`});await call('Page.navigate',{url:base+'/?seed=7'});
 const ready=await until(async()=>{const p=await state();return p?.metrics?.chunks>=30&&p.metrics.caveShadow?.active&&p.metrics.caveShadow.triangles>0&&await get('v.session&&s.snapshot&&v.camera.cutaway>.8&&v.renderer.metrics.sectionConnectivity?.reachable>0')&&p;},'actual occupied cave with physical shadows',700);
 assert.ok(vlength(vsub(ready.position,position))<20&&ready.depth>250);assert.equal(ready.metrics.gl,0);await wait(850);
 const particles=await until(()=>get('v.renderer.metrics.particles?.caveCount>2&&v.renderer.metrics.particles.drawCalls===1&&v.renderer.metrics.particles'),'actual batched cave particles receiving the same light');

 await shot('01-shadow-on');const before=(await state()).metrics.caveShadow;
 await evaluate('document.querySelector("[data-effect=caveShadows]").click()');await until(()=>get('!v.camera.caveShadows&&!v.renderer.metrics.caveShadow.active'),'cave shadow off');await shot('02-shadow-off');
 await evaluate('document.querySelector("[data-effect=caveShadows]").click()');await until(()=>get('v.camera.caveShadows&&v.renderer.metrics.caveShadow.active'),'cave shadow on');await wait(750);await shot('03-shadow-restored');const restored=(await state()).metrics.caveShadow;
 await call('Input.dispatchMouseEvent',{type:'mousePressed',x:640,y:390,button:'middle',buttons:4,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:900,y:140,buttons:4});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:900,y:140,button:'middle',buttons:0,clickCount:1});
 const turn=await until(async()=>{const p=await state();return p.camera.pitch<.78&&await get('Math.abs(v.devCamera.yawOffset-v.devCamera.targetYaw)<.02')&&p;},'free camera orbit');assert.ok(turn.metrics.caveShadow.active);assert.equal(turn.metrics.gl,0);assert.ok(vlength(vsub(turn.position,ready.position))<10);await shot('04-orbit');
 for(let i=0;i<5;i++)await call('Input.dispatchMouseEvent',{type:'mouseWheel',x:640,y:390,deltaX:0,deltaY:-240});await until(()=>get('v.distance===300&&Math.abs(v.visualZoom-580/300)<.03'),'actual close cave zoom');await shot('04a-close-shadow-on');
 await evaluate('document.querySelector("[data-effect=caveShadows]").click()');await until(()=>get('!v.camera.caveShadows&&!v.renderer.metrics.caveShadow.active'),'close cave shadow off');await shot('04b-close-shadow-off');await evaluate('document.querySelector("[data-effect=caveShadows]").click()');await until(()=>get('v.camera.caveShadows&&v.renderer.metrics.caveShadow.active'),'close cave shadow restored');
 await evaluate('document.querySelector("[data-effect=lights]").click()');await until(()=>get('!v.camera.localLights&&!v.renderer.metrics.caveShadow.active'),'disable all local lights');await shot('05-local-lights-off');
 await evaluate('document.querySelector("[data-effect=lights]").click()');await until(()=>get('v.camera.localLights&&v.renderer.metrics.caveShadow.active'),'restore local lights');assert.deepEqual(errors,[]);console.log('VOLUME_CAVE_LIGHT_FIXTURE_PASS',JSON.stringify({before,restored,turn:turn.metrics.caveShadow,depth:turn.depth,particles,errors}));

}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
