import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {beginVolumeScreencast} from './volume-screencast.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {createPlanetVolume,naturalMouth,starterGeologyBodies,vdot,vsub,vnorm,vlength,vadd,vscale} from '../shared/simulation/planet-volume.js';
import {physicalVolumeGridGround as volumeGridGround} from '../shared/simulation/volume-grid.js';
import {unit} from '../shared/simulation/factory.js';
const mode=process.env.VOLUME_COOP;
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
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return "+expression+"})()");
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 const state=()=>get("({position:v.actor.position,frame:v.actor.frame,depth:v.world.radius-Math.hypot(...v.actor.position),yaw:v.yaw,camera:v.camera,travel:v.actor.travel,edits:v.world.edits.size,phase:s.snapshot?.phase,core:s.snapshot?.coreHealth,health:v.actor.health,units:s.units.map(p=>({kind:p.kind,x:p.x,y:p.y,powered:p.powered})),metrics:v.renderer.metrics,mode:s.volumeMode,status:document.querySelector('#game-status').textContent})");
 const until=async(fn,label,max=400)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const press=async(code,down=true)=>call('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code:code.length===1?'Key'+code:code,key:code.length===1?code.toLowerCase():code,windowsVirtualKeyCode:code.length===1?code.charCodeAt(0):code==='Escape'?27:0});
 const tap=async(code)=>{await press(code);await press(code,false);await wait(130);};
 const pointer=async(p,type='mouseMoved',extra={})=>call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...extra});
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.navigate',{url:base+'/?world=volume&seed=7'+(mode?'&coop='+mode:'')});
 const start=await until(async()=>{const p=await state();return p?.metrics?.chunks>=8&&await get('!!v.session&&!!s.snapshot')&&p;},'actual Planet scene and 3D terrain');
 assert.equal(start.mode,true);assert.ok(start.metrics.triangles>0);await shot('01-ashfall-volume');console.log('start',JSON.stringify(start));
 if(process.env.VOLUME_MOUTH_QA==='1'){
  const ready=await until(()=>get('v.renderer.metrics.mouthCuts?.find(m=>m.cut>=180&&m.distance>180)'),'actual mouth LOD from a distance',500);
  console.log('VOLUME_MOUTH_PASS',JSON.stringify(ready));await shot('01a-mouth-at-distance');
 }
 await tap('I');await until(()=>evaluate("!document.querySelector('#shade').hidden&&document.querySelector('#cards')?.children.length>0"),'actual existing inventory');await shot('02-existing-inventory');await tap('Escape');
 const world=createPlanetVolume(7),mouth=naturalMouth(world),held=new Set(),samples=[start];
 async function keys(target){for(const k of [...held])if(!target.includes(k)){await press(k,false);held.delete(k);}for(const k of target)if(!held.has(k)){await press(k,true);held.add(k);}}
 let lastDefense=-Infinity,defenseShots=0,undergroundCheckpoint=false,returning=false;
 async function defend(p){
  if((process.env.VOLUME_BRANCH_QA!=='1'&&process.env.VOLUME_FLORA_SUPPORT_QA!=='1')||p.depth<25||Date.now()-lastDefense<500)return;
  lastDefense=Date.now();const enemies=await get('Object.values(s.snapshot.volumeEnemies??{})');
  for(const e of (enemies??[]).filter(e=>e.cave&&e.kind!=='lamellid'&&vlength(vsub(e.position,p.position))<220).sort((a,b)=>vlength(vsub(a.position,p.position))-vlength(vsub(b.position,p.position)))){
   const q=projectPlanetPoint(p.camera,e.position);if(!q)continue;const at={x:q.x,y:q.y-12*q.scale};
   if(!await get('Boolean(v.aimEnemy('+JSON.stringify(at)+'))'))continue;
   await pointer(at);await pointer(at,'mousePressed',{button:'left',clickCount:1});await pointer(at,'mouseReleased',{button:'left',clickCount:1});defenseShots++;break;
  }
 }
 async function walk(goal,tol=16,max=600){
  let best=Infinity,stall=0;
  for(let i=0;i<max;i++){
   const p=await state(),d=vsub(goal,p.position),h=vsub(d,vscale(p.frame.up,vdot(d,p.frame.up))),distance=vlength(h);if(process.env.VOLUME_BRANCH_QA==='1'&&i>0&&i%100===0)console.log('branch walk progress',i,JSON.stringify({depth:p.depth,position:p.position,goal,distance,phase:p.phase,health:p.health,core:p.core}));
   if(process.env.VOLUME_BRANCH_QA==='1'&&p.phase==='lost')throw Error('actual base destroyed during expedition');if(undergroundCheckpoint&&!returning&&p.depth<15)throw Error('player died/left the cave before planned return');
   await defend(p);
   if(distance<tol){await keys('');return p;}
   const c=Math.cos(p.yaw),s=Math.sin(p.yaw),right=vadd(vscale(p.frame.right,c),vscale(p.frame.forward,s)),forward=vadd(vscale(p.frame.forward,c),vscale(p.frame.right,-s)),x=vdot(h,right),y=vdot(h,forward);
   const target=(Math.abs(x)>.42*Math.abs(y)?(x<0?'A':'D'):'')+(Math.abs(y)>.42*Math.abs(x)?(y<0?'S':'W'):'');await keys(target);await wait(80);
   if(distance<best-2){best=distance;stall=0;}else if(++stall>=12&&p.depth>20){
    console.log('FIRST_MINE_STEP_JUMP',JSON.stringify({distance,depth:p.depth,position:p.position,goal}));
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32});await wait(120);await call('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32});stall=0;best=distance;
   }
   // Cloud software rendering can delay CDP sampling markedly. Release the
   // actual movement key between near-waypoint steps to avoid overshooting
   // the narrow branch and dropping onto a different physical floor.
   if(distance<125){await keys('');await wait(110);}
  }
  await keys('');throw Error('Stuck on physical route '+JSON.stringify([goal,await state()]));
 }
 const [iron,graphite]=starterGeologyBodies(world);
 const route=async(from,target)=>{const steps=Math.max(1,Math.ceil(vlength(vsub(target,from))/45));for(let j=1;j<=steps;j++){await walk(vadd(from,vscale(vsub(target,from),j/steps)),20);await keys('');await wait(160);}};
 const bag=()=>get('({hematite:s.snapshot.bag.hematite??0,resonite:s.snapshot.bag.resonite??0})');
 async function seek(body){
  for(let turn=0;turn<4;turn++){
   const here=await state(),q=projectPlanetPoint(here.camera,body.contact);
   if(q){for(const [dx,dy] of [[0,0],[0,8],[0,-8],[8,0],[-8,0],[16,0],[-16,0],[0,16],[0,-16],[24,0],[-24,0],[0,24],[0,-24],[16,16],[-16,16],[16,-16],[-16,-16],[32,0],[-32,0],[0,32],[0,-32],[24,24],[-24,24],[24,-24],[-24,-24]]){
    const at={x:q.x+dx,y:q.y+dy};if(at.x<10||at.x>1270||at.y<100||at.y>760)continue;await pointer(at);await wait(130);
    const hit=await get("v.aim?.fromPointer&&v.aim.reachable!==false&&v.aim.material==='"+body.material+"'&&v.previewFootprint?.length===4&&({point:v.aim.point,material:v.aim.material})");
    if(hit)return {at,hit,depth:here.depth};
   }}
   await tap('Q');await until(()=>get('v.orbit.yaw===v.orbit.target'),'rotate actual cave face',300);
  }
  return null;
 }
 async function mine(body,needed){
  const before=await bag();let attempts=0;
  while((await bag())[body.material]<before[body.material]+needed&&attempts++<4){
   let target=await seek(body);
   if(!target){const here=await state(),d=vsub(body.contact,here.position),flat=vsub(d,vscale(here.frame.up,vdot(d,here.frame.up)));if(vlength(flat)>8){const goal=vadd(here.position,vscale(vnorm(flat),Math.min(24,vlength(flat)*.35)));console.log('FIRST_MINE_STEP_TOWARD_FACE',JSON.stringify({material:body.material,goal}));await walk(goal,9,180);target=await seek(body);}}
   assert.ok(target,'actual visible reachable '+body.material+' lens, not an inventory grant');console.log('FIRST_MINE_TARGET',JSON.stringify(target));await shot('03-'+body.material+'-face-'+attempts);
   const count=(await bag())[body.material];await tap('F');await until(async()=>((await bag())[body.material]>count),'actual material mined from wall',400);await shot('04-'+body.material+'-mined-'+attempts);
  }
  assert.ok((await bag())[body.material]>=before[body.material]+needed);
 }
 await walk(mouth.approach,17);let current=mouth.approach;
 for(const target of mouth.tunnel.slice(1,4)){await route(current,target);current=target;}
 await route(current,graphite.air);current=graphite.air;console.log('FIRST_MINE_GRAPHITE_POSITION',JSON.stringify((await state()).position));await mine(graphite,1);undergroundCheckpoint=true;
 for(const target of mouth.tunnel.slice(4,6)){await route(current,target);current=target;}
 await route(current,iron.air);current=iron.air;console.log('FIRST_MINE_IRON_POSITION',JSON.stringify((await state()).position));
 if(process.env.VOLUME_CAMERA_QA==='1'){
  const initial=await state();assert.ok(await get('v.devCamera.normal&&v.devCamera.enabled')&&initial.camera.cutaway>.8);
  const a={x:640,y:390};
  for(let i=0;i<4;i++){const b={x:900,y:i===0?135:390};await pointer(a,'mousePressed',{button:'middle',buttons:4,clickCount:1});await pointer(b,'mouseMoved',{buttons:4});await pointer(b,'mouseReleased',{button:'middle',buttons:0,clickCount:1});const pose=await until(async()=>{const p=await state();return p.camera.pitch<.78&&p.camera.pitch>=2*Math.PI/9-.02&&await get('Math.abs(v.devCamera.yawOffset-v.devCamera.targetYaw)<.02')&&p;},'normal cave orbit settles',500);assert.ok(pose.camera.cutaway>.8&&pose.metrics.gl===0);assert.ok(vlength(vsub(pose.position,initial.position))<8);await shot('03-camera-mine-angle-'+i);console.log('FIRST_MINE_CAMERA_ANGLE',i,JSON.stringify({pitch:pose.camera.pitch,yaw:pose.camera.yaw,depth:pose.depth}));}
  await evaluate("document.querySelector('#volume-camera-reset').click()");await until(()=>get('v.devCamera.enabled&&Math.abs(v.devCamera.yawOffset)<.001&&Math.abs(v.devCamera.pitchOffset)<.001&&v.camera.pitch>.9'),'normal camera reset inside first mine');console.log('FIRST_MINE_CAMERA_ORBIT_PASS');
 }
 await mine(iron,2);
 const underground=await state(),carried=await bag();console.log('FIRST_MINE_CARRIED',JSON.stringify({depth:underground.depth,carried}));assert.ok(underground.depth>180&&carried.hematite>=2&&carried.resonite>=1);
 if(process.env.VOLUME_CAMERA_QA==='1'){
  await get('(s.saveProgress(),true)');await call('Page.reload');const loaded=await until(async()=>{const p=await state();return p?.metrics?.chunks>=8&&await get('!!v.session&&!!s.snapshot&&v.devCamera.normal&&v.devCamera.enabled')&&p;},'real save reload inside first mine',500);
  assert.ok(vlength(vsub(loaded.position,underground.position))<25);assert.equal(loaded.edits,underground.edits);assert.deepEqual(await bag(),carried);await shot('04-actual-camera-reload');console.log('FIRST_MINE_CAMERA_RELOAD_PASS');
 }
 returning=true;const back=[...mouth.tunnel.slice(1,6).reverse(),mouth.approach];for(const target of back){await walk(target,24);await keys('');await wait(180);current=target;console.log('FIRST_MINE_RETURN_WAYPOINT',JSON.stringify({target,position:(await state()).position,depth:(await state()).depth}));}
 const returned=await until(()=>get('s.snapshot.research.volume.deepHematiteReturned>=2&&s.snapshot.research.volume.deepGraphiteReturned>=1&&s.snapshot.research.volume'),'continuous return of mined deep minerals',400);console.log('FIRST_MINE_RETURN',JSON.stringify(returned));
 await shot('05-returned-minerals');
 const anchor=volumeGridGround(world,3184,3088,{accurate:true});await walk(anchor,8);console.log('FIRST_MINE_FACTORY_ANCHOR',JSON.stringify((await state()).position));
 for(const [kind,x,y] of [['furnace',3104,2976],['belt',3168,2976],['crate',3200,2976],['machine',3072,3040]]){
  await get("(v.dispatch('build',"+JSON.stringify({kind,x,y,dir:0,portLane:0})+"),true)");
  await until(()=>get("s.units.some(p=>p.kind==='"+kind+"'&&p.x==="+x+"&&p.y==="+y+")"),'actual legal '+kind+' construction',400);
 }
 const furnace=await get("s.units.find(p=>p.kind==='furnace').id");
 for(const [resource,quantity] of [['hematite',2],['resonite',1]])await get("(v.dispatch('transfer',"+JSON.stringify({unitId:furnace,resource,direction:'deposit',quantity})+"),true)");
 const delivered=await until(()=>get("s.units.some(p=>p.kind==='crate'&&p.x===3200&&p.iron>=1)&&s.snapshot.research.volume.ironProduced>=1&&s.snapshot.research.volume.ironDelivered>=1&&s.snapshot.research.volume"),'actual iron smelted and received over physical conveyor, without test power',500);
 assert.equal(await get('s.powerOverride'),false);await shot('06-first-iron-on-surface');assert.deepEqual(errors,[]);console.log('VOLUME_FIRST_MINE_PASS',JSON.stringify({carried,returned,delivered,errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
