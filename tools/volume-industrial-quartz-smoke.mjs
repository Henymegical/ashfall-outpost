import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {createPlanetVolume,volumeIceDistrict,volumeGeology,volumeDepth,vdot,vsub,vnorm,vlength,vadd,vscale} from '../shared/simulation/planet-volume.js';
import {physicalVolumeGridGround,canonicalVolumeCell,createVolumeFootprintIndex,createVolumeCollisionIndex,volumeFootprintsOverlap,volumeDistanceToFootprint} from '../shared/simulation/volume-grid.js';
import {volumeSurfaceProps} from '../shared/simulation/volume-surface.js';
import {unit} from '../shared/simulation/factory.js';
import {volumeCopperSurvey} from '../shared/simulation/volume-copper-survey.js';
import {volumeIndustrialGeologyPlan} from '../shared/simulation/volume-industrial-geology-plan.js';
const resume=JSON.parse(await readFile(process.env.VOLUME_QUARTZ_RESUME,'utf8')),targetPoint=JSON.parse(await readFile(process.env.VOLUME_QUARTZ_RESUME+'.target.json','utf8'));assert.ok(resume.research.volume.catalogue.cassiterite.manual>=8&&resume.research.volume.catalogue.sulfur.manual>=4&&resume.players.local.bag.cassiterite>=8&&resume.players.local.bag.sulfur>=4);
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-industrial-quartz-'+label),chrome=process.env.CHROME_PATH;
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
qa: try{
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
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});const preload=await call('Page.addScriptToEvaluateOnNewDocument',{source:'if(location.origin==='+JSON.stringify(base)+')localStorage.setItem("ashfall.volume.v2.7",'+JSON.stringify(JSON.stringify(resume))+')'});await call('Page.navigate',{url:base+'/?world=volume&seed=7'});
 const start=await until(async()=>{const p=await state();return p?.metrics?.chunks>=8&&await get('!!v.session&&!!s.snapshot')&&p;},'normal actual first-mine campaign');await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:preload.identifier});assert.ok(start.metrics.triangles>0&&start.health>0);assert.equal(await get('s.snapshot.powerOverride'),false);assert.equal(await get('s.snapshot.research.volume.testAccess??false'),false);await shot('01-normal-expedition');
 const world=createPlanetVolume(7,resume.volumeWorld),key='crystal',need=4;assert.ok(start.depth<40&&start.health>0);const original=await get('s.snapshot.bag.crystal');assert.equal(original,0);await shot('02-natural-quartz-field');
 async function seek(){for(let turn=0;turn<4;turn++){const here=await state(),q=projectPlanetPoint(here.camera,targetPoint);if(q)for(const [dx,dy] of [[0,0],[0,8],[0,-8],[8,0],[-8,0],[16,0],[-16,0],[0,16],[0,-16],[24,0],[-24,0],[0,24],[0,-24],[16,16],[-16,16],[16,-16],[-16,-16],[32,0],[-32,0],[0,32],[0,-32],[24,24],[-24,24],[24,-24],[-24,-24],[40,0],[-40,0],[0,40],[0,-40]]){const at={x:q.x+dx,y:q.y+dy};if(at.x<10||at.x>1270||at.y<100||at.y>760)continue;await pointer(at);await wait(130);const hit=await get("v.aim?.fromPointer&&v.aim.reachable!==false&&v.aim.material==='crystal'&&!([...v.natural.values()].some(p=>p.kind!=='deposit'&&p.view?.visible&&s.input.activePointer.x>p.view.x-p.halfWidth&&s.input.activePointer.x<p.view.x+p.halfWidth&&s.input.activePointer.y>p.top&&s.input.activePointer.y<p.front&&s.near(p,65)))&&({point:v.aim.point,material:v.aim.material})");if(hit)return {at,hit,depth:here.depth};}
 const target=-30+(turn+1)*90;await until(()=>get('s.sys.isActive()'),'scene active');await get(`(v.orbit.start=v.orbit.yaw,v.orbit.target=${target},v.orbit.elapsed=0,v.devCamera.yawOffset=0,v.devCamera.targetYaw=0,true)`);await until(()=>get(`Math.abs(v.camera.yaw-${target}*Math.PI/180)<.035`),'different surface face visible',400);}return null;}
 for(let attempt=0;attempt<5&&await get('s.snapshot.bag.crystal<4');attempt++){const target=await seek();assert.ok(target,'actual visible reachable quartz mineral');console.log('QUARTZ_TARGET',JSON.stringify(target));await shot('03-quartz-face-'+attempt);const count=await get('s.snapshot.bag.crystal');await press('F');await wait(2800);await press('F',false);await wait(400);const result=await get('({count:s.snapshot.bag.crystal,edits:v.world.edits.size,aim:v.aim?.material,impact:v.serverMiningImpact,progress:v.serverMining})');console.log('QUARTZ_CUT',JSON.stringify(result));if(result.count<=count)continue;await shot('04-quartz-mined-'+attempt);}
 const mined=await get('({count:s.snapshot.bag.crystal,catalogue:s.snapshot.research.volume.catalogue.crystal,edits:v.world.edits.size,depth:v.frameDepth,health:v.actor.health,medgel:s.snapshot.bag.medgel,gl:s.game.renderer.gl.getError(),core:s.snapshot.coreHealth})');assert.ok(mined.count>=4&&mined.catalogue.manual>=4&&mined.edits>start.edits&&mined.health>0&&mined.gl===0);assert.equal(await get('s.saveProgressAsync()'),true);await writeFile(join(out,'actual-quartz-save.json'),await evaluate("localStorage.getItem('ashfall.volume.v2.7')"));console.log('VOLUME_QUARTZ_PASS',JSON.stringify({mined,errors}));assert.deepEqual(errors,[]);
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
