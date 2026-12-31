import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {createPlanetVolume,vsub,vnorm,vlength,vadd,vscale} from '../shared/simulation/planet-volume.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-mouth-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'ashfall-volume-'));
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
 // Test fixtures at valid physical ground positions: no claim of a walk.
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 const {createMatch,addPlayer}=await import('../shared/simulation/match.js'),{serializeVolumeMatch}=await import('../shared/simulation/volume-match.js'),{createVolumePlayer}=await import('../shared/simulation/planet-volume-player.js'),{surfaceRoundGround}=await import('../shared/simulation/volume-combat.js');
 const w=createPlanetVolume(7),m=w.mouth,up=vnorm(m.surface),forward=vnorm(vsub(m.surface,m.approach));let previousScript;
 for(const d of [260,450,650]){
  const match=createMatch(0,7,{volume:true}),player=addPlayer(match,'local'),ground=surfaceRoundGround(match.volumeWorld,vnorm(vadd(m.surface,vscale(forward,-d))));player.volumeActor=createVolumePlayer(match.volumeWorld,{position:vadd(ground,vscale(vnorm(ground),1.5))});
  const raw=serializeVolumeMatch(match);if(previousScript)await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:previousScript});
  previousScript=(await call('Page.addScriptToEvaluateOnNewDocument',{source:'localStorage.setItem("ashfall.volume.v2.7",'+JSON.stringify(JSON.stringify(raw))+')'})).identifier;
  await call('Page.navigate',{url:base+'/?world=volume&seed=7&mouthfixture='+d});
  const first=await until(async()=>{const p=await state();return p?.metrics?.chunks>=8&&vlength(vsub(p.position,ground))<28&&await get('v.session&&s.snapshot&&v.natureMetrics?.views>100')&&p;},'valid actual surface fixture '+d,700);
  await get('(v.distance=1150,true)');await until(()=>get('Math.abs(v.visualZoom-580/1150)<.025'),'far zoom');
  await until(()=>get('v.renderer.metrics.mouthCuts?.find(m=>m.cut>=180&&m.distance>180)'),'prepared physical mouth '+d,700);
  await wait(600);await shot('mouth-'+d+'-yaw0');
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'q',code:'KeyQ',windowsVirtualKeyCode:81});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'q',code:'KeyQ',windowsVirtualKeyCode:81});
  await until(()=>get('v.orbit.yaw===v.orbit.target'),'camera turned');await shot('mouth-'+d+'-yaw1');console.log('VOLUME_MOUTH_FIXTURE',JSON.stringify({d,position:first.position,metrics:await get('v.renderer.metrics.mouthCuts')}));
 }
 assert.deepEqual(errors,[]);console.log('VOLUME_MOUTH_DISTANCE_BROWSER_PASS');
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
