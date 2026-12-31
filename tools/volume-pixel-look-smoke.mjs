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

const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'stress',out=resolve('.dot-reports/volume-pixel-look-'+label),chrome=process.env.CHROME_PATH;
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

 const match=createMatch(0,7,{volume:true}),player=addPlayer(match,'local'),world=match.volumeWorld;
 // A deterministic compact test camp of genuine mesh types on legal terrain.
 // It is isolated from the owner's actual save; power override only illuminates
 // this visual comparison, not any progression or industry test.
 const desired=[['machine',3072,3040],['furnace',3104,2976],['drill',2976,3136],['crate',3232,3200],['lamp',3200,3136],['feeder',3168,2976],['freight',3200,3008]];
 for(const [kind,x,y] of desired){const p={...unit(kind,x,y,0),volumeGrid:true,id:'pixel-'+kind};if(volumePlacementLevel(world,p)&&!match.units.some(q=>volumeFootprintsOverlap(p,q))){match.units.push(p);match.unitsById.set(p.id,p);}}
 assert.ok(match.units.length>=5);match.powerOverride=true;const raw=serializeVolumeMatch(match);
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(location.origin===${JSON.stringify(base)})localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(raw))});`});
 const comparisons=[];for(const [mode,query] of [['raw','&rigidPixel=0'],['pixel',''],['reference','&rigidBatch=0']]){
  await call('Page.navigate',{url:base+'/?world=volume&seed=7&fog=off'+query});const ready=await until(async()=>{const p=await state();return p?.rigids===match.units.length&&p.visible>=5&&p.terrain?.chunks>=4&&(mode==='reference'||p.direct>=4)&&p;},'actual '+mode+' structures ready',500);await wait(250);
  if(mode==='pixel')assert.ok(ready.batch.pixelStep>=2&&ready.batch.compositeDraws===1);if(mode==='raw')assert.equal(ready.batch.pixelStep,1);if(mode==='reference')assert.equal(ready.direct,0);
  await shot(mode+'-normal');
  for(let i=0;i<5;i++)await call('Input.dispatchMouseEvent',{type:'mouseWheel',x:640,y:400,deltaX:0,deltaY:-240});const close=await until(async()=>{const p=await state();return p?.distance===300&&Math.abs(p.zoom-580/300)<.03&&p;},'actual close zoom',400);await wait(250);
  if(mode==='pixel')assert.ok(close.batch.pixelStep>=3&&close.batch.compositeDraws===1);assert.equal(close.gl,0);await shot(mode+'-close');comparisons.push({mode,normal:ready.batch,close:close.batch,visible:close.visible,zoom:close.zoom});console.log('PIXEL_LOOK_MODE',JSON.stringify(comparisons.at(-1)));
 }
 assert.deepEqual(errors,[]);console.log('VOLUME_PIXEL_LOOK_PASS',JSON.stringify({comparisons,errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
