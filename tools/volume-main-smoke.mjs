import {startVolumeRaid} from '../shared/simulation/volume-combat.js';
import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {beginVolumeScreencast} from './volume-screencast.mjs';
import {createMatch,addPlayer,applyCommand} from '../shared/simulation/match.js';
import {serializeVolumeMatch,reconcileVolumeSurface} from '../shared/simulation/volume-match.js';
import {createVolumePlayer} from '../shared/simulation/planet-volume-player.js';
import {volumeLevelPlan,volumeLevelGuard,volumeTerraformGuard,volumeTerraformMask} from '../shared/simulation/volume-leveling.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {projectPlanetPoint,planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {createPlanetVolume,naturalMouth,vdot,vsub,vnorm,vlength,vadd,vscale,terraformVolumeSurface,sampleVolumeDensity,planetSurfaceRadius} from '../shared/simulation/planet-volume.js';
import {physicalVolumeGridGround as volumeGridGround,VOLUME_GRID_SPAWN,canonicalVolumeCell} from '../shared/simulation/volume-grid.js';
import {unit} from '../shared/simulation/factory.js';
import {volumeSurfaceSupportPoint} from '../shared/simulation/volume-surface.js';
import {propId} from '../shared/simulation/world.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-main-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'exostratum-volume-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png'};
const server=createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://localhost').pathname,f=resolve(root,'.'+decodeURIComponent(path==='/'?'/index.html':path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}let data=await readFile(f);
 if(/[/\\]assets[/\\]index-[^/\\]+\.js$/.test(f))data=Buffer.from(data.toString('utf8').replace(/new ([\w$]+)\.Game\(\{type:\1\.AUTO,parent:"game"/,'window.__ashTestGame=new $1.Game({type:$1.AUTO,parent:"game"'));
 res.setHeader('content-type',mime[extname(f)]||'application/octet-stream');res.end(data);
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const browser=spawn(chrome,['--headless=new',...(process.env.VOLUME_GPU_QA==='1'&&process.platform==='win32'?['--enable-gpu','--use-angle=d3d11']:[]),'--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{stdio:'ignore',windowsHide:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let socket;
try{
 console.log('browser launched');let port;for(let i=0;i<80;i++){try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];if(port)break;}catch{}await wait(250);}
 assert.ok(port);if(process.env.VOLUME_GPU_QA==='1')await volumeBrowserGpu(port);console.log('CDP ready');const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);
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
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 let levelFixture=null,natureFixture=null,saveFixture=null;
 if(process.env.VOLUME_SAVE_QA==='1'){
  const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'local'),w=m.volumeWorld,at=volumeGridGround(w,3152,3104,{accurate:true});
  a.volumeActor=createVolumePlayer(w,{position:vadd(at,vscale(vnorm(at),3))});a.zone='surface';
  assert.equal(applyCommand(m,a,{type:'build',kind:'machine',x:3072,y:3040,dir:0,portLane:0}).error,null);// Save/load QA starts a real active wave; a quiet generator must no longer summon a timed raid.
  assert.ok(startVolumeRaid(m,true));saveFixture={raw:serializeVolumeMatch(m),ids:[...m.unitsById.keys()]};
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('saveFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(saveFixture.raw))});sessionStorage.setItem('saveFixture','1');}`});
 }
 if(process.env.VOLUME_NATURE_EDIT_QA==='1'){
  const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'local'),w=m.volumeWorld,player=[1127.6017699171757,897.7449802539446,2664.4129350384146],point=[1119.4073334190036,836.0130717939396,2720.5849116006166],ref=[1046.4615563881466,904.800906515416,2686.9279527157];
  a.volumeActor=createVolumePlayer(w,{position:player});a.zone='surface';a.bag.stone=80;reconcileVolumeSurface(m,true);const target=m.natureById.get('tree:4000,1792');assert.ok(target);
  const sample=volumeSurfaceSupportPoint(w,target),dry=createPlanetVolume(7),plan={center:point,targetRadius:vlength(ref),radius:48};assert.ok(sampleVolumeDensity(w,sample)>0);assert.equal(volumeTerraformGuard(dry,plan,player,m.props),null);const result=terraformVolumeSurface(dry,point,plan.targetRadius,48,80,{canEdit:volumeTerraformMask(dry,plan,player,m.props),regolith:true});assert.equal(result.error,null);assert.ok(sampleVolumeDensity(dry,sample)<0);
  natureFixture={raw:serializeVolumeMatch(m),id:propId(target),player,point,ref};
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('natureFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(natureFixture.raw))});sessionStorage.setItem('natureFixture','1');}`});
 }
 if(process.env.VOLUME_LEVEL_QA==='1'){
  const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'local'),w=m.volumeWorld,plan=volumeLevelPlan(w,volumeGridGround(w,4464,1648,{accurate:true})),frame=planetTangentBasis(plan.center);
  for(const d of [frame.right,frame.forward,vscale(frame.right,-1),vscale(frame.forward,-1)]){
   const q=vadd(plan.center,vscale(d,68)),c=canonicalVolumeCell(q),floor=volumeGridGround(w,c.x+16,c.y+16,{accurate:true}),pos=vadd(floor,vscale(vnorm(floor),3));a.volumeActor=createVolumePlayer(w,{position:pos});a.zone='surface';a.bag.stone=80;reconcileVolumeSurface(m,true);
   const origin=vadd(a.volumeActor.position,vscale(a.volumeActor.frame.up,16)),hit=raycastVolume(w,origin,vnorm(vsub(plan.center,origin)),78),cell=hit&&canonicalVolumeCell(hit.point);
   if(!volumeLevelGuard(w,plan,a.volumeActor.position,m.props)&&cell?.x===plan.cell.x&&cell?.y===plan.cell.y){levelFixture={raw:serializeVolumeMatch(m),plan,position:a.volumeActor.position};break;}
  }
  assert.ok(levelFixture,'isolated real sloped terrain fixture');
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('levelFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(levelFixture.raw))});sessionStorage.setItem('levelFixture','1');}`});
 }
 const forageQa=process.env.VOLUME_FORAGE_QA==='1';await call('Page.navigate',{url:base+'/?seed='+(forageQa?3:7)});console.log('navigated');
 let checks=0;const start=await until(async()=>{const p=await state();if(++checks%12===0)console.log('startup waiting',JSON.stringify({p:p?.metrics,session:await get('!!v.session'),body:(await evaluate('document.body.innerText')).slice(0,200)}));return p?.metrics?.chunks>=8&&await get("!!v.session&&s.snapshot?.worldMode==='volume'")&&p;},'actual Planet scene and 3D terrain');
 console.log('startup',JSON.stringify(await get("({worker:v.session?.worker,relay:s.units.find(p=>p.kind==='relay')?.view?.gpuMesh?true:false,units:s.units.length,metrics:v.renderer.metrics})")));assert.equal(start.mode,true);assert.ok(start.metrics.triangles>0);if(process.env.VOLUME_VISUAL_QA==='1'){await until(()=>get("v.session?.worker&&s.units.some(p=>p.kind==='relay'&&!!p.view?.gpuMesh)"),'actual background simulation and GPU large building');}await shot('01-ashfall-volume');console.log('start',JSON.stringify(start));
 if(forageQa){
  for(let i=0;i<8;i++)await pointer({x:640,y:400},'mouseWheel',{deltaX:0,deltaY:240});
  const findBrowse=()=>get("(()=>{const e=Object.values(s.snapshot.volumeEnemies??{}).find(e=>e.kind==='grazer'&&e.phase==='forage'&&s.children.list.some(o=>o.volumeLast?.id===e.id&&o.visible&&o.alpha>.4&&o.x>145&&o.x<1130&&o.y>165&&o.y<620));if(!e)return null;const view=s.children.list.find(o=>o.volumeLast?.id===e.id);return {id:e.id,phase:e.phase,position:e.position,render:{x:view.x,y:view.y,alpha:view.alpha,pose:view.surfacePose},time:s.snapshot.time}})()");
  let finding=null;for(let angle=0;angle<4&&!finding;angle++){await tap('Q');await until(()=>get('v.orbit.yaw===v.orbit.target'),'ordinary camera turn');for(let i=0;i<60&&!finding;i++){finding=await findBrowse();if(!finding)await wait(120);}}
  assert.ok(finding,'natural browsing grazer visible clear of HUD');
  await shot('01a-grazer-browsing');const q=finding.render,clip={x:Math.max(0,Math.min(1080,q.x-100)),y:Math.max(0,Math.min(640,q.y-80)),width:200,height:160,scale:2};const frame=await call('Page.captureScreenshot',{format:'png',clip});await writeFile(join(out,'01b-grazer-detail.png'),Buffer.from(frame.data,'base64'));
  assert.ok(finding.render.alpha>.4);assert.deepEqual(errors,[]);console.log('VOLUME_FORAGE_PASS',JSON.stringify(finding));
 }else{
 if(saveFixture){
  await until(()=>get('s.snapshot.phase==="wave"&&Object.values(s.snapshot.volumeEnemies).some(e=>e.raid)'),'real active raid loaded from the isolated fixture');
  await until(()=>evaluate('!document.querySelector("#volume-raid-status").hidden&&document.querySelector("#volume-raid-status").textContent.includes("Атака")'),'real attack notice in HUD');
  const defence=await evaluate(`(()=>{const n=document.querySelector('#volume-raid-status');return {text:n.textContent,severity:n.dataset.defence};})()`);assert.ok(defence.text.includes('Турелей нет')&&defence.text.includes('ядро')&&defence.severity==='critical');console.log('VOLUME_RAID_DEFENCE_NOTICE_PASS',JSON.stringify(defence));
  await evaluate('document.querySelector("#exostratum-menu-toggle").click()');await until(()=>get('v.menuOpen'),'actual pause menu');await wait(250);
  const readRaid='({wave:s.snapshot.wave,attackers:Object.values(s.snapshot.volumeEnemies).filter(e=>e.raid).map(e=>({id:e.id,health:e.health,position:e.position})),ids:s.units.map(p=>p.id),defence:s.snapshot.research.volume.defendedWaves})';
  const before=await get(readRaid);assert.ok(before.attackers.length>0&&before.wave===1);assert.ok(saveFixture.ids.every(id=>before.ids.includes(id)));
  await evaluate('document.querySelector("#terminal-save").click()');await until(()=>evaluate('document.querySelector("#pause-notice").textContent==="Сохранено локально"'),'actual confirmed save during raid');
  await call('Page.reload');await until(()=>get('v.session&&s.snapshot?.phase==="wave"&&Object.values(s.snapshot.volumeEnemies).filter(e=>e.raid).length==='+before.attackers.length),'active raid after real reload');
  const after=await get(readRaid);assert.equal(after.wave,before.wave);assert.equal(after.defence,before.defence);for(const r of before.attackers){const next=after.attackers.find(e=>e.id===r.id);assert.ok(next);assert.equal(next.health,r.health);assert.ok(vlength(vsub(next.position,r.position))<100);}
  await shot('01a-restored-active-raid');
  const w=createPlanetVolume(7);await call('Input.dispatchKeyEvent',{type:'keyDown',key:'2',code:'Digit2',windowsVirtualKeyCode:50});await wait(80);await call('Input.dispatchKeyEvent',{type:'keyUp',key:'2',code:'Digit2',windowsVirtualKeyCode:50});await until(()=>get('s.building==="belt"'),'select existing belt');
  const placement=await state(),cell0=canonicalVolumeCell(placement.position);let q=null;
  for(let y=cell0.y-96;y<=cell0.y+96&&!q;y+=32)for(let x=cell0.x-96;x<=cell0.x+96&&!q;x+=32){const p=projectPlanetPoint(placement.camera,volumeGridGround(w,x+16,y+16,{accurate:true}));if(!p||p.x<40||p.x>1240||p.y<40||p.y>760)continue;if(await get('(()=>{const c=s.getCell('+JSON.stringify(p)+');return !!c&&!s.placementError(c)})()'))q=p;}
  assert.ok(q,'actual valid new construction after reload');await pointer(q);await pointer(q,'mousePressed',{button:'left',clickCount:1});await pointer(q,'mouseReleased',{button:'left',clickCount:1});const ids=await until(()=>get('s.units.length>'+before.ids.length+'&&s.units.map(p=>p.id)'),'actual new building after reload');
  assert.equal(new Set(ids).size,ids.length);assert.ok(before.ids.every(id=>ids.includes(id)));await tap('Escape');await shot('01b-new-building-after-reload');
  console.log('VOLUME_SAVE_RAID_PASS',JSON.stringify({before,after,ids}));
 }else if(natureFixture){
  const id=JSON.stringify(natureFixture.id);
  await until(()=>get('v.natural.get('+id+')?.view?.visible&&v.natural.get('+id+').view.alpha>.2'),'real living prop on untouched hill');
  const before=await get('({revision:v.natureGeometryRevision,anchor:v.natural.get('+id+').volumeLastPoint,position:v.actor.position,installed:v.natureInstalledRevision})');
  let control=null,cacheBefore=null;
  if(process.env.VOLUME_GROUND_CACHE_QA==='1'){
   control=await until(()=>get('(()=>{const target=v.natural.get('+id+').volumeApprox;for(const [id,p] of v.natural){if(p.volumeGroundRevision&&p.volumeApprox&&Math.hypot(...p.volumeApprox.map((n,i)=>n-target[i]))>600)return {id,revision:p.volumeGroundRevision};}return null;})()'),'distant prepared ground anchor');cacheBefore=await get('v.anchors.metrics');
  }
  await shot('01a-supported-nature');await tap('Y');await until(()=>get('v.levelMode'),'nature brush active');
  const ref=projectPlanetPoint(await get('v.camera'),natureFixture.ref);assert.ok(ref);await pointer(ref);
  await until(()=>get('v.levelPlan&&v.levelGuardCache?.reason===null'),'actual lower reference preview');await pointer(ref,'mousePressed',{button:'left',buttons:1,clickCount:1});
  const locked=await until(()=>get('v.levelHeld&&v.levelReference?.targetRadius'),'real reference height');assert.ok(vlength(natureFixture.point)-locked>22,'reference is below the natural support');
  const q=projectPlanetPoint(await get('v.camera'),natureFixture.point);assert.ok(q);await pointer(q,'mouseMoved',{buttons:1});
  const after=await until(()=>get('v.natureGeometryRevision>'+before.revision+'&&!v.natural.has('+id+')&&v.natureInstalledRevision===v.natureGeometryRevision&&({revision:v.natureGeometryRevision,installed:v.natureInstalledRevision,position:v.actor.position,edits:v.world.edits.size,override:v.naturalOverrides.has('+id+'),collision:s.props.some(p=>p.kind==="tree"&&p.x===4000&&p.y===1792)})'),'shallow cut reconciles stationary flora');
  await pointer(q,'mouseReleased',{button:'left',buttons:0,clickCount:1});await until(()=>get('!v.levelHeld'),'brush released');
  assert.ok(after.edits>0&&vlength(vsub(before.position,after.position))<15);assert.equal(after.override,false);assert.equal(after.collision,false);
  if(control){const stable=await get('v.natural.get('+JSON.stringify(control.id)+')?.volumeGroundRevision'),cacheAfter=await get('v.anchors.metrics');assert.equal(stable,control.revision,'actual edit preserved distant cached anchor');assert.ok(cacheAfter.invalidated>cacheBefore.invalidated&&cacheAfter.hits>cacheBefore.hits);console.log('VOLUME_GROUND_CACHE_PASS',JSON.stringify({control,stable,cacheBefore,cacheAfter}));}

  await until(()=>get('!v.natureRetiring.has('+id+')'),'unsupported prop visual fade completed');await shot('01b-unsupported-nature');
  const edits=after.edits;await get('(s.saveProgress(),true)');await call('Page.reload');await until(()=>get('v.world.edits.size>= '+edits+'&&v.natureInstalledRevision>=0&&!v.natural.has('+id+')'),'physical removal persisted after reload');await shot('01c-nature-restored');
  console.log('VOLUME_NATURE_EDIT_PASS',JSON.stringify({before,after}));
 }else if(levelFixture){
  await until(async()=>{const p=await state();return p&&vlength(vsub(p.position,levelFixture.position))<18;},'actual saved slope position reached');
  await tap('Y');await until(()=>get('v.levelMode'),'level mode active');
  const q=projectPlanetPoint(await get('v.camera'),levelFixture.plan.center);assert.ok(q);await pointer(q);
  await until(()=>get('v.previewFootprint?.length===16&&v.levelGuardCache?.reason===null'),'actual green grading preview on selected slope');await shot('01a-level-before');
  const stop=process.env.VOLUME_VIDEO_QA==='1'?await beginVolumeScreencast(socket,call,out,'leveling-in-motion',{seconds:12}):null;
  await pointer(q,'mousePressed',{button:'left',buttons:1,clickCount:1});const reference=await until(()=>get('v.levelHeld&&v.levelReference?.targetRadius'),'locked reference height from actual pointer');await until(()=>get('v.world.edits.size>0&&s.snapshot.volumeRevision>0'),'held brush actually modifies authoritative terrain');await pointer({x:q.x+10,y:q.y+6},'mouseMoved',{buttons:1});await wait(700);assert.equal(await get('v.levelReference?.targetRadius'),reference);await pointer({x:q.x+10,y:q.y+6},'mouseReleased',{button:'left',buttons:0,clickCount:1});await until(()=>get('!v.levelHeld'),'brush released');await wait(850);await shot('01b-level-after');if(stop)await stop();
  await tap('Y');const edits=await get('v.world.edits.size');await get('(s.saveProgress(),true)');await call('Page.reload');const restored=await until(async()=>{const p=await state();return p?.metrics?.chunks>=8&&p.edits===edits&&p;},'real grading persisted');
  await shot('01c-level-restored');assert.deepEqual(errors,[]);console.log('VOLUME_LEVEL_BROWSER_PASS',JSON.stringify({edits,restored:restored.edits,cell:levelFixture.plan.cell,errors}));
 }else if(process.env.VOLUME_POLISH_QA==='1'){
  await until(()=>get('v.mistMetrics?.visible>0&&s.children.list.some(o=>o.name==="volume-world-mist"&&o.visible&&o.mistQuad?.length===4)'),'physical world-oriented atmosphere');
  const before=await get("({world:v.actor.facingWorld,facing:s.player.lastFacing,yaw:v.camera.yaw,relay:s.units.find(p=>p.kind==='relay').view.gpuMesh.draws,visible:v.mistMetrics.visible})");
  await tap('Q');await until(()=>get('v.orbit.yaw===v.orbit.target'),'completed camera orbit');const rotated=await get("({world:v.actor.facingWorld,facing:s.player.lastFacing,yaw:v.camera.yaw,relay:s.units.find(p=>p.kind==='relay').view.gpuMesh.draws})");
  assert.ok(vlength(vsub(before.world,rotated.world))<.001,'body preserves world facing');assert.ok(before.facing.x*rotated.facing.x+before.facing.y*rotated.facing.y<.5,'orbit really shows different body angle');assert.ok(rotated.relay>before.relay+1,'real GPU model updates throughout rotation');
  await shot('01a-orbit-facing');await tap('E');await until(()=>get('v.orbit.yaw===v.orbit.target'),'restored base orbit');
  const pose=await get('v.actor.facingWorld');await pointer({x:930,y:400},'mousePressed',{button:'left',clickCount:1});await pointer({x:930,y:400},'mouseReleased',{button:'left',clickCount:1});await until(()=>get('s.player.lastFacing?.x>.6'),'hero faces shot to the right');assert.ok(vlength(vsub(pose,await get('v.actor.facingWorld')))>0.3);
  const oldZoom=await get("({scale:v.camera.scale,distance:v.camera.distance,eye:v.camera.eye,relay:s.units.find(p=>p.kind==='relay').view.scaleX,actor:(s.player.volumePhysicalScale??s.player.scaleX)})");
  await pointer({x:640,y:400},'mouseWheel',{deltaX:0,deltaY:-240});await until(()=>get('v.visualZoom>1.03&&Math.abs(v.visualZoom-580/v.distance)<.015'),'optical zoom settles');
  const newZoom=await get("({scale:v.camera.scale,distance:v.camera.distance,eye:v.camera.eye,relay:s.units.find(p=>p.kind==='relay').view.scaleX,actor:(s.player.volumePhysicalScale??s.player.scaleX)})");
  assert.equal(oldZoom.distance,newZoom.distance);assert.ok(Math.abs(newZoom.relay/oldZoom.relay-newZoom.scale/oldZoom.scale)<.025);assert.ok(Math.abs(newZoom.actor/oldZoom.actor-newZoom.scale/oldZoom.scale)<.025);
  await shot('01b-optical-zoom');await pointer({x:640,y:400},'mouseWheel',{deltaX:0,deltaY:240});await until(()=>get('Math.abs(v.visualZoom-1)<.015'),'zoom reset');
  await evaluate("document.querySelector('#fog-toggle').click()");await until(()=>get('v.mistMetrics.visible===0'),'real fog toggle');await evaluate("document.querySelector('#fog-toggle').click()");await until(()=>get('v.mistMetrics.visible>0'),'fog restored');
  await evaluate("document.querySelector('[data-effect=grade]').click();document.querySelector('[data-effect=bloom]').click();document.querySelector('[data-effect=grain]').click()");await until(()=>get("v.camera.grade&&v.camera.grain&&s.cameras.main.postPipelines.some(p=>p.ashfallVolumeFinish)"),'real post-processing for terrain and sprites');await shot('01c-finish');await evaluate("document.querySelector('[data-effect=grade]').click();document.querySelector('[data-effect=bloom]').click();document.querySelector('[data-effect=grain]').click()");await until(()=>get("!v.camera.grade&&!v.camera.grain&&!s.cameras.main.postPipelines.some(p=>p.ashfallVolumeFinish)"),'post-processing disabled');
  console.log('VOLUME_POLISH_PASS',JSON.stringify({before,rotated,oldZoom,newZoom,mist:await get('v.mistMetrics'),errors}));
 }
 if(process.env.VOLUME_NATURE_QA==='1'){
  await until(()=>get('v.natural.size>300&&!v.natureBusy&&v.natureRange?.preload>=2450'),'large predictive nature region');
  const before=await get('({anchor:v.natureAnchor,range:v.natureRange,count:v.natural.size,prepare:v.naturePrepareMs,metrics:v.natureMetrics,fauna:v.combatMetrics})');
  for(let i=0;i<10;i++)await pointer({x:640,y:400},'mouseWheel',{deltaX:0,deltaY:240});await until(()=>get('v.distance===1150&&Math.abs(v.visualZoom-580/1150)<.02'),'maximum zoom out');await shot('01d-far-nature');
  const start=await get('v.actor.travel');await press('W');await until(()=>get('v.actor.travel>'+ (start+170)),'move rapidly through far streaming region',900);await press('W',false);await until(()=>get('!v.natureBusy&&v.natureAnchor&&Math.hypot(...v.natureAnchor.map((a,i)=>a-('+JSON.stringify(before.anchor)+')[i]))>120'),'predictive worker catches up while moving',600);
  const after=await get('({anchor:v.natureAnchor,count:v.natural.size,prepare:v.naturePrepareMs,range:v.natureRange,metrics:v.natureMetrics,fauna:v.combatMetrics,farVisible:[...v.natural.values()].filter(p=>p.volumeNatural&&p.view?.visible&&Math.hypot(...p.volumeApprox.map((n,i)=>n-v.actor.position[i]))>=v.natureRange.fadeEnd).every(p=>p.view.alpha<.02)})');assert.ok(after.farVisible);assert.ok(after.fauna?.surfaceVisible>0&&after.fauna.drawn>=after.fauna.surfaceVisible,'actual creature views remain rendered independently of legacy camera cull');assert.ok(after.metrics.views<after.metrics.generated*.8,'preloaded props do not all allocate render views');console.log('VOLUME_NATURE_PASS',JSON.stringify({before,after}));await shot('01e-moving-far-nature');
  for(let i=0;i<15;i++)await pointer({x:640,y:400},'mouseWheel',{deltaX:0,deltaY:-240});await until(()=>get('v.distance===300&&Math.abs(v.visualZoom-580/300)<.035'),'zoom controls still respond and settle');
 }
 await tap('I');await until(()=>evaluate("!document.querySelector('#shade').hidden&&document.querySelector('#cards')?.children.length>0"),'actual existing inventory');await shot('02-existing-inventory');await tap('Escape');
 if(process.env.VOLUME_INITIAL_ONLY==='1'||levelFixture||natureFixture||saveFixture){assert.deepEqual(errors,[]);console.log('VOLUME_INITIAL_PASS');}
 else{
  // Existing build system and hotkeys, real pointer mapped to the physical terrain.
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'5',code:'Digit5',windowsVirtualKeyCode:53});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'5',code:'Digit5',windowsVirtualKeyCode:53});
  await until(()=>get("s.building==='machine'"),'existing generator ghost');
  const w=createPlanetVolume(7),placement=await state(),anchor=canonicalVolumeCell(placement.position);let candidate;
  // Nature QA walks away and changes optical zoom. Use the actual current
  // camera and grid cell rather than stale spawn coordinates from startup.
  for(let y=anchor.y-128;y<=anchor.y+128&&!candidate;y+=32)for(let x=anchor.x-128;x<=anchor.x+128;x+=32){
   const q=projectPlanetPoint(placement.camera,volumeGridGround(w,x+16,y+16,{accurate:true}));if(!q||q.x<40||q.x>1240||q.y<40||q.y>760)continue;
   const cell=await get("(()=>{const c=s.getCell("+JSON.stringify(q)+");return c&&!s.placementError(c)?c:null})()");
   if(cell){candidate=q;break;}
  }
  assert.ok(candidate,'legal real volume foundation near '+JSON.stringify(anchor));await pointer(candidate);await pointer(candidate,'mousePressed',{button:'left',clickCount:1});await pointer(candidate,'mouseReleased',{button:'left',clickCount:1});
  await until(()=>get("s.units.some(p=>p.kind==='machine'&&p.powered)"),'existing powered generator built');
  if(process.env.VOLUME_POLISH_QA==='1'){
   await until(()=>get("v.lightMetrics?.emitters>0&&s.children.list.some(o=>o.name==='volume-emitter-glow'&&o.visible)"),'world-anchored equipment glow');
   await evaluate("document.querySelector('[data-effect=lights]').click()");await until(()=>get("!s.children.list.some(o=>o.name==='volume-emitter-glow'&&o.visible)"),'real local light toggle');await evaluate("document.querySelector('[data-effect=lights]').click()");await until(()=>get("s.children.list.some(o=>o.name==='volume-emitter-glow'&&o.visible)"),'local lights restored');
   console.log('VOLUME_LOCAL_LIGHT_PASS',JSON.stringify(await get('v.lightMetrics')));
  }
  await shot('03-existing-build');
  // Dig material directly into the original Ashfall inventory.
  const before=await state();let ground=null;
  // Aiming at the original forward vector can hit a newly built machine
  // or a natural crystal instead of a voxel. Inspect the live aim and
  // choose a genuinely reachable patch of unoccupied physical terrain.
  for(const distance of [46,58,66]){for(let i=0;i<16&&!ground;i++){
   const a=i*Math.PI/8,p=vadd(before.position,vadd(vscale(before.frame.forward,Math.cos(a)*distance),vscale(before.frame.right,Math.sin(a)*distance))),n=vnorm(p),r=planetSurfaceRadius(w,n),hit=raycastVolume(w,vscale(n,r+80),vscale(n,-1),140),q=hit&&projectPlanetPoint(before.camera,hit.point);
   if(!q||q.x<30||q.x>1250||q.y<30||q.y>770)continue;await pointer(q);await wait(150);
   const clear=await get('(()=>{const q=s.input.activePointer,h=v.aim;if(!h?.fromPointer||h.reachable===false||v.hoverUnit)return false;return ![...v.natural.values()].some(p=>p.kind!=="deposit"&&p.view?.visible&&q.x>p.view.x-p.halfWidth&&q.x<p.view.x+p.halfWidth&&q.y>p.top&&q.y<p.front&&s.near(p,65))})()');
   if(clear)ground=q;
  }if(ground)break;}
  assert.ok(ground,'actual clear physical rock under cursor');await pointer(ground);await press('F');await wait(120);await press('F',false);
  try{await until(()=>get('v.world.edits.size>0'),'actual volume excavation',500);}catch(error){console.log('VOLUME_MINE_DIAGNOSTIC',JSON.stringify(await get('({position:v.actor.position,aim:v.aim,mining:v.serverMining,health:v.actor.health,travel:v.actor.travel,editCount:v.world.edits.size})')));await shot('04-mining-diagnostic');throw error;}await shot('04-real-excavation');
  const mined=await state();assert.ok(mined.edits>0);
  let catalogue=null;
  if(process.env.VOLUME_CATALOGUE_QA==='1'){
   catalogue=await until(()=>get('Object.keys(s.snapshot?.research?.volume?.catalogue??{}).length>0&&s.snapshot.research.volume.catalogue'),'authoritative geology sample');
   assert.ok(Object.values(catalogue).some(r=>r.manual>0));await tap('I');await until(()=>evaluate("!document.querySelector('#shade').hidden"),'inventory after mining');await evaluate("document.querySelector('#journal-tab').click()");await until(()=>evaluate("!document.querySelector('#journal-geology').hidden&&document.querySelectorAll('.journal-sample').length>0"),'actual geological journal rows');
   await evaluate("document.querySelector('#journal-geology').open=true");await shot('04a-geological-journal');await tap('Escape');
  }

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
  await get('(s.saveProgress(),true)');await call('Page.reload');const restored=await until(async()=>{const p=await state();return p?.metrics?.chunks>=8&&await get("!!v.session&&s.snapshot?.worldMode==='volume'")&&p;},'actual saved volume reload');assert.equal(restored.edits,mined.edits);assert.ok(restored.units.some(u=>u.kind==='machine'));assert.ok(vlength(vsub(restored.position,end.position))<25);
  if(catalogue){const saved=await until(()=>get('Object.keys(s.snapshot?.research?.volume?.catalogue??{}).length>0&&s.snapshot.research.volume.catalogue'),'restored geological catalogue');assert.deepEqual(saved,catalogue);console.log('VOLUME_CATALOGUE_PASS',JSON.stringify({catalogue:saved,restored:true}));}
await shot('06-restored');assert.deepEqual(errors,[]);
  console.log('VOLUME_MAIN_PASS',JSON.stringify({start:{position:start.position,metrics:start.metrics},end:{position:end.position,edits:end.edits,metrics:end.metrics},restored:{position:restored.position,edits:restored.edits},errors}));
 }
 }
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
