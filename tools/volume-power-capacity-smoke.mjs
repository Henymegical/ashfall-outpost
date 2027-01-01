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
import {unit,outputCell,supply} from '../shared/simulation/factory.js';
import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {volumePowerInRange,volumePowerPlan} from '../shared/simulation/volume-power.js';

const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'stress',out=resolve('.dot-reports/volume-power-capacity-'+label),chrome=process.env.CHROME_PATH;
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
 const generator={...unit('machine',3040,2944,0),volumeGrid:true,id:'qa-power-gen'},extra={...unit('machine',3136,3040,0),volumeGrid:true};
 assert.ok(volumePlacementLevel(world,generator)&&volumePlacementLevel(world,extra));assert.ok(!match.units.some(p=>volumeFootprintsOverlap(p,generator)||volumeFootprintsOverlap(p,extra)));assert.ok(!volumeFootprintsOverlap(generator,extra));match.units.push(generator);match.unitsById.set(generator.id,generator);
 const candidates=[];for(let y=2688;y<3456;y+=32)for(let x=2688;x<3456;x+=32){const p={...unit('furnace',x,y,0),volumeGrid:true,id:'qa-load-'+x+':'+y};if(!volumePlacementLevel(world,p)||!volumePowerInRange(generator,p)||!volumePowerInRange(extra,p)||volumeFootprintsOverlap(extra,p)||match.volumeFootprintIndex.some(p,q=>q.kind!=='deposit'&&q.hp!==0)||volumeDistanceToFootprint(player.volumeActor.position,p,world.radius)<30)continue;candidates.push(p);}
 candidates.sort((a,b)=>Math.hypot(a.x-3072,a.y-3072)-Math.hypot(b.x-3072,b.y-3072));let n=0;for(const p of candidates){if(match.units.some(q=>volumeFootprintsOverlap(q,p)))continue;match.units.push(p);match.unitsById.set(p.id,p);if(++n===11)break;}assert.equal(n,11);supply(match.units);assert.equal(match.powerOverride,false);assert.ok(match.units.filter(p=>p.kind==='furnace'&&!p.powered).length>=3);const raw=serializeVolumeMatch(match);
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(location.origin===${JSON.stringify(base)})localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(raw))});`});await call('Page.navigate',{url:base+'/?world=volume&seed=7&fog=off'});
 const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return "+expression+"})()");
 await until(async()=>get("!!v.session&&!!s.snapshot&&s.units.filter(p=>p.kind==='furnace').length===11&&v.renderer.metrics.chunks>=4"),'actual live overloaded district',500);
 const before=await get("({off:s.units.filter(p=>p.kind==='furnace'&&!p.powered).map(p=>p.id),hud:document.querySelector('#power').textContent,stock:s.stock.machine,override:s.snapshot.powerOverride})");assert.ok(before.off.length>=3&&!before.override);assert.match(before.hud,/240 кВт/);await shot('01-overloaded-power');console.log('POWER_OVERLOAD_ACTUAL',JSON.stringify(before));
 // Inspect the actual nearby generator through its existing UI, not a fake
 // panel. Its status is derived from the same authoritative power plan.
 const original=await get("s.units.find(p=>p.id==='qa-power-gen')&&({x:s.units.find(p=>p.id==='qa-power-gen').view.x,y:s.units.find(p=>p.id==='qa-power-gen').view.y})");const pointer=async(p,type='mouseMoved',extra={})=>call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...extra});let hover=null;for(const dx of [0,-15,15,-25,25])for(const dy of [-20,-5,10,-32]){const pt={x:original.x+dx,y:original.y+dy};await pointer(pt);if(await get("s.targetUnit()?.id==='qa-power-gen'")){hover=pt;break;}if(hover)break;}
 if(hover){await pointer(hover,'mousePressed',{button:'right',clickCount:1});await pointer(hover,'mouseReleased',{button:'right',clickCount:1});await until(()=>get("s.openUnit?.id==='qa-power-gen'"),'actual generator inspection',150);assert.ok(await evaluate("document.querySelector('#machine-page').textContent.includes('Перегрузка поля питания')"));await shot('02-inspection-overload');await evaluate("document.querySelector('#close').click()");}
 await evaluate("document.querySelector('#slots [data-item=machine]').click()");await until(()=>get("s.building==='machine'"),'normal build mode',300);const camera=await get('v.camera'),surface=physicalVolumeGridGround(world,extra.x+32,extra.y+32,{accurate:true}),at=projectPlanetPoint(camera,surface);assert.ok(at);await pointer(at);await wait(250);const preview=await get('({cell:s.getCell(s.input.activePointer),error:s.placementError(s.getCell(s.input.activePointer))})');console.log('POWER_BUILD_PREVIEW',JSON.stringify(preview));assert.equal(preview.cell.x,extra.x);assert.equal(preview.cell.y,extra.y);assert.ok(!preview.error);await pointer(at,'mousePressed',{button:'left',clickCount:1});await pointer(at,'mouseReleased',{button:'left',clickCount:1});
 const after=await until(()=>get("s.units.filter(p=>p.kind==='machine').length===2&&s.units.filter(p=>p.kind==='furnace'&&!p.powered).length===0&&({hud:document.querySelector('#power').textContent,stock:s.stock.machine,off:s.units.filter(p=>p.kind==='furnace'&&!p.powered).length,override:s.snapshot.powerOverride})"),'actual second generator restores work',400);assert.equal(after.stock,before.stock-1);assert.equal(after.override,false);assert.match(after.hud,/480 кВт/);assert.deepEqual(errors,[]);await shot('03-power-restored');console.log('VOLUME_POWER_CAPACITY_PASS',JSON.stringify({before,after,errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
