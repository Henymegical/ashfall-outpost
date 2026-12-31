import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {createPlanetVolume,naturalMouth,vdot,vsub,vnorm,vlength,vadd,vscale} from '../shared/simulation/planet-volume.js';
import {physicalVolumeGridGround as volumeGridGround,VOLUME_GRID_SPAWN} from '../shared/simulation/volume-grid.js';
import {unit} from '../shared/simulation/factory.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-main-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'ashfall-volume-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png'};
const server=createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://localhost').pathname,f=resolve(root,'.'+decodeURIComponent(path==='/'?'/index.html':path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}let data=await readFile(f);
 if(/[/\\]assets[/\\]index-[^/\\]+\.js$/.test(f))data=Buffer.from(data.toString('utf8').replace(/new ([\w$]+)\.Game\(\{type:\1\.AUTO,parent:"game"/,'window.__ashTestGame=new $1.Game({type:$1.AUTO,parent:"game"'));
 res.setHeader('content-type',mime[extname(f)]||'application/octet-stream');res.end(data);
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const browser=spawn(chrome,['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{stdio:'ignore',windowsHide:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let socket;
try{
 console.log('browser launched');let port;for(let i=0;i<80;i++){try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];if(port)break;}catch{}await wait(250);}
 assert.ok(port);console.log('CDP ready');const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});let id=0;const pending=new Map(),errors=[];
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.consoleAPICalled'&&['warning','error'].includes(m.params.type)){console.log('CONSOLE',m.params.args.map(a=>a.value??a.description).join(' '));}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);console.log('JSERROR',errors.at(-1));}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},60000).unref();});
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return "+expression+"})()");
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 const state=()=>get("({position:v.actor.position,frame:v.actor.frame,depth:v.world.radius-Math.hypot(...v.actor.position),camera:v.camera,travel:v.actor.travel,edits:v.world.edits.size,units:s.units.map(p=>({kind:p.kind,x:p.x,y:p.y,powered:p.powered})),metrics:v.renderer.metrics,mode:s.volumeMode,status:document.querySelector('#game-status').textContent})");
 const until=async(fn,label,max=400)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const press=async(code,down=true)=>call('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code:code.length===1?'Key'+code:code,key:code.length===1?code.toLowerCase():code,windowsVirtualKeyCode:code.length===1?code.charCodeAt(0):code==='Escape'?27:0});
 const tap=async(code)=>{await press(code);await press(code,false);await wait(130);};
 const pointer=async(p,type='mouseMoved',extra={})=>call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...extra});
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.navigate',{url:base+'/?world=volume&seed=7'});console.log('navigated');
 let checks=0;const start=await until(async()=>{const p=await state();if(++checks%12===0)console.log('startup waiting',JSON.stringify({p:p?.metrics,session:await get('!!v.session'),body:(await evaluate('document.body.innerText')).slice(0,200)}));return p?.metrics?.chunks>=8&&await get("!!v.session&&s.snapshot?.worldMode==='volume'")&&p;},'actual Planet scene and 3D terrain');
 console.log('startup',JSON.stringify(await get("({worker:v.session?.worker,relay:s.units.find(p=>p.kind==='relay')?.view?.gpuMesh?true:false,units:s.units.length,metrics:v.renderer.metrics})")));assert.equal(start.mode,true);assert.ok(start.metrics.triangles>0);if(process.env.VOLUME_VISUAL_QA==='1'){await until(()=>get("v.session?.worker&&s.units.some(p=>p.kind==='relay'&&!!p.view?.gpuMesh)"),'actual background simulation and GPU large building');}await shot('01-ashfall-volume');console.log('start',JSON.stringify(start));
 await tap('I');await until(()=>evaluate("!document.querySelector('#shade').hidden&&document.querySelector('#cards')?.children.length>0"),'actual existing inventory');await shot('02-existing-inventory');await tap('Escape');
 if(process.env.VOLUME_INITIAL_ONLY==='1'){assert.deepEqual(errors,[]);console.log('VOLUME_INITIAL_PASS');}
 else{
  // Existing build system and hotkeys, real pointer mapped to the physical terrain.
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'5',code:'Digit5',windowsVirtualKeyCode:53});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'5',code:'Digit5',windowsVirtualKeyCode:53});
  await until(()=>get("s.building==='machine'"),'existing generator ghost');
  const w=createPlanetVolume(7);let candidate;
  for(let y=VOLUME_GRID_SPAWN.y-128;y<VOLUME_GRID_SPAWN.y+128&&!candidate;y+=32)for(let x=VOLUME_GRID_SPAWN.x-128;x<VOLUME_GRID_SPAWN.x+128;x+=32){
   const q=projectPlanetPoint(start.camera,volumeGridGround(w,x+16,y+16));if(!q)continue;
   const cell=await get("(()=>{const c=s.getCell("+JSON.stringify(q)+");return c&&!s.placementError(c)?c:null})()");
   if(cell){candidate=q;break;}
  }
  assert.ok(candidate,'legal real volume foundation');await pointer(candidate);await pointer(candidate,'mousePressed',{button:'left',clickCount:1});await pointer(candidate,'mouseReleased',{button:'left',clickCount:1});
  await until(()=>get("s.units.some(p=>p.kind==='machine'&&p.powered)"),'existing powered generator built');await shot('03-existing-build');
  // Dig material directly into the original Ashfall inventory.
  const before=await state(),ground=projectPlanetPoint(before.camera,vadd(before.position,vscale(before.frame.forward,45)));
  assert.ok(ground);await pointer(ground);await tap('F');await until(()=>get('v.world.edits.size>0'),'actual volume excavation',500);await shot('04-real-excavation');
  const mined=await state();assert.ok(mined.edits>0);
  // The freshly built generator or crate may obstruct a cardinal direction.
  // Choose a passable ordinary walking direction rather than teleporting.
  for(const key of ['A','S','D','W']){
   await press(key);for(let n=0;n<12;n++){await wait(150);const p=await state();if(vlength(vsub(p.position,before.position))>110)break;}await press(key,false);await wait(100);
   if(vlength(vsub((await state()).position,before.position))>100)break;
  }
  await until(async()=>{const p=await state();return vlength(vsub(p.position,before.position))>90;},'ordinary radial walk',12);await wait(200);
  const end=await state();await shot('05-physical-world');assert.ok(vlength(vsub(end.position,before.position))>50);
  if(process.env.VOLUME_VISUAL_QA==='1'){
   const motion=await get('v.motionMetrics??[]'),initial=await get("s.units.find(p=>p.kind==='relay').view.gpuMesh.draws");
   await tap('Q');await wait(800);const turned=await get("s.units.find(p=>p.kind==='relay').view.gpuMesh.draws");
   assert.ok(turned>initial,'GPU model genuinely rerenders as camera rotates');
   await shot('05b-rotated-model');
   console.log('VOLUME_VISUAL_METRICS',JSON.stringify({worker:await get('v.session.worker'),relayGpu:true,modelDraws:[initial,turned],motionFrames:motion.length,movingFrames:motion.filter(p=>p.gait>.035).length,zeroTravel:motion.filter(p=>p.travel<.01).length,mesh:end.metrics}));
  }
  await get('(s.saveProgress(),true)');await call('Page.reload');const restored=await until(async()=>{const p=await state();return p?.metrics?.chunks>=8&&await get("!!v.session&&s.snapshot?.worldMode==='volume'")&&p;},'actual saved volume reload');assert.equal(restored.edits,mined.edits);assert.ok(restored.units.some(u=>u.kind==='machine'));assert.ok(vlength(vsub(restored.position,end.position))<25);await shot('06-restored');assert.deepEqual(errors,[]);
  console.log('VOLUME_MAIN_PASS',JSON.stringify({start:{position:start.position,metrics:start.metrics},end:{position:end.position,edits:end.edits,metrics:end.metrics},restored:{position:restored.position,edits:restored.edits},errors}));
 }
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
