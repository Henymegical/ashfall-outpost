import {advanceVolumeThermal,volumeFurnaceTemperature,volumeFurnaceRate,volumeFurnaceClearance} from '../shared/simulation/volume-thermal.js';
import {depositResource,withdrawResource} from '../shared/simulation/inventory.js';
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
import {physicalVolumeGridGround,volumePlacementLevel,volumeFootprintsOverlap,volumeDistanceToFootprint,volumeUnitCenter} from '../shared/simulation/volume-grid.js';
import {unit,outputCell,supply,tick} from '../shared/simulation/factory.js';
import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {volumePowerInRange,volumePowerPlan} from '../shared/simulation/volume-power.js';

const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'stress',out=resolve('.dot-reports/volume-thermal-'+label),chrome=process.env.CHROME_PATH;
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
 // Test-only initial layout uses legal terrain, a physically crowded furnace,
 // an active generator and a corner access path. Precondition heat through
 // actual factory cycles with an explicit input bag, not a forged temperature.
 const match=createMatch(0,7,{volume:true}),player=addPlayer(match,'local'),world=match.volumeWorld;
 const U=(kind,x,y,id)=>({...unit(kind,x,y),volumeGrid:true,id}),furnace=U('furnace',3136,3008,'qa-thermal-furnace'),blockers=[[3072,3008],[3200,3008],[3136,2944],[3136,3072]].map(([x,y],i)=>({...U('machine',x,y,'qa-thermal-block-'+i),enabled:false})),gen=U('machine',3040,2944,'qa-thermal-gen'),all=[furnace,...blockers,gen];
 for(const p of all){assert.ok(volumePlacementLevel(world,p));assert.ok(!match.volumeFootprintIndex.some(p,q=>q.kind!=='deposit'&&q.hp!==0));assert.ok(!all.some(q=>q!==p&&volumeFootprintsOverlap(q,p)));match.units.push(p);match.unitsById.set(p.id,p);}
 const ground=physicalVolumeGridGround(world,3104,3104,{accurate:true}),pos=vadd(ground,vscale(vnorm(ground),4));player.volumeActor=createVolumePlayer(world,{position:pos});for(const p of all)assert.ok(volumeDistanceToFootprint(player.volumeActor.position,p,world.radius)>9);supply(match.units);assert.ok(furnace.powered);
 const bag={ore:100,metal:0};for(let i=0;i<1800;i++){depositResource(furnace,bag,'ore');withdrawResource(furnace,bag,'metal');advanceVolumeThermal(world,match.units,100);tick(match.units,100,[],match);}assert.ok(volumeFurnaceRate(furnace)<.8&&volumeFurnaceTemperature(furnace)>55&&bag.metal>30);withdrawResource(furnace,bag,'metal');depositResource(furnace,bag,'ore');console.log('THERMAL_REAL_PRECONDITION',JSON.stringify({temperature:volumeFurnaceTemperature(furnace),rate:volumeFurnaceRate(furnace),produced:bag.metal,clearance:volumeFurnaceClearance(match.units,furnace)}));
 const raw=serializeVolumeMatch(match);await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});const preload=await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(location.origin===${JSON.stringify(base)}&&!localStorage.getItem('ashfall.volume.test.v2.7'))localStorage.setItem('ashfall.volume.test.v2.7',${JSON.stringify(JSON.stringify(raw))});`});await call('Page.navigate',{url:base+'/?world=volume&seed=7&test=1&fog=off'});
 const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return "+expression+"})()");
 await until(()=>get('!!v.session&&!!s.snapshot&&v.renderer.metrics.chunks>=4'),'live thermal factory',400);await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:preload.identifier});
 const pointer=async(p,type='mouseMoved',extra={})=>call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...extra});
 const status=()=>get("(()=>{const p=s.units.find(p=>p.id==='qa-thermal-furnace');return {temperature:p.thermalD/10,progress:p.elapsed,metal:p.metal,powered:p.powered,override:s.snapshot.powerOverride,blockers:s.units.filter(p=>p.id.startsWith('qa-thermal-block')).length}})()");
 async function target(id){for(let turn=0;turn<4;turn++){const original=await get(`(()=>{const p=s.units.find(p=>p.id===${JSON.stringify(id)});return {x:p.view.x,y:p.view.y}})()`);for(const dx of [0,-15,15,-25,25,-35,35])for(const dy of [-20,-5,10,-32,-48,-60]){const pt={x:original.x+dx,y:original.y+dy};await pointer(pt);if(await get(`s.targetUnit()?.id===${JSON.stringify(id)}`))return pt;}await call('Input.dispatchKeyEvent',{type:'keyDown',key:'q',code:'KeyQ',windowsVirtualKeyCode:81});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'q',code:'KeyQ',windowsVirtualKeyCode:81});await wait(700);}throw Error('No visible target '+id);}
 async function inspect(id){const at=await target(id);await pointer(at,'mousePressed',{button:'right',clickCount:1});await pointer(at,'mouseReleased',{button:'right',clickCount:1});await until(()=>get(`s.openUnit?.id===${JSON.stringify(id)}`),'actual inspection',200);}
 await inspect('qa-thermal-furnace');const before=await status();assert.ok(before.powered&&!before.override&&before.temperature>55);assert.match(await evaluate("document.querySelector('#machine-state').textContent"),/Ограничение теплоотводом/);assert.match(await evaluate("document.querySelector('#machine-info').textContent"),/теплоотвод 36%/i);await shot('01-crowded-hot-furnace');await evaluate("document.querySelector('#close').click()");
 // Actual player removes the adjacent outer housings; the other two remain.
 for(const id of ['qa-thermal-block-0','qa-thermal-block-3']){const at=await target(id);await pointer(at);await call('Input.dispatchKeyEvent',{type:'keyDown',key:'x',code:'KeyX',windowsVirtualKeyCode:88});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'x',code:'KeyX',windowsVirtualKeyCode:88});await until(()=>get(`!s.units.some(p=>p.id===${JSON.stringify(id)})`),'actual dismantle '+id,300);}
 const cleared=await status();assert.equal(cleared.blockers,2);await inspect('qa-thermal-furnace');assert.match(await evaluate("document.querySelector('#machine-info').textContent"),/теплоотвод 68%/i);await shot('02-physical-air-gap');await evaluate("document.querySelector('#close').click()");
 const after=await until(async()=>{const p=await status();return p.temperature<before.temperature-4&&p;},'furnace actually cools after clearing vents',1000);assert.ok(after.powered&&!after.override);assert.ok(after.metal>=before.metal);await inspect('qa-thermal-furnace');await shot('03-cooling-restores-throughput');assert.deepEqual(errors,[]);console.log('VOLUME_THERMAL_PASS',JSON.stringify({before,cleared,after,errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
