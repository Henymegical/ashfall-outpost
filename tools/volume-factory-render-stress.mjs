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

const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'stress',out=resolve('.dot-reports/volume-factory-render-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
const width=Math.max(640,Math.min(3840,Number(process.env.VOLUME_RENDER_WIDTH)||1280)),height=Math.max(480,Math.min(2160,Number(process.env.VOLUME_RENDER_HEIGHT)||800));
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'exostratum-volume-render-stress-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png'};
const server=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://localhost').pathname,f=resolve(root,'.'+decodeURIComponent(path==='/'?'/index.html':path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}let data=await readFile(f);if(/[/\\]assets[/\\]index-[^/\\]+\.js$/.test(f))data=Buffer.from(data.toString('utf8').replace(/new ([\w$]+)\.Game\(\{type:\1\.AUTO,parent:"game"/,'window.__ashTestGame=new $1.Game({type:$1.AUTO,parent:"game"'));res.setHeader('content-type',mime[extname(f)]||'application/octet-stream');res.end(data);}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const browser=spawn(chrome,['--headless=new',...(process.env.VOLUME_GPU_QA==='1'&&process.platform==='win32'?['--enable-gpu','--use-angle=d3d11']:[]),'--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,`--window-size=${width},${height}`,'about:blank'],{stdio:'ignore',windowsHide:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let socket;
try{
 let port;for(let i=0;i<80;i++){try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];if(port)break;}catch{}await wait(250);}assert.ok(port);if(process.env.VOLUME_GPU_QA==='1')await volumeBrowserGpu(port);
 const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});let id=0;const pending=new Map(),errors=[];
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);console.log('JSERROR',errors.at(-1));}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},60000).unref();});
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const state=()=>evaluate(`(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v?.session||!s.snapshot)return null;const p=s.units.filter(p=>p.kind==='belt'&&p.view?.visible),m=[...new Set(p.map(p=>p.view.gpuMesh).filter(Boolean))];return {camera:v.camera,zoom:v.visualZoom,distance:v.distance,position:v.actor.position,units:s.units.length,belts:s.units.filter(p=>p.kind==='belt').length,visible:p.length,meshes:m.length,warps:p.filter(u=>u.view.volumeBeltWarp).length,draws:m.reduce((a,m)=>a+m.draws,0),pixels:m.reduce((a,m)=>a+m.width*m.height,0),powered:p.filter(u=>u.powered).length,batch:v.beltBatch?.metrics??null,terrain:v.renderer.metrics,fauna:v.combatMetrics,gl:s.game.renderer.gl.getError()}})()`);
 const until=async(fn,label,max=200)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 // This fixture is isolated from the owner's actual save and game port.
 // It uses legal physical footprints and real powered models on seeded
 // terrain, not pre-rendered pictures or substituted FPS counters.
 const count=Math.max(32,Math.min(1024,Number(process.env.VOLUME_RENDER_BELTS)||256)),match=createMatch(0,7,{volume:true}),player=addPlayer(match,'local'),world=match.volumeWorld;
 const candidates=[];for(let x=2496;x<3648;x+=32)for(let y=2496;y<3648;y+=32){if(Math.abs(x-3072)<96&&Math.abs(y-3072)<96)continue;const p={...unit('belt',x,y,(Math.floor((y-2496)/32)%2)*2),volumeGrid:true,id:'stress-'+x+':'+y};if(match.units.some(u=>volumeFootprintsOverlap(u,p))||!volumePlacementLevel(world,p))continue;candidates.push(p);}
 candidates.sort((a,b)=>Math.hypot(a.x-3072,a.y-3072)-Math.hypot(b.x-3072,b.y-3072));assert.ok(candidates.length>=count);for(const p of candidates.slice(0,count)){match.units.push(p);match.unitsById.set(p.id,p);}match.powerOverride=true;const raw=serializeVolumeMatch(match);
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('stressFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('stressFixture','1');}`});await call('Page.navigate',{url:base+'/?seed=7&fog=on'+(['0','1'].includes(process.env.BELT_BATCH)?'&beltBatch='+process.env.BELT_BATCH:'')+(process.env.BELT_PIXEL==='0'?'&beltPixel=0':'')});
 const start=await until(async()=>{const p=await state();return p?.belts===count&&p.visible>20&&p.powered>20&&p;},'real active belt models',500);console.log('STRESS_READY',JSON.stringify(start));
 if(process.env.VOLUME_RENDER_NORMAL!=='1'){for(let i=0;i<10;i++)await call('Input.dispatchMouseEvent',{type:'mouseWheel',x:width/2,y:height/2,deltaX:0,deltaY:240});await until(async()=>{const p=await state();return p?.distance===1150&&Math.abs(p.zoom-580/1150)<.025&&p;},'max zoom shows factory',500);}
 await wait(3000);
 const begin=()=>evaluate(`(()=>{const s=window.__ashTestGame.scene.getScenes(true)[0],v=s.volumePlanet,p=window.__stressFrames={t:[],update:[],active:true};const update=v.update;v.update=function(...args){const n=performance.now();try{return update.apply(this,args);}finally{if(p.active)p.update.push(performance.now()-n);}};const f=t=>{if(p.active){p.t.push(t);requestAnimationFrame(f);}};requestAnimationFrame(f);return true;})()`);
 const stat=()=>evaluate(`(()=>{const p=window.__stressFrames;const stat=a=>{const b=[...a].sort((a,b)=>a-b),q=n=>b[Math.min(b.length-1,Math.floor(b.length*n))];return {n:b.length,p50:q(.5),p95:q(.95),max:b.at(-1),mean:b.reduce((a,b)=>a+b,0)/b.length}};const frames=stat(p.t.slice(1).map((t,i)=>t-p.t[i])),update=stat(p.update);p.t=[];p.update=[];return {frames,update};})()`);
 await begin();let s=await state();await wait(8000);const stationary=await stat(),end=await state();await shot('01-max-zoom-factory');
 await call('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyQ',key:'q',windowsVirtualKeyCode:81});await wait(200);await call('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyQ',key:'q',windowsVirtualKeyCode:81});await wait(8000);const orbital=await stat(),turned=await state();await shot('02-turned-factory');await evaluate('window.__stressFrames.active=false');
 assert.ok(stationary.frames.n>2&&orbital.frames.n>2);if(process.env.BELT_BATCH_EXPECT==='1'){assert.equal(end.batch.instances,end.visible);assert.equal(turned.batch.instances,turned.visible);assert.ok(end.batch.drawCalls<=end.batch.groups*3);if(process.env.VOLUME_RENDER_NORMAL==='1'&&process.env.BELT_PIXEL!=='0'){assert.ok(end.batch.pixelStep>=2&&end.batch.compositeDraws===1,'belt art is nearest-filtered with physical depth');assert.ok(turned.batch.pixelStep>=2&&turned.batch.compositeDraws===1);}assert.ok(end.meshes<=end.batch.groups+2,'startup must not allocate a unique framebuffer for each belt');}else if(process.env.BELT_BATCH_EXPECT==='0'){assert.ok(!end.batch||end.batch.instances===0);}assert.equal(end.gl,0);assert.equal(turned.gl,0);assert.equal(end.terrain.gl,0);assert.deepEqual(errors,[]);console.log('VOLUME_RENDER_STRESS_PASS',JSON.stringify({count,visible:end.visible,meshes:end.meshes,warps:end.warps,pixels:end.pixels,draws:end.draws-s.draws,batch:end.batch,turnBatch:turned.batch,stationary,orbital,turnedVisible:turned.visible,turnedMeshes:turned.meshes,resolution:[width,height],errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
