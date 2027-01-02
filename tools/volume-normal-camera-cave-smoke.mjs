import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {beginVolumeScreencast} from './volume-screencast.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {createPlanetVolume,naturalMouth,sampleVolumeDensity,vdot,vsub,vnorm,vlength,vadd,vscale} from '../shared/simulation/planet-volume.js';
import {volumeGridGround} from '../shared/simulation/volume-chart.js';
import {unit} from '../shared/simulation/factory.js';
const mode=process.env.VOLUME_COOP,interiorQA=process.env.VOLUME_INTERIOR_QA==='1',entryQA=process.env.VOLUME_ENTRY_QA==='1',qaSeed=Number(process.env.VOLUME_QA_SEED??7);
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-normal-camera-cave-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'exostratum-volume-'));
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
 const state=()=>get("({position:v.actor.position,frame:v.actor.frame,depth:v.world.radius-Math.hypot(...v.actor.position),yaw:v.camera?.interior&&v.interiorBlend>.5?v.camera.yaw:v.yaw,camera:v.camera,travel:v.actor.travel,edits:v.world.edits.size,phase:s.snapshot?.phase,core:s.snapshot?.coreHealth,health:v.actor.health,units:s.units.map(p=>({kind:p.kind,x:p.x,y:p.y,powered:p.powered})),metrics:v.renderer.metrics,mode:s.volumeMode,status:document.querySelector('#game-status').textContent})");
 const until=async(fn,label,max=400)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const press=async(code,down=true)=>call('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code:code.length===1?'Key'+code:code,key:code.length===1?code.toLowerCase():code,windowsVirtualKeyCode:code.length===1?code.charCodeAt(0):code==='Escape'?27:0});
 const tap=async(code)=>{await press(code);await press(code,false);await wait(130);};
 const pointer=async(p,type='mouseMoved',extra={})=>call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...extra});
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.navigate',{url:base+'/?seed='+qaSeed+(mode?'&coop='+mode:'')+(interiorQA?'':'&caveCamera=cut')});
 const start=await until(async()=>{const p=await state();return p?.metrics?.chunks>=8&&await get('!!v.session&&!!s.snapshot')&&p;},'actual Planet scene and 3D terrain');
 assert.equal(start.mode,true);assert.ok(start.metrics.triangles>0);await shot('01-ashfall-volume');console.log('start',JSON.stringify(start));
 if(process.env.VOLUME_MOUTH_QA==='1'){
  const ready=await until(()=>get('v.renderer.metrics.mouthCuts?.find(m=>m.cut>=180&&m.distance>180)'),'actual mouth LOD from a distance',500);
  console.log('VOLUME_MOUTH_PASS',JSON.stringify(ready));await shot('01a-mouth-at-distance');
 }
 await tap('I');await until(()=>evaluate("!document.querySelector('#shade').hidden&&document.querySelector('#cards')?.children.length>0"),'actual existing inventory');await shot('02-existing-inventory');await tap('Escape');
 const world=createPlanetVolume(qaSeed),mouth=naturalMouth(world),held=new Set(),samples=[start];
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
    console.log('CAVE_STEP_JUMP',JSON.stringify({distance,depth:p.depth,position:p.position,goal}));
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32});await wait(120);await call('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32});stall=0;best=distance;
   }
   // Cloud software rendering can delay CDP sampling markedly. Release the
   // actual movement key between near-waypoint steps to avoid overshooting
   // the narrow branch and dropping onto a different physical floor.
   if(distance<125){await keys('');await wait(110);}
  }
  await keys('');throw Error('Stuck on physical route '+JSON.stringify([goal,await state()]));
 }
 if(process.env.VOLUME_MOUTH_FAR_QA==='1'){
  const initial=await state(),up=initial.frame.up,toward=vsub(mouth.surface,initial.position),away=vnorm(vscale(vsub(toward,vscale(up,vdot(toward,up))),-1)),goal=vscale(vnorm(vadd(initial.position,vscale(away,360))),world.radius);
  await walk(goal,40);for(let i=0;i<10;i++)await pointer({x:640,y:400},'mouseWheel',{deltaX:0,deltaY:240});
  await until(()=>get('v.distance===1150&&Math.abs(v.visualZoom-580/1150)<.025'),'far zoom');
  const far=await until(()=>get('v.renderer.metrics.mouthCuts?.find(m=>m.cut>=180&&m.distance>420)'),'same actual mouth remains prepared from far away',600);
  console.log('VOLUME_MOUTH_FAR_PASS',JSON.stringify(far));await shot('01b-mouth-far-no-ring');
  await get('(v.distance=580,true)');await until(()=>get('Math.abs(v.visualZoom-1)<.025'),'restore original optical zoom');
 }
 if(entryQA)await evaluate("(()=>{const s=window.__ashTestGame.scene.getScenes(true)[0],v=s.volumePlanet;window.__entryFrames=[];s.events.on('postupdate',()=>{const c=v.camera,a=v.avatarProjection;if(c&&a&&window.__entryFrames.length<20000)window.__entryFrames.push({t:performance.now(),x:a.x,y:a.y,scale:(s.player.volumePhysicalScale??s.player.scaleX),distance:c.distance,blend:c.interiorBlend??0,depth:v.frameDepth,position:[...v.actor.position],notebook:!!v.caveNotebookVisible,opener:!document.querySelector(\"#volume-cave-map-open\").hidden})});return true})()");
 if(process.env.VOLUME_ENTRY_NIGHT_QA==='1'){await evaluate('(()=>{const phase=document.querySelector("#volume-solar-phase"),rate=document.querySelector("#volume-solar-rate");phase.value=720;phase.dispatchEvent(new Event("input",{bubbles:true}));rate.value=0;rate.dispatchEvent(new Event("input",{bubbles:true}));return true})()');for(let i=0;i<5;i++)await pointer({x:640,y:400},'mouseWheel',{deltaX:0,deltaY:-240});} await walk(mouth.approach,17);await shot('03-natural-mouth');const approach=await state();samples.push(approach);console.log('approach',approach.position,approach.depth);
 if(process.env.VOLUME_MOUTH_ORBIT_QA==='1'){
  const baseDistance=await get('v.distance');for(let i=0;i<5;i++)await pointer({x:640,y:400},'mouseWheel',{deltaX:0,deltaY:-240});await until(()=>get('v.distance===300&&Math.abs(v.visualZoom-580/300)<.03'),'zoomed actual cave entrance');
  for(let i=0;i<4;i++){const p=await state();assert.ok(p.camera.cutaway<.16&&p.metrics.gl===0);await shot('03m-mouth-orbit-'+i);const prior=await get('v.orbit.yaw');await press('Q');await wait(180);await press('Q',false);await until(()=>get('v.orbit.yaw===v.orbit.target&&Math.abs(v.orbit.yaw-('+prior+'))>20'),'next physical mouth view');}
  await evaluate('document.querySelector("#volume-dev-camera").click()');await until(()=>get('v.devCamera.enabled'),'entrance DEV');
  await pointer({x:650,y:500},'mousePressed',{button:'middle',buttons:4,clickCount:1});await pointer({x:650,y:360},'mouseMoved',{button:'middle',buttons:4});await pointer({x:650,y:360},'mouseReleased',{button:'middle',buttons:0,clickCount:1});
  const low=await until(()=>get('v.camera.pitch<.35&&({pitch:v.camera.pitch,gl:v.renderer.metrics.gl})'),'low-angle real entrance');assert.equal(low.gl,0);await shot('03m-mouth-low');
  await evaluate('document.querySelector("#volume-dev-camera").click()');await until(()=>get('!v.devCamera.enabled&&v.camera.pitch>.7'),'restore normal entrance camera');for(let i=0;i<Math.ceil((baseDistance-300)/65);i++)await pointer({x:640,y:400},'mouseWheel',{deltaX:0,deltaY:240});await get('(v.distance='+baseDistance+',true)');await until(()=>get('Math.abs(v.visualZoom-580/'+baseDistance+')<.03'),'restore entrance zoom');console.log('VOLUME_MOUTH_ORBIT_PASS',JSON.stringify(low));
 }
 if(process.env.VOLUME_DECOR_QA==='1'){
  let found=null,turns=0;
  for(let i=0;i<4;i++){await wait(700);const m=await get('v.caveDecorMetrics');console.log('ENTRANCE_DECOR',JSON.stringify(m));
   if(m?.entranceVisible>0&&m.maximumAlpha>.2){found=m;await shot('03a-preloaded-entrance-decor');break;}
   await tap('Q');turns++;await until(()=>get('v.orbit.yaw===v.orbit.target'),'entrance camera angle');
  }
  assert.ok(found,'entrance decor visible before depth threshold');assert.ok(approach.depth<20);
  while(turns%4!==0){await tap('Q');turns++;await until(()=>get('v.orbit.yaw===v.orbit.target'),'restore entrance yaw');}
  console.log('VOLUME_DECOR_PASS',JSON.stringify(found));
 }
 const stopVideo=process.env.VOLUME_VIDEO_QA==='1'?await beginVolumeScreencast(socket,call,out,'entrance-in-motion'):null;
 const scavengerQA=process.env.VOLUME_SCAVENGER_QA==='1',branchQA=process.env.VOLUME_BRANCH_QA==='1'||scavengerQA,loopBranch=branchQA?mouth.branches.find(b=>b.id==='loop'):null;
 const floraQA=process.env.VOLUME_FLORA_SUPPORT_QA==='1',mainPath=loopBranch?[...mouth.tunnel.slice(1,4),...loopBranch.path.slice(1),...mouth.tunnel.slice(6)]:floraQA?mouth.tunnel.slice(1,4):mouth.tunnel.slice(1);
 const forkIndex=2;
 let forkVideo=null,scavengerSeen=null;
 async function observeScavenger(){
  const p=await state(),all=await get('Object.values(s.snapshot.volumeEnemies??{})');
  if(!scavengerSeen)console.log('SCAVENGER_DIAG',JSON.stringify({depth:p.depth,cave:(all??[]).filter(e=>e.cave).map(e=>({id:e.id,kind:e.kind,phase:e.phase,distance:Math.round(vlength(vsub(e.position,p.position)))})),render:await get('v.combatMetrics')}));
  for(const e of (all??[]).filter(e=>e.kind==='lamellid'&&e.id.includes('branch:loop:'))){
   const q=projectPlanetPoint(p.camera,e.position);if(!q||q.x<110||q.x>1100||q.y<120||q.y>670)continue;
   const at={x:q.x,y:q.y-9*q.scale};const hit=await get('v.aimEnemy('+JSON.stringify(at)+')?.id');if(hit!==e.id){console.log('SCAVENGER_VISIBILITY_DIAG',JSON.stringify({id:e.id,phase:e.phase,at,hit,position:e.position,viewer:p.position}));continue;}
   if(scavengerSeen?.phase==='forage'||scavengerSeen&&e.phase!=='forage')continue;
   scavengerSeen={id:e.id,phase:e.phase,depth:p.depth,health:e.health,position:e.position};await pointer(at);await shot('04c-native-lamellid');console.log('VOLUME_SCAVENGER_OBSERVED',JSON.stringify(scavengerSeen));
  }
 }

 for(const [i,target] of mainPath.entries()){
  if(loopBranch&&i>forkIndex&&i<=forkIndex+loopBranch.path.length-1){
   const from=mainPath[i-1],len=vlength(vsub(target,from)),steps=Math.ceil(len/44);
   for(let j=1;j<steps;j++)await walk(vadd(from,vscale(vsub(target,from),j/steps)),20);
  }
  const p=await walk(target,18);await keys('');await wait(400);const s=await state();samples.push(s);console.log('tunnel',i,s.position,s.depth);if(interiorQA&&s.camera.interior){assert.ok(sampleVolumeDensity(world,s.camera.eye)<0,'interior camera remains in air at waypoint');assert.equal(s.metrics.gl,0);assert.ok(!s.metrics.sectionVisualPending);console.log('INTERIOR_WAYPOINT',JSON.stringify({i,depth:s.depth,distance:s.camera.distance,pitch:s.camera.pitch}));}await shot('04-tunnel-'+i);if(process.env.VOLUME_MOUTH_ORBIT_QA==='1'&&i===0){assert.ok(s.camera.cutaway<.30,'open descent should retain exterior');console.log('VOLUME_OPEN_DESCENT_PASS',s.depth,s.camera.cutaway);}if(scavengerQA&&i>=forkIndex){for(let j=0;j<3;j++){await observeScavenger();if(scavengerSeen?.phase==='forage')break;await wait(300);}}if(i===1&&stopVideo)await stopVideo();
  if(loopBranch&&i===forkIndex){
   undergroundCheckpoint=true;
   await until(()=>get('!document.querySelector("#volume-cave-map").hidden&&v.renderer.metrics.sectionConnectivity?.walkable>0'),'real fork section');
   await press('M');await wait(100);await press('M',false);await until(()=>evaluate('document.querySelector("#volume-cave-map canvas").hidden'),'map closed for fork');
   await shot('04a-fork-map-off');
   if(process.env.VOLUME_FORK_VIDEO_QA==='1')forkVideo=await beginVolumeScreencast(socket,call,out,'fork-map-off');
   if(!scavengerQA){await tap('Q');await until(async()=>{const p=await state();if(p.depth<25)throw Error('died while inspecting fork');await defend(p);return get('v.orbit.yaw===v.orbit.target&&v.renderer.metrics.sectionConnectivity?.walkable>0');},'fork camera rotation');await shot('04a-fork-map-off-orbit');await tap('E');await until(async()=>{const p=await state();if(p.depth<25)throw Error('died while inspecting fork');await defend(p);return get('v.orbit.yaw===v.orbit.target&&v.renderer.metrics.sectionConnectivity?.walkable>0');},'restore fork camera');}
   console.log('VOLUME_FORK_MAP_OFF_PASS',JSON.stringify(await get('v.renderer.metrics.sectionConnectivity')));if(forkVideo){await forkVideo();forkVideo=null;}
  }
  if(loopBranch&&i===forkIndex+loopBranch.path.length-1){await shot('04a-loop-exit-map-off');if(forkVideo){await forkVideo();forkVideo=null;}await press('M');await wait(100);await press('M',false);await until(()=>evaluate('!document.querySelector("#volume-cave-map canvas").hidden'),'reopen notebook after loop');console.log('VOLUME_PHYSICAL_LOOP_PASS',s.depth);}
 }
 if(scavengerQA){assert.ok(scavengerSeen,'actual organically spawned visible lamellid in starter loop');console.log('VOLUME_SCAVENGER_PASS',JSON.stringify(scavengerSeen));}
 const routeBranch=process.env.VOLUME_BRANCH_QA==='1'?mouth.branches.find(b=>b.id==='deep'):null;
 if(routeBranch){
  for(const [i,target] of routeBranch.path.slice(1).entries()){const from=routeBranch.path[i],steps=Math.ceil(vlength(vsub(target,from))/44),last=i===routeBranch.path.length-2;for(let j=1;j<steps;j++)await walk(vadd(from,vscale(vsub(target,from),j/steps)),last&&j===steps-1?30:20);await walk(target,last?46:18);await keys('');await wait(400);const s=await state();samples.push(s);console.log('branch deep',i,s.position,s.depth);await shot('04b-deep-branch-'+i);}
  assert.ok((await state()).depth>405,'actual extended starter descent');
 }
 let extended=false;if(floraQA&&(await state()).depth<=120){extended=true;const from=mouth.tunnel[3],target=mouth.tunnel[4],steps=Math.ceil(vlength(vsub(target,from))/42);for(let j=1;j<=steps;j++){await walk(vadd(from,vscale(vsub(target,from),j/steps)),20);await keys('');await wait(250);}console.log('EXTENDED_PHYSICAL_ROUTE',JSON.stringify(await state()));}
 const deep=await until(async()=>{const p=await state();return p.depth>(routeBranch?405:120)&&p;},'natural descent into same physical volume',400);
 if(interiorQA){
  assert.ok(deep.camera.interior&&deep.depth>120&&sampleVolumeDensity(world,deep.camera.eye)<0);
  assert.ok(await evaluate('document.querySelector("#volume-cave-map").hidden'));if(process.env.VOLUME_MAP_TRANSITION_QA==='1'){const rows=await evaluate('window.__entryFrames');assert.ok(rows.length>30&&rows.every(f=>!f.notebook)&&rows.some(f=>f.opener),'optional map never flashes while entering and opener appears');console.log('MAP_ENTRY_STABLE',JSON.stringify({frames:rows.length,flashes:rows.filter(f=>f.notebook).length,opener:rows.filter(f=>f.opener).length}));}
  for(let i=0;i<4;i++){const prior=await get('v.orbit.yaw');await tap('Q');await until(()=>get('v.orbit.yaw===v.orbit.target&&v.orbit.yaw!=='+prior),'physical orbit');const a=await state();assert.ok(sampleVolumeDensity(world,a.camera.eye)<0);assert.equal(a.metrics.gl,0);await shot('05-interior-angle-'+i);console.log('INTERIOR_ANGLE',i,a.camera.distance);}
  await tap('M');await until(()=>get('!document.querySelector("#volume-cave-map").hidden&&v.caveMapMetrics?.points>0&&v.caveMapMetrics'),'optional physical notebook');await shot('05-optional-notebook');if(process.env.VOLUME_MAP_TRANSITION_QA==='1'){assert.ok(await evaluate('!document.querySelector("#volume-cave-camera-toggle")&&!document.querySelector("#volume-stable-cave-camera")'));for(const expected of [false,true]){await evaluate('document.querySelector("#volume-cave-section-dev").click()');await until(()=>get('v.interiorEnabled==='+expected),'DEV section toggle');await wait(800);assert.ok(await get('v.caveNotebookVisible'));}console.log('MAP_MODE_STABLE');}await tap('M');await until(()=>evaluate('document.querySelector("#volume-cave-map").hidden'),'close optional notebook');
  returning=true;for(const [i,target] of [...mouth.tunnel].reverse().slice(1).entries()){const back=await walk(target,24);console.log('INTERIOR_RETURN',JSON.stringify({i,depth:back.depth,distance:back.camera.distance,interior:back.camera.interior??false}));if(back.camera.interior)assert.ok(sampleVolumeDensity(world,back.camera.eye)<0);}
  await walk(mouth.approach,24);if(entryQA){const outside=vscale(vnorm(vadd(mouth.surface,vscale(mouth.entry.forward,-245))),world.radius);await walk(outside,25);}const end=await until(async()=>{const p=await state();return p.depth<45&&!p.camera.interior&&p.health>0&&p.core>0&&p;},'continuous camera restores exact exterior');await shot('08-return-surface');assert.deepEqual(errors,[]);console.log('VOLUME_INTERIOR_ROUTE_PASS',JSON.stringify({depth:deep.depth,returned:end.depth,health:end.health,core:end.core,errors}));
  if(entryQA){const samples=await evaluate('window.__entryFrames');await writeFile(join(out,'entry-frames.json'),JSON.stringify(samples));console.log('ENTRY_FRAME_TRACE',samples.length);}
 }else if(process.env.VOLUME_LOCAL_RETURN_QA==='1'){
  assert.ok(!mode,'local notebook QA only');const metrics=()=>get('v.caveMapMetrics?.known&&v.caveMapMetrics.points>0&&v.caveMapMetrics.trail>3&&v.caveMapMetrics.routeSegments>0&&v.caveMapMetrics.routeCrossings>0&&v.caveMapMetrics.returnStep&&v.caveMapMetrics');const map=await until(metrics,'actual local depth-filtered return path');const caption=await evaluate('document.querySelector(".volume-cave-map-caption").textContent');assert.ok(caption.includes('Обратный путь')&&caption.includes('↑ выше')&&caption.includes('След. отметка'));assert.ok(map.returnStep.distance>=12&&map.returnStep.distance<=60&&map.returnStep.known);await shot('05-local-return-path');const saved=await call('Runtime.evaluate',{expression:'window.__ashTestGame.scene.getScenes(true)[0].saveProgressAsync()',returnByValue:true,awaitPromise:true});assert.equal(saved.result.value,true);await call('Page.reload');const restored=await until(metrics,'actual local return route restored across reload');assert.ok(Math.abs(restored.length-map.length)<30&&restored.returnStep.known&&restored.returnStep.distance>=12);const back=await state();assert.ok(back.depth>120&&vlength(vsub(back.position,deep.position))<25);await shot('07-local-return-restored');assert.deepEqual(errors,[]);console.log('VOLUME_LOCAL_RETURN_PASS',JSON.stringify({map,restored,caption,depth:back.depth,errors}));
 }else{
 const freeBefore=await state();assert.ok(await get('v.devCamera.normal&&v.devCamera.enabled')&&freeBefore.camera.cutaway>.8);
 const aimPoint={x:640,y:390};
 for(let i=0;i<4;i++){const end={x:900,y:i===0?135:390};await pointer(aimPoint,'mousePressed',{button:'middle',buttons:4,clickCount:1});await pointer(end,'mouseMoved',{buttons:4});await pointer(end,'mouseReleased',{button:'middle',buttons:0,clickCount:1});const pose=await until(async()=>{const p=await state();return p.camera.pitch<.78&&p.camera.pitch>=2*Math.PI/9-.02&&await get('Math.abs(v.devCamera.yawOffset-v.devCamera.targetYaw)<.02')&&p;},'normal cave free orbit settles at low pitch',500);assert.ok(pose.camera.cutaway>.8&&pose.metrics.gl===0);assert.ok(vlength(vsub(pose.position,freeBefore.position))<8);await shot('05-free-cave-low-'+i);console.log('FREE_CAVE_ANGLE',i,JSON.stringify({pitch:pose.camera.pitch,yaw:pose.camera.yaw,depth:pose.depth,section:pose.metrics.sectionConnectivity}));}
 await evaluate("document.querySelector('#volume-camera-reset').click()");await until(()=>get('v.devCamera.enabled&&Math.abs(v.devCamera.yawOffset)<.001&&Math.abs(v.devCamera.pitchOffset)<.001&&v.camera.pitch>.9'),'normal camera reset in cave');
 console.log('VOLUME_NORMAL_CAMERA_CAVE_ORBIT_PASS');
 if(process.env.VOLUME_CAVE_LIGHT_QA==='1'){
  const light=await until(()=>get('v.renderer.metrics.caveShadow?.active&&v.renderer.metrics.caveShadow.triangles>0&&v.renderer.metrics.caveShadow'),'physical six-face cave headlamp',400);
  assert.ok(light.supported&&light.updates>0&&light.size===128);assert.equal((await state()).metrics.gl,0);await shot('05c-cave-shadow-on');
  await evaluate('document.querySelector("[data-effect=caveShadows]").click()');await until(()=>get('!v.camera.caveShadows&&!v.renderer.metrics.caveShadow.active'),'actual cave shadow setting disabled');await shot('05d-cave-shadow-off');
  await evaluate('document.querySelector("[data-effect=caveShadows]").click()');await until(()=>get('v.camera.caveShadows&&v.renderer.metrics.caveShadow.active'),'actual cave shadow setting restored');await shot('05e-cave-shadow-restored');
  console.log('VOLUME_CAVE_LIGHT_PASS',JSON.stringify(light));
 }

 if(process.env.VOLUME_MINING_OUTLINE_QA==='1'){const map=await until(()=>get('v.caveMapMetrics?.known&&v.caveMapMetrics.points>0&&v.caveMapMetrics.trail>3&&v.caveMapMetrics'),'actual connected cave map and walked breadcrumb route',400);assert.ok(map.routeSegments>0&&map.routeCrossings>0,'actual local return route and transition marker on deep floor');const mapCaption=await evaluate('document.querySelector(".volume-cave-map-caption").textContent');assert.ok(mapCaption.includes('Обратный путь')&&mapCaption.includes('↑ выше'),'actual route shows the upward transition separately from other floors');console.log('VOLUME_CAVE_MAP_PASS',JSON.stringify(map));const toggleMap=async(expected)=>{await press('M');await wait(180);await press('M',false);await wait(220);if(await evaluate('document.querySelector("#volume-cave-map canvas").hidden')!==expected){const q=await evaluate('(()=>{const r=document.querySelector("#volume-cave-map button").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');await pointer(q);await pointer(q,'mousePressed',{button:'left',clickCount:1});await pointer(q,'mouseReleased',{button:'left',clickCount:1});console.log('MAP_TOGGLE_BUTTON_FALLBACK');}};const mapStatus=()=>get('({depth:v.world.radius-Math.hypot(...v.actor.position),health:v.actor.health,hidden:document.querySelector("#volume-cave-map").hidden,mapHidden:document.querySelector("#volume-cave-map canvas").hidden,time:s.snapshot.time,enemyCount:Object.keys(s.snapshot.volumeEnemies??{}).length})');try{await toggleMap(true);await until(()=>evaluate('document.querySelector("#volume-cave-map canvas").hidden'),'map toggle off',70);console.log('MAP_TOGGLE_OFF',JSON.stringify(await mapStatus()));await toggleMap(false);await until(()=>evaluate('!document.querySelector("#volume-cave-map canvas").hidden'),'map toggle on',70);console.log('MAP_TOGGLE_ON',JSON.stringify(await mapStatus()));}catch(e){console.log('MAP_TOGGLE_DIAGNOSTIC',JSON.stringify(await mapStatus()));await shot('05-map-toggle-diagnostic');throw e;}}await shot('05-underground');assert.ok(deep.depth>120);
 if(process.env.VOLUME_PARTICLE_QA==='1'){const m=await until(()=>get('v.particleMetrics?.caveCount>2&&v.renderer.metrics.particles?.caveCount>2&&({cpu:v.particleMetrics,gpu:v.renderer.metrics.particles,gl:v.renderer.metrics.gl})'),'actual cave-native particles with depth-tested GPU batch',400);assert.equal(m.gl,0);assert.equal(m.gpu.drawCalls,1);assert.ok(m.cpu.caveFloraEmitters>0);console.log('VOLUME_CAVE_PARTICLES_PASS',JSON.stringify(m));await shot('05p-cave-particles');}
 if(process.env.VOLUME_PARTICLE_POLISH_QA==='1'){
  await evaluate('(()=>{const s=window.__ashTestGame.scene.getScenes(true)[0],v=s.volumePlanet,fn=v.renderer.render;v.renderer.render=function(...a){window.__caveParticleArgs=a;return fn.apply(this,a)};window.__caveParticleOriginal=fn;window.__caveParticleScene=s;return true})()');
  const flora=await until(()=>get('v.particleMetrics?.sources?.["cave-flora"]>3&&window.__caveParticleArgs?.[6]?.sourceIds?.includes(8)&&({particles:v.particleMetrics,gl:v.renderer.metrics.gl})'),'actual cave flora spores',250);assert.equal(flora.gl,0);
  await evaluate('(()=>{window.__caveParticleScene.scene.pause();return true})()');await wait(250);
  const boxes=await evaluate(`(()=>{const [c,,,,,,p]=window.__caveParticleArgs,b=p.data,boxes=[];for(let i=0;i<p.count;i++){if(p.sourceIds[i]!==8)continue;const j=i*12,dx=b[j]-c.eye[0],dy=b[j+1]-c.eye[1],dz=b[j+2]-c.eye[2],d=v=>v[0]*dx+v[1]*dy+v[2]*dz,z=d(c.view),w=c.distance*(1-c.perspective)+z*c.perspective,s=c.scale/w,x=c.width/2+d(c.right)*s,y=c.height/2+d(c.up)*s,r=Math.max(2,b[j+6]*s/2+3);if(z>c.near&&x>=0&&x<c.width&&y>=0&&y<c.height)boxes.push([Math.round(x),Math.round(y),Math.ceil(r)])}return boxes})()`);assert.ok(boxes.length>0);
  await evaluate(`(()=>{const v=window.__caveParticleScene.volumePlanet,a=[...window.__caveParticleArgs],p=a[6],ids=Array.from(p.sourceIds).map((s,i)=>s===8?i:-1).filter(i=>i>=0),data=new Float32Array(ids.length*12);for(let i=0;i<ids.length;i++)data.set(p.data.subarray(ids[i]*12,ids[i]*12+12),i*12);a[6]={data,sourceIds:new Uint8Array(ids.length).fill(8),count:ids.length,caveCount:ids.length,surfaceCount:0};window.__caveParticleOriginal.apply(v.renderer,a);return true})()`);await wait(200);await shot('05p-flora-only');
  await evaluate('(()=>{const v=window.__caveParticleScene.volumePlanet,a=[...window.__caveParticleArgs];a[6]=null;window.__caveParticleOriginal.apply(v.renderer,a);return true})()');await wait(200);await shot('05p-flora-off');await writeFile(join(out,'cave-flora-boxes.json'),JSON.stringify(boxes));
  await evaluate('(()=>{const s=window.__caveParticleScene;s.volumePlanet.renderer.render=window.__caveParticleOriginal;s.scene.resume();return true})()');console.log('VOLUME_CAVE_FLORA_PARTICLES_PASS',JSON.stringify({flora,boxes:boxes.length}));
  await until(()=>get('Number.isFinite(v.distance)&&v.distance>0&&v.renderer.metrics.particles.drawn>0'),'actual scene resumed after particle isolation');
  const fauna=await get('v.particleMetrics?.sources?.fauna??0');assert.ok(fauna>0,'actual moving cave fauna emitted dust during the route');console.log('VOLUME_CAVE_FAUNA_PARTICLE_PASS',JSON.stringify({fauna,near:await get('Object.values(s.snapshot.volumeEnemies??{}).filter(e=>e.moving&&Math.hypot(...e.position.map((p,i)=>p-v.actor.position[i]))<360).length')}));
 }
 if(process.env.VOLUME_CAVE_ECOLOGY_QA==='1'){const decor=await until(()=>get('v.caveDecorMetrics?.types?.fan>0&&v.caveDecorMetrics.maximumAlpha>.2&&v.caveDecorMetrics'),'visible natural vein fan colony',160);console.log('VOLUME_CAVE_ECOLOGY_PASS',JSON.stringify(decor));await shot('05e-native-cave-colony');}
 if(process.env.VOLUME_DEPTH_BILLBOARD_QA==='1'){const m=await until(()=>get('v.renderer.metrics.depthBillboards?.drawn>0&&v.renderer.metrics'),'real cave depth-tested art',160);assert.equal(m.gl,0);assert.ok(m.depthBillboards.textures<=160);assert.equal(m.depthBillboards.drawCalls,1);console.log('VOLUME_CAVE_DEPTH_BILLBOARD_PASS',JSON.stringify(m.depthBillboards));await shot('05f-depth-tested-flora');}
 if(floraQA){
  undergroundCheckpoint=true;const guarded=async()=>{const p=await state();assert.ok(p.depth>120&&p.health>0&&p.core>0,'actual live underground view, no respawn');await defend(p);return p;};
  const baseDistance=await get('v.distance');for(let i=0;i<5;i++)await pointer({x:640,y:400},'mouseWheel',{deltaX:0,deltaY:-240});await until(async()=>{await guarded();return get('v.distance===300&&Math.abs(v.visualZoom-580/300)<.03');},'zoomed actual cave flora');
  for(let i=0;i<4;i++){const m=await until(async()=>{await guarded();return get('v.renderer.metrics.depthBillboards?.grounded>0&&v.renderer.metrics.depthBillboards');},'actual plants supported on rock at current yaw');assert.equal(m.drawCalls,1);console.log('VOLUME_FLORA_SUPPORT_VIEW',i,JSON.stringify(m));await guarded();await shot('05k-supported-flora-'+i);const prior=await get('v.orbit.yaw');await press('Q');await wait(180);await press('Q',false);await until(async()=>{await guarded();return get('v.orbit.yaw===v.orbit.target&&Math.abs(v.orbit.yaw-('+prior+'))>20');},'next actual camera orbit');}
  for(let i=0;i<Math.ceil((baseDistance-300)/65);i++)await pointer({x:640,y:400},'mouseWheel',{deltaX:0,deltaY:240});await get('(v.distance='+baseDistance+',true)');await until(()=>get('Math.abs(v.visualZoom-580/'+baseDistance+')<.03'),'restore zoom');console.log('VOLUME_FLORA_SUPPORT_PASS');
 }
 if(process.env.VOLUME_BILLBOARD_OVERHEAD_QA==='1'){
  await evaluate('document.querySelector("#volume-dev-camera").click()');await until(()=>get('v.devCamera.enabled'),'DEV mode enabled');
  await pointer({x:650,y:280},'mousePressed',{button:'middle',buttons:4,clickCount:1});await pointer({x:650,y:520},'mouseMoved',{button:'middle',buttons:4});await pointer({x:650,y:520},'mouseReleased',{button:'middle',buttons:0,clickCount:1});
  const m=await until(async()=>{if(floraQA){const p=await state();assert.ok(p.depth>120&&p.health>0);await defend(p);}return get('v.camera.pitch>1.40&&v.renderer.metrics.depthBillboards?.drawn>0&&({pitch:v.camera.pitch,depthArt:v.renderer.metrics.depthBillboards})');},'real near-overhead cave billboards',200);console.log('VOLUME_BILLBOARD_OVERHEAD_PASS',JSON.stringify(m));await shot('05g-overhead-flora');
  await evaluate('document.querySelector("#volume-dev-camera").click()');await until(()=>get('!v.devCamera.enabled'),'restore normal cave camera');
 }
 if(process.env.VOLUME_GUIDE_QA==='1'){assert.equal(await get("s.children.list.some(o=>o.name==='volume-cave-return-guide')"),false,'no painted ground return arrows');console.log('VOLUME_NO_GROUND_GUIDE_PASS');await shot('05d-natural-cave-floor');}
 if(process.env.VOLUME_SECTION_QA==='1'){const connected=await until(()=>get('v.renderer.metrics.sectionConnectivity?.reachable>0&&v.renderer.metrics.sectionConnectivity?.hiddenAir>0&&v.renderer.metrics.sectionConnectivity'),'connected physical cave section');console.log('VOLUME_SECTION_PASS',JSON.stringify(connected));await shot('05a-connected-cutaway');await tap('Q');await until(()=>get('v.orbit.yaw===v.orbit.target'),'cave orbit');await shot('05b-connected-orbit');await tap('E');await until(()=>get('v.orbit.yaw===v.orbit.target'),'return cave yaw');}
 // The player can mine freely along a naturally reachable cave wall using F.
 const before=await state();let picked=null;
 for(let dy=-100;dy<=100&&!picked;dy+=16)for(let dx=-100;dx<=100;dx+=16){
  const q={x:before.camera.width/2+dx,y:before.camera.height/2+dy};
  const candidate=await get("(()=>{const v=s.volumePlanet,p="+JSON.stringify(q)+";return v.camera&&p})()");if(candidate){await pointer(q);await wait(50);if(await get(process.env.VOLUME_MINERAL_QA==='1'?"v.aim?.fromPointer&&v.aim.reachable!==false&&v.previewFootprint?.length===4&&['resonite','hematite','cuprite','cassiterite','sulfur','crystal'].includes(v.aim.material)":process.env.VOLUME_MINING_OUTLINE_QA==='1'?'v.aim?.fromPointer&&v.aim.reachable!==false&&v.previewFootprint?.length===4&&Array.isArray(v.aim.normal)&&Math.abs(v.aim.normal.reduce((a,n,i)=>a+n*v.actor.frame.up[i],0))<.8':'v.aim?.fromPointer&&v.aim.reachable!==false')){picked=q;break;}}
 }
 if(process.env.VOLUME_MINING_OUTLINE_QA==='1'){assert.ok(picked,'actual reachable targeted cave rock has four point outline');await shot('05c-cave-mining-outline');console.log('VOLUME_MINING_OUTLINE_PASS');}
 let selectedMaterial=null;if(picked){await pointer(picked);selectedMaterial=await get('v.aim?.material');if(process.env.VOLUME_MINERAL_QA==='1'){assert.ok(['resonite','hematite','cuprite','cassiterite','sulfur','crystal'].includes(selectedMaterial));await shot('05h-visible-mineral-face');}
  await press('F');try{await until(()=>get('v.world.edits.size>0'),'real cave excavation');}finally{await press('F',false);}if(process.env.VOLUME_MINERAL_QA==='1')console.log('VOLUME_MINERAL_REAL_MINE_PASS',JSON.stringify({selectedMaterial,edits:(await state()).edits}));}
 else{await tap('F');await until(()=>get('v.world.edits.size>0'),'real cave excavation fallback');}
 const mined=await state();assert.ok(mined.edits>0);assert.ok(mined.depth>120,'must remain underground after mining, not have respawned at base');await shot('06-excavation');
 if(process.env.VOLUME_PROGRAMME_QA==='1'){const evidence=await until(()=>get('s.snapshot.research?.volume?.handMined>0&&s.snapshot.research.volume'),'real mining evidence');assert.equal(evidence.returnedSurveys,0);assert.ok(evidence.depth>=120);}
 let restored=mined;if(!mode){await get('(s.saveProgress(),true)');await call('Page.reload');restored=await until(async()=>{const p=await state();return p?.metrics?.chunks>=8&&await get('!!v.session&&!!s.snapshot')&&p;},'actual saved position underground');}
 assert.equal(restored.edits,mined.edits);assert.ok(restored.depth>120,'save restored player underground');assert.ok(vlength(vsub(restored.position,mined.position))<25);if(!mode&&process.env.VOLUME_MINING_OUTLINE_QA==='1'){await until(()=>get('v.caveMapMetrics?.known&&v.caveMapMetrics.points>0&&v.caveMapMetrics.trail>3'),'actual route map preserved across reload');console.log('VOLUME_CAVE_MAP_RESTORE_PASS');}await shot('07-restored-cave');
 if(routeBranch){
  const reverse=routeBranch.path.slice().reverse();
  for(let i=1;i<reverse.length;i++){const from=reverse[i-1],target=reverse[i],steps=Math.ceil(vlength(vsub(target,from))/48);for(let j=1;j<steps;j++)await walk(vadd(from,vscale(vsub(target,from),j/steps)),23);await walk(target,25);}
 }
 returning=true;for(const [i,target] of [...(floraQA?mouth.tunnel.slice(0,extended?5:4):mouth.tunnel)].reverse().slice(1).entries()){if(i>=mouth.tunnel.length-3)returning=true;const back=await walk(target,24);console.log('NORMAL_CAMERA_RETURN_WAYPOINT',JSON.stringify({i,position:back.position,depth:back.depth}));}
 await walk(mouth.approach,24);await wait(400);const end=await state();assert.ok(end.depth<45,'returned to actual surface');await shot('08-return-surface');
 if(process.env.VOLUME_PROGRAMME_QA==='1'){const evidence=await until(()=>get('s.snapshot.research?.volume?.returnedSurveys===1&&s.snapshot.research.volume'),'actual physical survey with saved mining and return',200);assert.ok(evidence.handMined>=4&&evidence.depth>=120);console.log('VOLUME_PROGRAMME_SURVEY_PASS',JSON.stringify(evidence));}assert.deepEqual(errors,[]);
 console.log('VOLUME_CAVE_PASS',JSON.stringify({approach:{position:approach.position,depth:approach.depth},deep:{position:deep.position,depth:deep.depth},mined:{edits:mined.edits},restored:{position:restored.position,depth:restored.depth},end:{position:end.position,depth:end.depth,health:end.health,core:end.core,phase:end.phase},defenseShots,errors}));
 }

}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
