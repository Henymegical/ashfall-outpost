import {volumeProgrammeStages} from '../shared/simulation/volume-programme.js';
import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const resume=JSON.parse(await readFile(process.env.VOLUME_YARD_RESUME,'utf8'));assert.ok(resume.research.volume.autoIronDelivered>=30&&resume.research.volume.coolingVerified>=1);if(process.env.VOLUME_FULL_PROGRAMME_QA==='1'){const stages=volumeProgrammeStages(resume.research.volume,resume.units,{powerOverride:resume.powerOverride});assert.equal(stages.filter(s=>s.done).length,17);assert.equal(stages.at(-1).done,false);assert.equal(resume.research.volume.firstDeparture,0);assert.equal(resume.powerOverride,false);assert.ok(resume.coreHealth>=100);console.log('ORDINARY_FULL_PROGRAMME_BEFORE',JSON.stringify({done:17,total:stages.length,core:resume.coreHealth}));}
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-mission-yard-'+label),chrome=process.env.CHROME_PATH;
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
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});const preload=await call('Page.addScriptToEvaluateOnNewDocument',{source:'if(location.origin==='+JSON.stringify(base)+')localStorage.setItem("ashfall.volume.v2.7",'+JSON.stringify(JSON.stringify(resume))+')'});await call('Page.navigate',{url:base+'/?seed=7'});
 const start=await until(async()=>{const p=await state();return p?.metrics?.chunks>=8&&await get('!!v.session&&!!s.snapshot')&&p;},'normal actual first-mine campaign');await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:preload.identifier});assert.ok(start.metrics.triangles>0&&start.health>0);assert.equal(await get('s.snapshot.powerOverride'),false);assert.equal(await get('s.snapshot.research.volume.testAccess??false'),false);await shot('01-normal-expedition');
 const yard=await until(()=>get("(()=>{const p=s.units.find(p=>p.kind==='missionyard'&&p.missionStage===4);return p&&({id:p.id,powered:p.powered,rigid:!!p.view?.volumeRigidPose||!!p.view?.gpuMesh})})()"),'assembled ordinary yard');
 await get('(v.orbit.start=v.orbit.yaw,v.orbit.target=150,v.orbit.elapsed=0,v.devCamera.yawOffset=0,v.devCamera.targetYaw=0,true)');await until(()=>get('Math.abs(v.camera.yaw-150*Math.PI/180)<.035'),'actual orbit',500);
 const yardId=yard.id,expr=k=>`s.snapshot.units[${JSON.stringify(yardId)}]?.${k}`;
 await get(`(s.openMachine(s.units.find(p=>p.id===${JSON.stringify(yardId)})),true)`);
 await until(()=>evaluate("document.querySelector('#mission-qualify')&&!document.querySelector('#mission-qualify').disabled"),'readiness',600);
 await shot('02-ready'); await evaluate("document.querySelector('#mission-qualify').click()");
 await until(()=>get(expr('process')+"==='qualifying'"),'qualification started'); await shot('03-qualifying');
 await until(()=>get(expr('process')+"==='qualified'"),'qualification complete',2400); await shot('04-qualified');
 await until(()=>evaluate("!document.querySelector('#mission-depart').disabled"),'departure UI enabled');
 await evaluate("document.querySelector('#mission-depart').click()");
 await until(()=>get(expr('process')+"==='departing'&&!s.inBag&&v.missionView.unitId==="+JSON.stringify(yardId)),'authority closed panel and started local observation');
 await shot('05-countdown');
 const frames=[];
 for(const min of [2500,4000,6000]){
   await until(()=>get(expr('process')+"==='departing'&&"+expr('elapsed')+">="+min),'visible lift '+min,1500);
   const p=await get("(()=>{const p=s.units.find(p=>p.kind==='missionyard');return {process:p.process,elapsed:p.elapsed,rigid:!!p.view?.volumeRigidPose||!!p.view?.gpuMesh,gl:s.game.renderer.gl.getError(),particles:v.renderer.metrics,particleEffects:v.particleMetrics,rigidMetrics:v.rigidBatch?.metrics,observation:{strength:v.missionView.strength,target:v.missionView.unitId,zoom:v.visualZoom,dist:v.distance},camera:v.camera,point:p.volumeLastPoint}})()");
   assert.ok(p.rigid);assert.equal(p.gl,0);assert.ok(p.observation.strength>.25);assert.equal(p.observation.target,yardId);assert.equal(p.observation.dist,580);frames.push(p);await shot('06-lift-'+min);
 }
 assert.ok(frames.at(-1).particleEffects?.sources?.departure>0);if(process.env.VOLUME_PLUME_QA==='1')assert.ok(frames.every(f=>f.particleEffects?.departurePlume>=38&&f.particleEffects.departurePlume<=48));await until(()=>get(expr('process')+"==='departed'&&s.snapshot.research.volume.firstDeparture===1"),'first departure recorded',1200);
 await until(()=>get('v.missionView.unitId===null&&v.missionView.strength<.02'),'returns to player camera',300);await shot('07-departed');await tap('I');await evaluate("document.querySelector('[data-tab=journal]').click()");await until(()=>evaluate("[...document.querySelectorAll('.journal-goal.done strong')].some(n=>n.textContent==='Первый научный запуск')"),'journal');
 assert.equal(await evaluate("document.querySelector('.journal-mission-complete strong')?.textContent"),'Экспедиция отправлена');await shot('08-journal');await evaluate("document.querySelector('#close').click()");
 assert.equal(await get('s.saveProgressAsync()'),true);const saved=await evaluate("localStorage.getItem('ashfall.volume.v2.7')");await writeFile(join(out,'ordinary-departed-save.json'),saved);if(process.env.VOLUME_FULL_PROGRAMME_QA==='1'){const actual=JSON.parse(saved),stages=volumeProgrammeStages(actual.research.volume,actual.units,{powerOverride:actual.powerOverride});assert.equal(stages.filter(s=>s.done).length,stages.length);assert.equal(actual.research.volume.firstDeparture,1);console.log('ORDINARY_FULL_PROGRAMME_PASS',JSON.stringify({done:stages.length,core:actual.coreHealth,health:actual.players.local.actor.health??null,override:actual.powerOverride}));}await call('Page.reload');
 await until(()=>get('!!v.session&&!!s.snapshot&&'+expr('process')+"==='departed'&&s.snapshot.research.volume.firstDeparture===1"),'departure persists',500);
 console.log('VOLUME_DEPARTURE_ORDINARY_PASS',JSON.stringify({frames,core:await get('s.snapshot.coreHealth'),health:await get('v.actor.health'),errors}));assert.deepEqual(errors,[]);
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
