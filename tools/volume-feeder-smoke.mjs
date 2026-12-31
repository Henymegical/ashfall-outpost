import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {beginVolumeScreencast} from './volume-screencast.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {projectPlanetPoint,planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {createUndergroundHead} from '../shared/simulation/volume-underground-head.js';
import {volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {createPlanetVolume,naturalMouth,starterGeologyBodies,planetSurfaceRadius,vdot,vsub,vnorm,vlength,vadd,vscale} from '../shared/simulation/planet-volume.js';
import {physicalVolumeGridGround as volumeGridGround} from '../shared/simulation/volume-grid.js';
import {unit} from '../shared/simulation/factory.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-first-mine-'+label),chrome=process.env.CHROME_PATH;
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
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});let preload;await call('Page.navigate',{url:base+'/?world=volume&seed=7'});
 const start=await until(async()=>{const p=await state();return p?.metrics?.chunks>=8&&await get('!!v.session&&!!s.snapshot')&&p;},'actual Planet scene and 3D terrain');
 if(preload)await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:preload.identifier});assert.equal(start.mode,true);assert.ok(start.metrics.triangles>0);await shot('01-ashfall-volume');console.log('start',JSON.stringify(start));

 assert.ok(await evaluate("document.querySelector('#slots [data-item=feeder]').disabled"));await shot('02-locked-feeder');
 const resume=JSON.parse(await readFile(process.env.VOLUME_FEEDER_RESUME,'utf8'));assert.ok(resume.research.volume.autoHauled>=8&&resume.research.volume.autoHematiteDelivered>=2);
 const world=createPlanetVolume(7,resume.volumeWorld),surface=volumeGridGround(world,3216,2896,{accurate:true}),pos=vadd(surface,vscale(vnorm(surface),4));
 // Explicit test-only initial exploration position. The genuine saved head, terrain, ore provenance, stock and counters are preserved.
 resume.players.local.actor.position=pos;resume.volumeActors.local.position=pos;
 preload=await call('Page.addScriptToEvaluateOnNewDocument',{source:'if(location.origin==='+JSON.stringify(base)+')localStorage.setItem("ashfall.volume.v2.7",'+JSON.stringify(JSON.stringify(resume))+')'});await call('Page.reload');
 await until(async()=>get("s.snapshot?.research?.volume?.autoHauled>=8&&v.actor.grounded&&v.renderer.metrics.chunks>=8"),'actual saved achievement loaded',500);await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:preload.identifier});
 assert.ok(await evaluate("!document.querySelector('#slots [data-item=feeder]').disabled"));await shot('03-unlocked-feeder');
 const stock=await get('s.stock.feeder');await evaluate("document.querySelector('#slots [data-item=feeder]').click()");await until(()=>get("s.building==='feeder'"),'real UI selects doser');for(let i=0;i<4&&await get('s.dir!==3');i++)await tap('R');assert.equal(await get('s.dir'),3);
 const cell=volumeGridGround(world,3216,2960,{accurate:true}),at=projectPlanetPoint((await state()).camera,cell);assert.ok(at);await pointer(at);await wait(300);const preview=await get('({cell:s.getCell(s.input.activePointer),error:s.placementError(s.getCell(s.input.activePointer))})');console.log('FEEDER_PREVIEW',JSON.stringify(preview));assert.equal(preview.cell.x,3200);assert.equal(preview.cell.y,2944);assert.ok(!preview.error);await shot('04-feeder-placement');
 await pointer(at,'mousePressed',{button:'left',clickCount:1});await pointer(at,'mouseReleased',{button:'left',clickCount:1});const feeder=await until(()=>get("s.units.find(p=>p.kind==='feeder'&&p.x===3200&&p.y===2944)&&({id:s.units.find(p=>p.kind==='feeder').id,filter:s.units.find(p=>p.kind==='feeder').filter})"),'actual built filtered doser',400);assert.equal(feeder.filter,'hematite');assert.equal(await get('s.stock.feeder'),stock-1);await shot('05-feeder-placed');
 const cargo=await until(()=>get("s.units.find(p=>p.kind==='feeder')?.hematite===1"),'actual adjacent warehouse feeds hematite',400);assert.ok(cargo);await shot('06-feeder-cargo');
 // Actual ordinary inspect control, not a direct state edit.
 let selected=null;for(let turn=0;turn<4&&!selected;turn++){
  const pose=await state(),top=projectPlanetPoint(pose.camera,vadd(cell,vscale(vnorm(cell),23))),ground=projectPlanetPoint(pose.camera,cell);for(const q of [top,ground]){for(const dx of [0,-5,5,-12,12]){for(const dy of [0,-6,6,-13,13]){const pt={x:q.x+dx,y:q.y+dy};await pointer(pt);if(await get("s.targetUnit()?.kind==='feeder'")){selected=pt;break;}}if(selected)break;}if(selected)break;}
  if(!selected){await tap('Q');await until(()=>get('v.orbit.yaw===v.orbit.target'),'actual orbit around doser',300);}
 }
 assert.ok(selected,'actual visible feeder surface selectable');console.log('FEEDER_TARGET',selected);await pointer(selected);await pointer(selected,'mousePressed',{button:'right',clickCount:1});await pointer(selected,'mouseReleased',{button:'right',clickCount:1});await until(()=>evaluate("document.querySelector('#machine-filter')!==null"),'real feeder filter control',300);
 await evaluate("(()=>{const e=document.querySelector('#machine-filter');e.value='resonite';e.dispatchEvent(new Event('change',{bubbles:true}));return true})()");await until(()=>get("s.units.find(p=>p.kind==='feeder').filter==='resonite'"),'actual server filter updated',300);await shot('07-feeder-filter');assert.deepEqual(errors,[]);console.log('VOLUME_FEEDER_PASS',JSON.stringify({feeder,stockBefore:stock,filter:'resonite',errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
