import {createServer} from 'node:http';
import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {vadd,vscale,vnorm,vsub,vdot} from '../shared/simulation/planet-volume.js';
import {createVolumePlayer} from '../shared/simulation/planet-volume-player.js';
import {physicalVolumeGridGround,volumePlacementLevel,volumeFootprintsOverlap} from '../shared/simulation/volume-grid.js';
import {unit,outputCell} from '../shared/simulation/factory.js';
import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';

const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'stress',out=resolve('.dot-reports/volume-rigid-stress-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'ashfall-volume-render-stress-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png'};
const server=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://localhost').pathname,f=resolve(root,'.'+decodeURIComponent(path==='/'?'/index.html':path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}let data=await readFile(f);if(/[/\\]assets[/\\]index-[^/\\]+\.js$/.test(f))data=Buffer.from(data.toString('utf8').replace(/new ([\w$]+)\.Game\(\{type:\1\.AUTO,parent:"game"/,'window.__ashTestGame=new $1.Game({type:$1.AUTO,parent:"game"'));res.setHeader('content-type',mime[extname(f)]||'application/octet-stream');res.end(data);}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const reserve=createServer();await new Promise(r=>reserve.listen(0,'127.0.0.1',r));const debugPort=reserve.address().port;await new Promise(r=>reserve.close(r));
const browser=spawn(chrome,['--headless=new',...(process.env.VOLUME_GPU_QA==='1'&&process.platform==='win32'?['--enable-gpu','--use-angle=d3d11']:[]),'--remote-debugging-port='+debugPort,'--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{stdio:'ignore',windowsHide:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let socket;
try{
 let port;for(let i=0;i<200;i++){try{const r=await fetch('http://127.0.0.1:'+debugPort+'/json/version');if(r.ok){port=debugPort;break;}}catch{}await wait(250);}assert.ok(port);if(process.env.VOLUME_GPU_QA==='1')await volumeBrowserGpu(port);
 const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});let id=0;const pending=new Map(),errors=[];
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);console.log('JSERROR',errors.at(-1));}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},60000).unref();});
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const state=()=>evaluate(`(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v?.session||!s.snapshot)return null;const p=s.units.filter(p=>p.view?.visible&&p.view.gpuMesh&&p.kind!=='belt'),m=[...new Set(p.map(p=>p.view.gpuMesh).filter(Boolean))];return {camera:v.camera,zoom:v.visualZoom,distance:v.distance,position:v.actor.position,units:s.units.length,rigids:s.units.filter(p=>p.kind!=='belt').length,visible:p.length,meshes:m.length,direct:p.filter(u=>u.view.volumeDirectRigid).length,draws:m.reduce((a,m)=>a+m.draws,0),pixels:m.reduce((a,m)=>a+m.width*m.height,0),powered:p.filter(u=>u.powered).length,batch:v.rigidBatch?.metrics??null,terrain:v.renderer.metrics,fauna:v.combatMetrics,gl:s.game.renderer.gl.getError()}})()`);
 const until=async(fn,label,max=200)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 // This fixture is isolated from the owner's actual save and game port.
 // It uses legal physical footprints and real powered models on seeded
 // terrain, not pre-rendered pictures or substituted FPS counters.
 const count=Math.max(32,Math.min(256,Number(process.env.VOLUME_RENDER_RIGIDS)||128)),match=createMatch(0,7,{volume:true}),player=addPlayer(match,'local'),world=match.volumeWorld;
 const candidates=[];for(let x=2240;x<3904;x+=64)for(let y=2240;y<3904;y+=64){if(Math.abs(x-3072)<96&&Math.abs(y-3072)<96)continue;const p={...unit(['crate','furnace','drill','lamp'][((x-2240)/64+(y-2240)/64)%4],x,y,(Math.floor((y-2240)/64)%2)*2),volumeGrid:true,id:'stress-'+x+':'+y};if(match.units.some(u=>volumeFootprintsOverlap(u,p))||!volumePlacementLevel(world,p))continue;candidates.push(p);}
 candidates.sort((a,b)=>Math.hypot(a.x-3072,a.y-3072)-Math.hypot(b.x-3072,b.y-3072));assert.ok(candidates.length>=count);for(const p of candidates.slice(0,count)){match.units.push(p);match.unitsById.set(p.id,p);}match.powerOverride=true;const raw=serializeVolumeMatch(match);
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('stressFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('stressFixture','1');}`});await call('Page.navigate',{url:base+'/?world=volume&seed=7&fog=on'+(['0','1'].includes(process.env.RIGID_BATCH)?'&rigidBatch='+process.env.RIGID_BATCH:'')});
 const start=await until(async()=>{const p=await state();return p?.rigids===count+2&&p.visible>20&&p.powered>20&&p;},'real active rigid models',500);console.log('STRESS_READY',JSON.stringify(start));
 for(let i=0;i<10;i++)await call('Input.dispatchMouseEvent',{type:'mouseWheel',x:640,y:400,deltaX:0,deltaY:240});await until(async()=>{const p=await state();return p?.distance===1150&&Math.abs(p.zoom-580/1150)<.025&&p;},'max zoom shows factory',500);
 await wait(3000);
 const begin=()=>evaluate(`(()=>{const s=window.__ashTestGame.scene.getScenes(true)[0],v=s.volumePlanet,p=window.__stressFrames={t:[],update:[],active:true};const update=v.update;v.update=function(...args){const n=performance.now();try{return update.apply(this,args);}finally{if(p.active)p.update.push(performance.now()-n);}};const f=t=>{if(p.active){p.t.push(t);requestAnimationFrame(f);}};requestAnimationFrame(f);return true;})()`);
 const stat=()=>evaluate(`(()=>{const p=window.__stressFrames;const stat=a=>{const b=[...a].sort((a,b)=>a-b),q=n=>b[Math.min(b.length-1,Math.floor(b.length*n))];return {n:b.length,p50:q(.5),p95:q(.95),max:b.at(-1),mean:b.reduce((a,b)=>a+b,0)/b.length}};const frames=stat(p.t.slice(1).map((t,i)=>t-p.t[i])),update=stat(p.update);p.t=[];p.update=[];return {frames,update};})()`);
 await begin();let s=await state();await wait(8000);const stationary=await stat(),end=await state();await shot('01-max-zoom-factory');
 await call('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyQ',key:'q',windowsVirtualKeyCode:81});await wait(200);await call('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyQ',key:'q',windowsVirtualKeyCode:81});await wait(8000);const orbital=await stat(),turned=await state();await shot('02-turned-factory');await evaluate('window.__stressFrames.active=false');
 assert.ok(stationary.frames.n>2&&orbital.frames.n>2);if(process.env.RIGID_BATCH_EXPECT==='1'){assert.equal(end.batch.instances,end.direct);assert.equal(turned.batch.instances,turned.direct);assert.ok(end.direct>end.visible*.8&&turned.direct>turned.visible*.8,'most visible solid machinery direct');assert.ok(end.batch.drawCalls<end.direct*2,'batched submission');}else if(process.env.RIGID_BATCH_EXPECT==='0'){assert.ok(!end.batch||end.batch.instances===0);}assert.equal(end.gl,0);assert.equal(turned.gl,0);assert.equal(end.terrain.gl,0);assert.deepEqual(errors,[]);console.log('VOLUME_RENDER_STRESS_PASS',JSON.stringify({count,visible:end.visible,meshes:end.meshes,direct:end.direct,pixels:end.pixels,draws:end.draws-s.draws,batch:end.batch,turnBatch:turned.batch,stationary,orbital,turnedVisible:turned.visible,turnedMeshes:turned.meshes,errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
