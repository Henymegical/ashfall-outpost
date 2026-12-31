import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {beginVolumeScreencast} from './volume-screencast.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {projectPlanetPoint,planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {createUndergroundHead,advanceUndergroundHead,HEAD_CYCLE} from '../shared/simulation/volume-underground-head.js';
import {volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {createPlanetVolume,serializePlanetVolume,naturalMouth,starterGeologyBodies,planetSurfaceRadius,vdot,vsub,vnorm,vlength,vadd,vscale} from '../shared/simulation/planet-volume.js';
import {physicalVolumeGridGround as volumeGridGround} from '../shared/simulation/volume-grid.js';
import {unit} from '../shared/simulation/factory.js';
const mode=process.env.VOLUME_COOP,resumeFile=process.env.VOLUME_RETARGET_RESUME,resume=JSON.parse(await readFile(resumeFile,'utf8'));assert.ok(resume?.haul?.head&&resume.research?.volume?.autoHauled>=8&&resume.research?.volume?.autoHematiteDelivered>=2,'actual completed stage seven save');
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
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});let preload;if(resume)preload=await call('Page.addScriptToEvaluateOnNewDocument',{source:'if(location.origin==='+JSON.stringify(base)+')localStorage.setItem("ashfall.volume.v2.7",'+JSON.stringify(JSON.stringify(resume))+')'});await call('Page.navigate',{url:base+'/?world=volume&seed=7'+(mode?'&coop='+mode:'')});
 const start=await until(async()=>{const p=await state();return p?.metrics?.chunks>=8&&await get('!!v.session&&!!s.snapshot')&&p;},'actual Planet scene and 3D terrain');
 if(preload)await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:preload.identifier});assert.equal(start.mode,true);assert.ok(start.metrics.triangles>0);await shot('01-ashfall-volume');console.log('start',JSON.stringify(start));
 const world=createPlanetVolume(7,resume?.volumeWorld),mouth=naturalMouth(world),held=new Set(),samples=[start];
 async function keys(target){for(const k of [...held])if(!target.includes(k)){await press(k,false);held.delete(k);}for(const k of target)if(!held.has(k)){await press(k,true);held.add(k);}}
 let lastDefense=-Infinity,defenseShots=0,undergroundCheckpoint=true,returning=false;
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
   const p=await state(),d=vsub(goal,p.position),h=vsub(d,vscale(p.frame.up,vdot(d,p.frame.up))),distance=vlength(h);if((process.env.VOLUME_BRANCH_QA==='1'||process.env.VOLUME_HAUL_QA==='1')&&i>0&&i%100===0)console.log('walk progress',i,JSON.stringify({depth:p.depth,position:p.position,goal,distance,phase:p.phase,health:p.health,core:p.core}));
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

 const oldBag=await bag(),oldStock=await get('s.stock.drill'),oldLength=await get('s.snapshot.volumeHaul.length'),oldLower=resume.haul.points.at(-1),oldBase=resume.haul.head.base;
 const oldGraphite=await get('s.snapshot.research.volume.autoGraphiteDelivered'),oldStored=await get("s.units.find(p=>p.kind==='crate'&&p.x===3200&&p.y===2976).resonite");
 await until(()=>get("s.snapshot.volumeHaul.head&&s.snapshot.volumeHaul.mode==='up'&&Object.values(s.snapshot.volumeHaul.head.buffer).every(n=>n===0)"),'actual current hematite buffer transfers into capsule',1600);
 await until(()=>evaluate("!document.querySelector('[data-haul-action=head-toggle]').hidden"),'near mounted head');await evaluate("document.querySelector('[data-haul-action=head-toggle]').click()");await until(()=>get("s.snapshot.volumeHaul.head.enabled===false"),'real head paused');
 await until(()=>get("Object.values(s.snapshot.volumeHaul.head.buffer).every(n=>n===0)"),'head safely empty');await evaluate("document.querySelector('[data-haul-action=head-remove]').click()");await until(()=>get('!s.snapshot.volumeHaul.head'),'actual head removed');assert.equal(await get('s.stock.drill'),oldStock+1);assert.deepEqual(await bag(),oldBag);await shot('01a-head-removed');
 await until(()=>get("s.snapshot.volumeHaul.mode==='upper'&&Object.values(s.snapshot.volumeHaul.cargo).every(n=>n===0)"),'loaded original capsule returns and unloads safely',1600);
 await walk(oldBase,7,300);await until(()=>get('v.actor.grounded'),'stable lower foot');console.log('RETARGET_START_POSITION',JSON.stringify({position:(await state()).position,oldLower}));await until(()=>evaluate("!document.querySelector('[data-haul-action=begin-retarget]').hidden"),'actual relocate control available',300);
 await evaluate("document.querySelector('[data-haul-action=begin-retarget]').click()");await until(()=>get("s.snapshot.volumeHaul.mode==='trace'&&s.snapshot.volumeHaul.relocating"),'actual retarget draft started');await shot('02-retarget-begin');
 // The actual saved cable followed this known walkable gallery. Reel its end
 // back through real movement, preserving the original upper anchor and cargo.
 for(const target of [mouth.tunnel[5],mouth.tunnel[4]]){const pos=(await state()).position;await route(pos,target);const h=await get('s.snapshot.volumeHaul');console.log('RETARGET_WALK',JSON.stringify({depth:(await state()).depth,length:h.length,blocked:h.blocked,tip:h.tip}));assert.equal(h.blocked,false);}
 await route((await state()).position,graphite.air);await until(()=>get('v.actor.grounded'),'arrived real graphite floor');const draft=await get('s.snapshot.volumeHaul');assert.equal(draft.blocked,false);assert.ok(draft.length<oldLength-35);await shot('03-retarget-graphite');
 assert.equal(await get('s.saveProgressAsync()'),true);await writeFile(join(out,'actual-retarget-draft-save.json'),await evaluate("localStorage.getItem('ashfall.volume.v2.7')"));await call('Page.reload');await until(()=>get("s.snapshot?.volumeHaul?.relocating&&s.snapshot.volumeHaul.mode==='trace'"),'actual relocation draft survives reload',500);assert.deepEqual(await bag(),oldBag);console.log('RETARGET_DRAFT_RELOAD_PASS');
 await until(()=>evaluate("!document.querySelector('[data-haul-action=finish]').hidden"),'actual finish relocation enabled');await evaluate("document.querySelector('[data-haul-action=finish]').click()");const line=await until(()=>get("s.snapshot.volumeHaul.mode==='upper'&&!s.snapshot.volumeHaul.relocating&&s.snapshot.volumeHaul"),'actual new clear landing accepted');assert.ok(line.length<oldLength-35);assert.ok(vlength(vsub(line.points.at(-1),oldLower))>75);console.log('RETARGET_LINE',JSON.stringify({oldLength,length:line.length,points:line.points.length,depth:(await state()).depth}));await shot('04-retarget-finished');
 await until(()=>evaluate("!document.querySelector('[data-haul-action=install-head]').hidden"),'actual head can mount at new landing');await evaluate("document.querySelector('[data-haul-action=install-head]').click()");await until(()=>get('v.headPlacement===true'),'head placement tool');
 // Prospect the actual exposed face before aiming. Use a disposable model to
 // prefer a visibly reachable direction whose first real cut can fill the
 // requested graphite sample, rather than waiting through barren tailings.
 const prospect=serializePlanetVolume(world),score=h=>{const clone=createPlanetVolume(7,prospect),cut=advanceUndergroundHead(clone,h,HEAD_CYCLE);return cut.reward?.resonite??0;};
 let picked=null;for(let turn=0;turn<4&&!picked;turn++){
   const pose=await state(),f=planetTangentBasis(pose.position),candidates=[];
   for(let a=0;a<Math.PI*2;a+=Math.PI/24)for(let slope=-.6;slope<=.55;slope+=.15){const dir=vnorm(vadd(vadd(vscale(f.forward,Math.cos(a)),vscale(f.right,Math.sin(a))),vscale(f.up,slope))),h=createUndergroundHead(world,pose.position,dir);if(h.ok&&h.material==='resonite'){const n=score(h);if(n>=2)candidates.push({point:h.firstContact,n});}}
   candidates.sort((a,b)=>b.n-a.n);for(const candidate of candidates){const q=projectPlanetPoint(pose.camera,candidate.point);if(!q)continue;for(const dx of [0,-5,5,-12,12])for(const dy of [0,-5,5,-12,12]){const at={x:q.x+dx,y:q.y+dy};if(at.x<10||at.x>1270||at.y<90||at.y>740)continue;await pointer(at);await wait(100);const aim=await get('v.aim&&v.aim.fromPointer&&v.aim.reachable!==false?{point:v.aim.point,material:v.aim.material,direction:v.aim.direction}:null');if(!aim||aim.material!=='resonite')continue;const dir=aim.direction??vnorm(vsub(aim.point,vadd(pose.position,vscale(vnorm(pose.position),16)))),model=createUndergroundHead(world,pose.position,dir);if(model.ok&&model.material==='resonite'&&score(model)>=2){picked={at,aim,dir};break;}if(picked)break;}
    if(picked)break;}
   if(!picked){await tap('Q');await until(()=>get('v.orbit.yaw===v.orbit.target'),'rotate actual graphite face',300);}
 }
 assert.ok(picked,'actual reachable graphite visible to pointer');console.log('RETARGET_GRAPHITE_CURSOR',JSON.stringify(picked));await shot('05-graphite-aim');await pointer(picked.at,'mousePressed',{button:'left',clickCount:1});await pointer(picked.at,'mouseReleased',{button:'left',clickCount:1});
 const head=await until(()=>get('s.snapshot.volumeHaul?.head'),'actual relocated head placement',400);assert.equal(head.material,'resonite');assert.equal(await get('s.stock.drill'),oldStock);await shot('06-graphite-mounted');
 const cut=await until(()=>get("s.snapshot.volumeHaul.head?.impact?.sampleMaterials?.includes('resonite')&&s.snapshot.volumeHaul.head"),'actual new graphite cut',1200);assert.deepEqual(cut.base,head.base);await shot('07-graphite-cut');
 let checks=0;await until(async()=>{if(await get("s.snapshot.phase==='lost'"))throw Error('real base destroyed during relocation');const pose=await state();if(pose.depth<100)throw Error('explorer died during graphite transfer');await defend(pose);if(++checks%100===0)console.log('RETARGET_WAIT',JSON.stringify(await get("({head:s.snapshot.volumeHaul.head?.reason,mode:s.snapshot.volumeHaul.mode,cargo:s.snapshot.volumeHaul.cargo,distance:s.snapshot.volumeHaul.distance,stored:s.units.find(p=>p.kind==='crate'&&p.x===3200&&p.y===2976).resonite,core:s.snapshot.coreHealth})")));return get("s.snapshot.research.volume.autoGraphiteDelivered>="+(oldGraphite+2)+"&&s.units.find(p=>p.kind==='crate'&&p.x===3200&&p.y===2976).resonite>="+(oldStored+2));},'actual automated graphite reaches original warehouse',2000);assert.deepEqual(await bag(),oldBag);assert.ok((await state()).depth>100);assert.deepEqual(errors,[]);await shot('08-graphite-delivered');assert.equal(await get('s.saveProgressAsync()'),true);await writeFile(join(out,'actual-graphite-delivered-save.json'),await evaluate("localStorage.getItem('ashfall.volume.v2.7')"));console.log('VOLUME_RETARGET_PASS',JSON.stringify({oldLength,length:line.length,depth:(await state()).depth,graphiteBefore:oldStored,graphiteAfter:await get("s.units.find(p=>p.kind==='crate'&&p.x===3200&&p.y===2976).resonite"),research:await get('s.snapshot.research.volume'),bag:await bag(),errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
