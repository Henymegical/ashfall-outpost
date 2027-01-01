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

const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'stress',out=resolve('.dot-reports/volume-test-access-'+label),chrome=process.env.CHROME_PATH;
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
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const state=()=>evaluate(`(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v?.session||!s.snapshot)return null;const p=s.units.filter(p=>p.view?.visible&&p.view.gpuMesh&&p.kind!=='belt'),m=[...new Set(p.map(p=>p.view.gpuMesh).filter(Boolean))];return {camera:v.camera,zoom:v.visualZoom,distance:v.distance,position:v.actor.position,units:s.units.length,rigids:s.units.filter(p=>p.kind!=='belt').length,visible:p.length,meshes:m.length,direct:p.filter(u=>u.view.volumeDirectRigid).length,draws:m.reduce((a,m)=>a+m.draws,0),pixels:m.reduce((a,m)=>a+m.width*m.height,0),powered:p.filter(u=>u.powered).length,batch:v.rigidBatch?.metrics??null,terrain:v.renderer.metrics,fauna:v.combatMetrics,gl:s.game.renderer.gl.getError()}})()`);
 const until=async(fn,label,max=200)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 // The normal campaign fixture has no research or prototype kits. The
 // ordinary menu creates a separate copy, not a bypass in the online room.
 const match=createMatch(0,7,{volume:true}),player=addPlayer(match,'local'),world=match.volumeWorld;
 player.stock.feeder=0;player.stock.freight=0;player.stock.drill=0;
 const raw=serializeVolumeMatch(match),normalKey='ashfall.volume.v2.7',trialKey='ashfall.volume.test.v2.7';
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 const preload=await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(location.origin===${JSON.stringify(base)}&&!localStorage.getItem(${JSON.stringify(normalKey)}))localStorage.setItem(${JSON.stringify(normalKey)},${JSON.stringify(JSON.stringify(raw))});`});await call('Page.navigate',{url:base+'/?world=volume&seed=7&fog=off'});
 const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return "+expression+"})()");
 const live=()=>until(()=>get('!!v.session&&!!s.snapshot&&v.renderer.metrics.chunks>=4'),'live planet',500);
 await live();await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:preload.identifier});
 const status=()=>get("({test:!!s.snapshot.research.volume.testAccess,stock:[s.stock.feeder,s.stock.freight,s.stock.drill],units:s.units.map(p=>p.kind),iron:s.snapshot.research.volume.autoIronDelivered,haul:s.snapshot.research.volume.haulMaterialDelivered,override:s.snapshot.powerOverride})");
 const initial=await status();assert.deepEqual(initial.stock,[0,0,0]);assert.equal(initial.test,false);assert.equal(initial.iron,0);assert.ok(await evaluate("document.querySelector('#slots [data-item=feeder]').disabled&&document.querySelector('#slots [data-item=freight]').disabled"));await shot('01-normal-locked');
 const switchMode=async()=>{await evaluate("document.querySelector('#ashfall-menu-toggle').click();document.querySelector('[data-menu-page=test]').click()");await shot('02-menu-switch');await evaluate("document.querySelector('#terminal-test-switch').click()");};
 await switchMode();await until(async()=>{try{return await evaluate("new URLSearchParams(location.search).get('test')==='1'");}catch{return false;}},'switch to test copy',300);await live();
 const trial=await status();assert.equal(trial.test,true);assert.deepEqual(trial.stock,[5,5,5]);assert.equal(trial.iron,0);assert.equal(trial.haul,0);assert.equal(trial.override,false);assert.ok(await evaluate("!document.querySelector('#slots [data-item=feeder]').disabled&&!document.querySelector('#slots [data-item=freight]').disabled&&document.querySelector('#volume-test-badge')"));await shot('03-test-unlocked');
 const original=await evaluate(`localStorage.getItem(${JSON.stringify(normalKey)})`);assert.ok(original);const saved=JSON.parse(original);assert.equal(saved.players.local.stock.feeder,0);assert.ok(!saved.research.volume.testAccess);
 const pointer=async(p,type='mouseMoved',extra={})=>call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...extra});
 const candidates=[{kind:'feeder',x:3136,y:3040},{kind:'freight',x:3040,y:2944}];
 for(const c of candidates){const shape={...unit(c.kind,c.x,c.y),volumeGrid:true};assert.ok(volumePlacementLevel(world,shape));assert.ok(!match.units.some(p=>volumeFootprintsOverlap(p,shape)));
  await evaluate(`document.querySelector('#slots [data-item=${c.kind}]').click()`);await until(()=>get(`s.building==='${c.kind}'`),'test build mode '+c.kind,150);const camera=await get('v.camera'),surface=physicalVolumeGridGround(world,c.x+16,c.y+16,{accurate:true}),at=projectPlanetPoint(camera,surface);assert.ok(at);await pointer(at);await wait(300);const preview=await get('({cell:s.getCell(s.input.activePointer),error:s.placementError(s.getCell(s.input.activePointer))})');console.log('TEST_BUILD_PREVIEW',JSON.stringify({kind:c.kind,preview}));assert.equal(preview.cell.x,c.x);assert.equal(preview.cell.y,c.y);assert.ok(!preview.error);await pointer(at,'mousePressed',{button:'left',clickCount:1});await pointer(at,'mouseReleased',{button:'left',clickCount:1});await until(()=>get(`s.units.some(p=>p.kind==='${c.kind}')&&s.stock.${c.kind}===4`),'actual test placement '+c.kind,250);
 }
 const placed=await status();assert.deepEqual(placed.stock,[4,4,5]);assert.equal(placed.test,true);assert.equal(placed.iron,0);assert.equal(placed.haul,0);assert.equal(await evaluate(`localStorage.getItem(${JSON.stringify(normalKey)})`),original);assert.equal(await get('s.saveProgressAsync()'),true);await shot('04-real-modules-built');
 // Normal save has not changed; after returning, test placements are absent.
 await evaluate("document.querySelector('#ashfall-menu-toggle').click();document.querySelector('[data-menu-page=test]').click();document.querySelector('#terminal-test-switch').click()");await until(async()=>{try{return await evaluate("!new URLSearchParams(location.search).has('test')");}catch{return false;}},'return to campaign',300);await live();
 const restored=await status();assert.deepEqual(restored.stock,[0,0,0]);assert.equal(restored.test,false);assert.ok(!restored.units.includes('feeder')&&!restored.units.includes('freight'));const copy=JSON.parse(await evaluate(`localStorage.getItem(${JSON.stringify(trialKey)})`));assert.equal(copy.players.local.stock.feeder,4);assert.equal(copy.players.local.stock.freight,4);assert.ok(copy.units.some(p=>p.kind==='feeder')&&copy.units.some(p=>p.kind==='freight'));assert.deepEqual(errors,[]);await shot('05-normal-restored');console.log('VOLUME_TEST_ACCESS_PASS',JSON.stringify({initial,trial,placed,restored,errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
