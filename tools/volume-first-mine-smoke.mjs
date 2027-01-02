import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {beginVolumeScreencast} from './volume-screencast.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {projectPlanetPoint,planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {createUndergroundHead,undergroundHeadOverlaps} from '../shared/simulation/volume-underground-head.js';
import {volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {createPlanetVolume,naturalMouth,starterGeologyBodies,planetSurfaceRadius,vdot,vsub,vnorm,vlength,vadd,vscale} from '../shared/simulation/planet-volume.js';
import {physicalVolumeGridGround as volumeGridGround} from '../shared/simulation/volume-grid.js';
import {unit} from '../shared/simulation/factory.js';
const mode=process.env.VOLUME_COOP;
const headQA=process.env.VOLUME_HEAD_QA==='1',headPanelQA=process.env.VOLUME_HEAD_PANEL_QA==='1',resumeFile=process.env.VOLUME_HAUL_RESUME,resume=resumeFile?JSON.parse(await readFile(resumeFile,'utf8')):null;
if(resume&&(!resume.research?.volume?.ironDelivered||resume.seed!==7||resume.version!==2||(!headQA&&!headPanelQA&&!process.env.VOLUME_HAUL_ROUTE_QA&&!process.env.VOLUME_FIELD_READINESS_QA&&!process.env.VOLUME_INDUSTRY_HOLD_QA&&!process.env.VOLUME_ECOLOGY_QA&&!process.env.VOLUME_MISSION_LEDGER_QA&&resume.haul)))throw Error('Resume requires genuine first-mine save');
if(headQA)assert.ok(resume?.haul?.capsule&&resume.units.some(u=>u.kind==='freight')&&!resume.haul.head,'head starts from actual pre-head haul checkpoint');
if(headPanelQA)assert.ok(resume?.haul?.head?.ok&&resume.haul.capsule&&resume.research.volume.autoHauled>=8,'head panel checks a genuine delivered-head save');
const shaftQA=process.env.VOLUME_SHAFT_QA==='1';
if(shaftQA){assert.ok(resume&&!resume.units.some(u=>u.kind==='freight'),'shaft starts with actual pre-haul checkpoint');const w=createPlanetVolume(7,resume.volumeWorld),n=vnorm(starterGeologyBodies(w)[0].air),position=vscale(n,planetSurfaceRadius(w,n)+4);
 // Explicit test-only initial exploration position. Keep the actual first-mine
 // world, research, bag and stock intact; all subsequent cuts/motion/cargo are real.
 resume.players.local.actor.position=position;resume.volumeActors.local.position=position;console.log('SHAFT_SURFACE_QA_FIXTURE',JSON.stringify({position,source:resumeFile}));}
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-first-mine-'+label),chrome=process.env.CHROME_PATH;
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
qa: try{
 let port;for(let i=0;i<200;i++){try{const r=await fetch('http://127.0.0.1:'+debugPort+'/json/version');if(r.ok){port=debugPort;break;}}catch{}await wait(250);}
 assert.ok(port);if(process.env.VOLUME_GPU_QA==='1')await volumeBrowserGpu(port);const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});let id=0;const pending=new Map(),errors=[];
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);console.log('JSERROR',errors.at(-1));}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},60000).unref();});
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return "+expression+"})()");
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 const state=()=>get("({position:v.actor.position,frame:v.actor.frame,depth:v.world.radius-Math.hypot(...v.actor.position),yaw:v.camera?.interior&&v.interiorBlend>.5?v.camera.yaw:v.yaw,camera:v.camera,travel:v.actor.travel,edits:v.world.edits.size,phase:s.snapshot?.phase,core:s.snapshot?.coreHealth,health:v.actor.health,units:s.units.map(p=>({kind:p.kind,x:p.x,y:p.y,powered:p.powered})),metrics:v.renderer.metrics,mode:s.volumeMode,status:document.querySelector('#game-status').textContent})");
 const until=async(fn,label,max=400)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const press=async(code,down=true)=>call('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code:code.length===1?'Key'+code:code,key:code.length===1?code.toLowerCase():code,windowsVirtualKeyCode:code.length===1?code.charCodeAt(0):code==='Escape'?27:0});
 const tap=async(code)=>{await press(code);await wait(100);await press(code,false);await wait(130);};
 const pointer=async(p,type='mouseMoved',extra={})=>call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...extra});
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});let preload;if(resume)preload=await call('Page.addScriptToEvaluateOnNewDocument',{source:'if(location.origin==='+JSON.stringify(base)+')localStorage.setItem("ashfall.volume.v2.7",'+JSON.stringify(JSON.stringify(resume))+')'});await call('Page.navigate',{url:base+'/?seed=7'+(mode?'&coop='+mode:'')});
 const start=await until(async()=>{const p=await state();return p?.metrics?.chunks>=8&&await get('!!v.session&&!!s.snapshot')&&p;},'actual Planet scene and 3D terrain');
 if(preload)await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:preload.identifier});assert.equal(start.mode,true);assert.ok(start.metrics.triangles>0);await shot('01-ashfall-volume');console.log('start',JSON.stringify(start));
 if(process.env.VOLUME_MISSION_LEDGER_QA==='1'){assert.ok(await get('s.units.some(p=>p.kind==="missionyard"&&p.powered)'));await shot('yard-placed');await evaluate('document.querySelector("#bag").click()');await until(()=>evaluate('!document.querySelector("#shade").hidden'),'actual inventory');await evaluate('document.querySelector("#journal-tab").click()');await until(()=>evaluate('!document.querySelector("#journal-page").hidden&&!!document.querySelector(".journal-material-ledger")'),'actual launch ledger');await evaluate('document.querySelector(".journal-material-ledger summary").click()');const result=await evaluate(`(()=>{const n=document.querySelector('.journal-material-ledger');n.scrollIntoView({block:'center'});return {open:n.open,rows:[...n.querySelectorAll('.mission-ledger-row')].map(r=>[...r.children].map(c=>c.textContent)),title:n.querySelector('summary').textContent};})()`);assert.ok(result.open&&result.rows.length>=10&&result.rows.some(r=>r[1]==='10'&&r[2]==='2'&&r[3]==='8'));assert.deepEqual(errors,[]);await shot('yard-material-ledger');console.log('VOLUME_MISSION_LEDGER_PASS',JSON.stringify(result));}else if(process.env.VOLUME_ECOLOGY_QA){const expected=process.env.VOLUME_ECOLOGY_QA,n=await until(()=>evaluate(`(()=>{const n=document.querySelector('#volume-ecology-status');return n&&!n.hidden&&n.dataset.state&&({state:n.dataset.state,text:n.textContent,width:n.querySelector('b').style.width,visible:n.getBoundingClientRect().width>0});})()`),'actual ecology HUD from campaign save');assert.equal(n.state,expected);assert.ok(n.visible&&n.text.includes('Эконагрузка')&&parseFloat(n.width)>0);assert.deepEqual(errors,[]);await shot('ecology-'+expected);console.log('VOLUME_ECOLOGY_HUD_PASS',JSON.stringify(n));}else if(process.env.VOLUME_INDUSTRY_HOLD_QA==='1'){await evaluate('document.querySelector("#power").click()');await until(()=>evaluate('!document.querySelector("#volume-power-panel").hidden&&!document.querySelector("[data-industry-hold=true]").disabled'),'existing core control accessible');const before=await get('s.units.filter(p=>["machine","turret","repairbay","cooler","medbay","belt","crate"].includes(p.kind)).map(p=>({id:p.id,enabled:p.enabled}))');await evaluate('document.querySelector("[data-industry-hold=true]").click()');const held=await until(()=>get('s.units.filter(p=>p.industryHeld).length>0&&s.units.filter(p=>p.industryHeld).map(p=>p.id)'),'actual authoritative hold');assert.ok(held.length>=2);assert.deepEqual(await get('s.units.filter(p=>["machine","turret","repairbay","cooler","medbay","belt","crate"].includes(p.kind)).map(p=>({id:p.id,enabled:p.enabled}))'),before);await shot('industry-hold');assert.equal(await get('s.saveProgressAsync()'),true);await call('Page.reload');await until(()=>get('s.units.filter(p=>p.industryHeld).length==='+held.length),'persisted exact hold after reload');await evaluate('document.querySelector("#power").click()');await until(()=>evaluate('!document.querySelector("[data-industry-hold=false]").disabled'),'resume only held units');await evaluate('document.querySelector("[data-industry-hold=false]").click()');await until(()=>get('s.units.every(p=>!p.industryHeld)&&s.units.filter(p=>'+JSON.stringify(held)+'.includes(p.id)).every(p=>p.enabled)'),'true authoritative resume');assert.deepEqual(errors,[]);await shot('industry-resume');console.log('VOLUME_INDUSTRY_HOLD_PASS',JSON.stringify({held:held.length,safety:before.length,errors}));}else if(process.env.VOLUME_FIELD_READINESS_QA){await evaluate('document.querySelector("#bag").click()');await until(()=>evaluate('!document.querySelector("#shade").hidden'),'actual inventory opened');await evaluate('document.querySelector("#journal-tab").click()');await until(()=>evaluate('!document.querySelector("#journal-page").hidden'),'actual journal opened');await evaluate('document.querySelector(".journal-water-lead button").click()');const expected=process.env.VOLUME_FIELD_READINESS_QA,readiness=await until(()=>evaluate(`(()=>{const p=document.querySelector('#volume-water-guide'),n=p?.querySelector('[data-field-readiness]');return p&&!p.hidden&&n?.dataset.severity&&({severity:n.dataset.severity,text:n.textContent,visible:n.getBoundingClientRect().width>0});})()`),'physical field readiness guide',300);assert.ok(readiness.visible);assert.equal(readiness.severity,expected);assert.ok(readiness.text.includes('медгель '+(expected==='ready'?3:0)));assert.deepEqual(errors,[]);await shot('field-readiness-'+expected);console.log('VOLUME_FIELD_READINESS_PASS',JSON.stringify(readiness));}else if(process.env.VOLUME_HAUL_ROUTE_QA){const expected=process.env.VOLUME_HAUL_ROUTE_QA;const notice=await until(()=>evaluate(`(()=>{const p=document.querySelector('#volume-haul-panel'),line=p?.querySelector('[data-haul-route]');return p&&!p.hidden&&line&&!line.hidden&&line.dataset.status&&({text:line.textContent,status:line.dataset.status,visible:line.getBoundingClientRect().width>0});})()`),'physical upper output route status',300);assert.ok(notice.visible);assert.equal(notice.status,expected);if(expected==='gap')assert.ok(notice.text.includes('3264, 2976'));assert.deepEqual(errors,[]);await shot('haul-route-'+expected);console.log('VOLUME_HAUL_ROUTE_PASS',JSON.stringify(notice));}else if(headPanelQA){const panel=await until(()=>evaluate(`(()=>{const p=document.querySelector('#volume-haul-panel'),line=p?.querySelector('[data-head-materials]');return p&&!p.hidden&&line?.textContent.includes('Приоритет:')&&({text:line.textContent,visible:line.getBoundingClientRect().width>0});})()`),'actual physical head priority and material ledger',500);assert.ok(panel.visible&&panel.text.includes('Гематит'));await shot('head-priority-panel');assert.equal(await get('s.snapshot.volumeHaul.head.material'),'hematite');assert.deepEqual(errors,[]);console.log('VOLUME_HEAD_PANEL_PASS',JSON.stringify(panel));if(process.env.VOLUME_CABLE_MAP_QA==='1'){const map=await until(()=>get('v.caveMapMetrics?.haul?.segments>0&&v.caveMapMetrics.haul.markers>0&&v.caveMapMetrics.haul.nearLine&&v.caveMapMetrics.haul'),'actual local cable and head landmarks',400);assert.ok(map.remaining>=0&&map.along>0);const caption=await evaluate('document.querySelector(".volume-cave-map-caption").textContent');assert.ok(caption.includes('Кабель'));await shot('head-cable-local-map');console.log('VOLUME_CAVE_CABLE_MAP_PASS',JSON.stringify({map,caption}));}}else{
 if(process.env.VOLUME_MOUTH_QA==='1'){
  const ready=await until(()=>get('v.renderer.metrics.mouthCuts?.find(m=>m.cut>=180&&m.distance>180)'),'actual mouth LOD from a distance',500);
  console.log('VOLUME_MOUTH_PASS',JSON.stringify(ready));await shot('01a-mouth-at-distance');
 }
 if(shaftQA){
  // The actual remote wildlife can kill an undefended stationary explorer in
  // seconds. Place the real powered defensive kit immediately, no invulnerability.
  await get(`(()=>{for(const [kind,x,y] of [['machine',3072,2176],['turret',3200,2304],['turret',3136,2176],['turret',3264,2272]])v.dispatch('build',{kind,x,y,dir:0,portLane:0});return true})()`);
  await until(()=>get("s.units.filter(p=>p.kind==='turret'&&p.powered).length>=3"),'actual powered shaft defenses',200);assert.ok((await state()).position[0]>500);console.log('SHAFT_DEFENDED');
 }else if(!headQA){await tap('I');await until(()=>evaluate("!document.querySelector('#shade').hidden&&document.querySelector('#cards')?.children.length>0"),'actual existing inventory');await shot('02-existing-inventory');await tap('Escape');}

 const world=createPlanetVolume(7,resume?.volumeWorld),mouth=naturalMouth(world),held=new Set(),samples=[start];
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
   const count=(await bag())[body.material],beforeMine=await state();
   await press('F');let mined=false;
   try{for(let tick=0;tick<36;tick++){await wait(150);if((await bag())[body.material]>count){mined=true;break;}if(tick%8===0)console.log('FIRST_MINE_PROGRESS',JSON.stringify(await get('({position:v.actor.position,authoritative:s.snapshot?.volumeActors?.local?.position,serverMining:v.serverMining,aim:v.aim,edits:v.world.edits.size,bag:s.snapshot.bag,phase:s.snapshot.phase,status:document.querySelector("#game-status").textContent})')));if((await state()).edits>beforeMine.edits)break;}}
   finally{await press('F',false);await wait(300);}
   if(mined||((await bag())[body.material]>count))await shot('04-'+body.material+'-mined-'+attempts);else console.log('FIRST_MINE_RETRY',JSON.stringify({material:body.material,before:beforeMine.position,after:(await state()).position,edits:(await state()).edits-beforeMine.edits}));
  }
  assert.ok((await bag())[body.material]>=before[body.material]+needed);
 }
 if(headQA){
  const ready=await until(()=>get("s.snapshot.research.volume.haulMaterialDelivered>=8&&s.units.some(p=>p.kind==='crate'&&p.x===3200&&p.y===2976&&p.hematite>=8)&&s.snapshot.volumeHaul?.mode==='upper'"),'actual saved capsule finishes its original delivery',900);assert.ok(ready);
  assert.equal(await get('s.saveProgressAsync()'),true);await writeFile(join(out,'actual-first-haul-delivered-save.json'),await evaluate("localStorage.getItem('ashfall.volume.v2.7')"));console.log('HAUL_ARRIVAL_CHECKPOINT',join(out,'actual-first-haul-delivered-save.json'));
  const initial=await state(),oldBag=await bag(),oldStock=await get('s.stock.drill'),oldCrate=await get("s.units.find(p=>p.kind==='crate'&&p.x===3200&&p.y===2976).hematite");assert.ok(initial.depth>180&&initial.core>0);await shot('head-01-actual-landing');
  await until(()=>evaluate("!document.querySelector('[data-haul-action=install-head]').hidden"),'head available only after actual raw delivery');
  await evaluate("document.querySelector('[data-haul-action=install-head]').click()");await until(()=>get('v.headPlacement===true'),'head placement tool');
  if(process.env.VOLUME_HEAD_PREVIEW_QA==='1'){
   let invalid=null;for(const at of [{x:640,y:650},{x:900,y:540},{x:400,y:550},{x:640,y:300},{x:1100,y:500}]){await pointer(at);await wait(300);const p=await get('v.headPreview&&!v.headPreview.ok&&v.headPreview');if(p){invalid={at,reason:p.reason};break;}}
   assert.ok(invalid,'invalid mount visible');await shot('head-02-invalid');await pointer(invalid.at,'mousePressed',{button:'left',clickCount:1});await pointer(invalid.at,'mouseReleased',{button:'left',clickCount:1});await wait(200);assert.equal(await get('v.headPlacement'),true);assert.equal(await get('s.stock.drill'),oldStock);assert.equal(await get('!!s.snapshot.volumeHaul.head'),false);console.log('HEAD_PREVIEW_INVALID',JSON.stringify(invalid));
  }

  let picked=null;for(let turn=0;turn<4&&!picked;turn++){
   const pose=await state(),f=planetTangentBasis(pose.position),candidates=[];
   for(let a=0;a<Math.PI*2;a+=Math.PI/24)for(let slope=-.6;slope<=.55;slope+=.15){const dir=vnorm(vadd(vadd(vscale(f.forward,Math.cos(a)),vscale(f.right,Math.sin(a))),vscale(f.up,slope))),h=createUndergroundHead(world,pose.position,dir);if(h.ok&&h.material==='hematite')candidates.push(h.firstContact);}
   for(const hitPoint of candidates){const q=projectPlanetPoint(pose.camera,hitPoint);if(!q)continue;for(const dx of [0,-5,5,-12,12])for(const dy of [0,-5,5,-12,12]){const at={x:q.x+dx,y:q.y+dy};if(at.x<10||at.x>1270||at.y<90||at.y>740)continue;await pointer(at);await wait(100);const aim=await get('v.aim&&v.aim.fromPointer&&v.aim.reachable!==false?{point:v.aim.point,material:v.aim.material,direction:v.aim.direction}:null');if(!aim||aim.material!=='hematite')continue;const dir=aim.direction??vnorm(vsub(aim.point,vadd(pose.position,vscale(vnorm(pose.position),16)))),model=createUndergroundHead(world,pose.position,dir);if(model.ok&&model.material==='hematite'){picked={at,aim,dir};break;}if(picked)break;}
    if(picked)break;}
   if(!picked){await tap('Q');await until(()=>get('v.orbit.yaw===v.orbit.target'),'rotate actual head sidewall',300);}
  }
  assert.ok(picked,'actual reachable hematite sidewall visible to real cursor');console.log('HEAD_CURSOR',JSON.stringify(picked));if(process.env.VOLUME_HEAD_PREVIEW_QA==='1'){await pointer(picked.at);const preview=await until(()=>get('v.headPreview?.ok&&v.headPreview'),'valid physical four-support preview',100);assert.equal(preview.head.feet.length,4);assert.equal(preview.head.material,'hematite');console.log('HEAD_PREVIEW_VALID',JSON.stringify({feet:preview.head.feet,material:preview.head.material}));}await shot('head-02-aim');await pointer(picked.at,'mousePressed',{button:'left',clickCount:1});await pointer(picked.at,'mouseReleased',{button:'left',clickCount:1});
  const head=await until(()=>get('s.snapshot.volumeHaul?.head'),'real independent authoritative head placement',400);assert.equal(await get('s.stock.drill'),oldStock-1);assert.equal(head.material,'hematite');assert.ok(vlength(vsub(head.base,initial.position))<10);console.log('HEAD_PLACED',JSON.stringify({base:head.base,axis:head.axis,feet:head.feet}));await shot('head-03-mounted');if(process.env.VOLUME_HEAD_PREVIEW_QA==='1'){await until(()=>get('!v.headPlacement&&!v.headPending'),'acknowledged installation closes preview');assert.deepEqual(errors,[]);console.log('VOLUME_HEAD_PREVIEW_PASS',JSON.stringify({stock:await get('s.stock.drill'),feet:head.feet,errors}));break qa;}
  if(await get("'collisionActive' in s.snapshot.volumeHaul.head")){
   const f=planetTangentBasis(head.base),choices=[f.right,vscale(f.right,-1),f.forward,vscale(f.forward,-1)];let goal=null;for(const d of choices){const p=vadd(head.base,vscale(d,32));if(volumeCanOccupy(world,p)){goal=p;break;}}
   if(goal){await walk(goal,8,180);await until(()=>get('s.snapshot.volumeHaul.head.collisionActive'),'actual head chassis becomes solid after stepping clear',300);const feet=await get('s.snapshot.volumeActors.local.position');assert.ok(!undergroundHeadOverlaps(head,feet),'authoritative actor is outside the actual chassis');assert.ok(await get('v.world.collideActor(s.snapshot.volumeHaul.head.base)'),'actual chassis centre is solid after activation');await shot('head-03b-solid-chassis');console.log('HEAD_CLEAR_COLLISION',JSON.stringify({feet,base:head.base,distance:vlength(vsub(feet,head.base))}));}
  }

  const cut=await until(()=>get("s.snapshot.volumeHaul?.head?.impact&&v.world.edits.size>"+initial.edits+"&&s.snapshot.volumeHaul.head"),'actual newly excavated voxels by fixed head',800);assert.deepEqual(cut.base,head.base);assert.deepEqual(await bag(),oldBag);console.log('HEAD_CUT',JSON.stringify({impact:cut.impact,buffer:cut.buffer,cutDistance:cut.cutDistance}));await shot('head-04-cut');
  const auto=await until(()=>get("s.snapshot.volumeHaul?.mode==='up'&&Object.values(s.snapshot.volumeHaul.cargo).some(n=>n>0)&&s.snapshot.volumeHaul"),'real automatic capsule loaded without avatar action',1200);assert.deepEqual(await bag(),oldBag);console.log('HEAD_AUTO_LOADED',JSON.stringify({cargo:auto.cargo,distance:auto.distance}));await shot('head-05-loaded');
  assert.equal(await get('s.saveProgressAsync()'),true);await writeFile(join(out,'actual-head-mid-save.json'),await evaluate("localStorage.getItem('ashfall.volume.v2.7')"));await call('Page.reload');await until(()=>get('!!v.session&&!!s.snapshot?.volumeHaul?.head'),'head and capsule actual reload',500);assert.deepEqual(await get('s.snapshot.volumeHaul.head.base'),head.base);assert.deepEqual(await bag(),oldBag);console.log('HEAD_RELOAD_PASS');
  let attempts=0;const received=await until(async()=>{if(await get("s.snapshot.phase==='lost'"))throw Error('actual base lost during head test');if(++attempts%100===0)console.log('HEAD_WAIT',JSON.stringify(await get("({head:s.snapshot.volumeHaul.head?.reason,mode:s.snapshot.volumeHaul.mode,cargo:s.snapshot.volumeHaul.cargo,distance:s.snapshot.volumeHaul.distance,stored:s.units.find(p=>p.kind==='crate'&&p.x===3200&&p.y===2976).hematite,core:s.snapshot.coreHealth})")));return get("s.units.find(p=>p.kind==='crate'&&p.x===3200&&p.y===2976)?.hematite>="+(oldCrate+2)+"&&s.snapshot.research.volume.autoHauled>=8&&s.snapshot.research.volume.autoHematiteDelivered>=2");},'eight actual automated units including hematite reach the surface',2400);assert.ok(received);assert.deepEqual(await bag(),oldBag);assert.deepEqual(await get('s.snapshot.volumeHaul.head.base'),head.base);assert.ok((await state()).depth>180);await shot('head-06-delivered');assert.deepEqual(errors,[]);console.log('VOLUME_HEAD_PASS',JSON.stringify({depth:(await state()).depth,storedBefore:oldCrate,storedAfter:await get("s.units.find(p=>p.kind==='crate'&&p.x===3200&&p.y===2976).hematite"),bag:await bag(),research:await get('s.snapshot.research.volume'),errors}));assert.equal(await get('s.saveProgressAsync()'),true);await writeFile(join(out,'actual-head-delivered-save.json'),await evaluate("localStorage.getItem('ashfall.volume.v2.7')"));
 }
 if(!resume){
 await walk(mouth.approach,24);let current=(await state()).position;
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
 if(process.env.VOLUME_HAUL_QA==='1'){assert.equal(await get('s.saveProgressAsync()'),true);const raw=await evaluate("localStorage.getItem('ashfall.volume.v2.7')");const real=JSON.parse(raw);assert.ok(real.research.volume.ironDelivered>=1&&real.players.local.bag.hematite>=8);await writeFile(join(out,'actual-first-mine-save.json'),raw);console.log('HAUL_ACTUAL_SAVE',join(out,'actual-first-mine-save.json'));}
 }else console.log('HAUL_ACTUAL_SAVE_RELOADED',JSON.stringify({iron:resume.research.volume.ironDelivered,hematite:resume.players.local.bag.hematite}));
 if(shaftQA){
  const n=vnorm(iron.air),initial=await state(),oldBag=await bag();assert.ok(initial.depth<15);
  await until(()=>evaluate("!document.querySelector('#volume-haul-panel').hidden&&!document.querySelector('[data-haul-action=place]').hidden"),'shaft winch unlock');
  await evaluate("document.querySelector('[data-haul-action=place]').click()");for(let i=0;i<12&&await get('s.dir!==0');i++){const prior=await get('s.dir');await press('R');await press('R',false);await until(()=>get('s.dir!=='+prior),'acknowledged rotation key',100);await wait(300);const actual=await get('({dir:s.dir,ghost:s.ghost?.dir,lane:s.portLane,building:s.building,menuOpen:v.menuOpen})');console.log('HAUL_ROTATION',JSON.stringify({prior,...actual,expected:(prior+1)%4}));}assert.equal(await get('s.dir'),0);if(await get('s.portLane!==0')){await tap('Z');await until(()=>get('s.portLane===0'),'acknowledged output lane',100);}assert.equal(await get('s.portLane'),0);
  const ground=volumeGridGround(world,3216,2192,{accurate:true}),at=projectPlanetPoint((await state()).camera,ground);assert.ok(at);await pointer(at);await wait(250);console.log('SHAFT_PLACEMENT',JSON.stringify({at,actual:await get('({pointer:{x:s.input.activePointer.x,y:s.input.activePointer.y},camera:v.camera.target,position:v.actor.position,cell:s.getCell(s.input.activePointer),error:s.placementError(s.getCell(s.input.activePointer))})')}));await pointer(at,'mousePressed',{button:'left',clickCount:1});await pointer(at,'mouseReleased',{button:'left',clickCount:1});
  await until(()=>get("s.units.some(p=>p.kind==='freight'&&p.x===3200&&p.y===2176&&p.dir===0)"),'real surface shaft winch',200);
  for(const [kind,x,y,dir] of [['belt',3264,2176,0],['crate',3296,2176,0]]){await get(`(v.dispatch('build',{kind:'${kind}',x:${x},y:${y},dir:${dir},portLane:0}),true)`);await until(()=>get(`s.units.some(p=>p.kind==='${kind}'&&p.x===${x}&&p.y===${y}&&p.powered)`),'actual local shaft factory',200);}
  await until(()=>evaluate("!document.querySelector('[data-haul-action=begin]').hidden"),'shaft upper landing');await evaluate("document.querySelector('[data-haul-action=begin]').click()");await until(()=>get("s.snapshot.volumeHaul?.mode==='trace'"),'shaft draft');await shot('shaft-01-surface-before');
  // One normal excavation pulse at a time: cloud rendering can delay CDP
  // polling substantially, so an indefinitely held drill may overshoot depth.
  for(let cut=0;cut<14;cut++){const p=await state();if(p.depth>180&&p.edits>initial.edits+40)break;
   await get(`(v.dispatch('volume-mine',{direction:${JSON.stringify(vscale(n,-1))}}),v.dispatch('volume-mine-stop'),true)`);
   await until(async()=>{const next=await state();return next.edits>p.edits||next.depth>p.depth+20;},'one real shaft cut',300);
   await until(()=>get('v.actor.grounded&&Math.abs(v.actor.vertical)<.01'),'settle after real shaft cut',300);}
  const descended=await state();assert.ok(descended.depth>180&&descended.edits>initial.edits+40);await wait(400);
  const mined=await bag();assert.ok(mined.hematite>oldBag.hematite);console.log('SHAFT_CUT',JSON.stringify({depth:(await state()).depth,edits:(await state()).edits-initial.edits,mined:mined.hematite-oldBag.hematite}));await shot('shaft-02-lower-cut');
  await until(()=>evaluate("!document.querySelector('[data-haul-action=finish-shaft]').hidden"),'actual shaft option');await evaluate("document.querySelector('[data-haul-action=finish-shaft]').click()");const line=await until(()=>get("s.snapshot.volumeHaul?.routeType==='shaft'&&s.snapshot.volumeHaul"),'real shaft clearance checks',300);console.log('SHAFT_LINE',JSON.stringify({length:line.length,points:line.points.length,powered:line.powered}));assert.ok(line.length<700&&line.powered);assert.equal(await get('s.saveProgressAsync()'),true);await writeFile(join(out,'actual-shaft-line-save.json'),await evaluate("localStorage.getItem('ashfall.volume.v2.7')"));
  await evaluate("document.querySelector('[data-haul-action=call]').click()");await until(()=>get("s.snapshot.volumeHaul?.mode==='lower'"),'capsule travels down excavated shaft',500);await shot('shaft-03-capsule');
  await evaluate("document.querySelector('#volume-haul-panel select').value='hematite';document.querySelector('[data-haul-action=load]').click()");await until(()=>get('s.snapshot.volumeHaul?.cargo.hematite===8'),'shaft actual raw cargo');assert.equal((await bag()).hematite,mined.hematite-8);await evaluate("document.querySelector('[data-haul-action=send]').click()");await until(()=>get("s.snapshot.volumeHaul?.mode==='upper'&&s.units.some(p=>p.kind==='crate'&&p.x===3296&&p.y===2176&&p.hematite===8)"),'actual short shaft shipment via real belt to warehouse',600);assert.ok((await state()).depth>180);await shot('shaft-04-arrived');assert.deepEqual(errors,[]);console.log('VOLUME_SHAFT_PASS',JSON.stringify({length:line.length,depth:(await state()).depth,stored:8,errors}));
 }
 if(process.env.VOLUME_HAUL_QA==='1'&&!shaftQA){
  const around=[[3312,2920],[3312,3040],[3290,3040]],stationSaved=resume?.units?.some(u=>u.kind==='freight');
  if(!stationSaved){
  for(const [x,y] of [[3296,3088],[3296,2912]])await walk(volumeGridGround(world,x,y,{accurate:true}),14);await walk(mouth.approach,15);await until(()=>evaluate("!document.querySelector('#volume-haul-panel').hidden&&!document.querySelector('[data-haul-action=place]').hidden"),'real first-mine haul unlock');
  await evaluate("document.querySelector('[data-haul-action=place]').click()");await until(()=>get("s.building==='freight'"),'actual placement mode');for(let i=0;i<12&&await get('s.dir!==0');i++){const prior=await get('s.dir');await press('R');await press('R',false);await until(()=>get('s.dir!=='+prior),'acknowledged rotation key',100);await wait(300);const actual=await get('({dir:s.dir,ghost:s.ghost?.dir,lane:s.portLane,building:s.building,menuOpen:v.menuOpen})');console.log('HAUL_ROTATION',JSON.stringify({prior,...actual,expected:(prior+1)%4}));}assert.equal(await get('s.dir'),0);if(await get('s.portLane!==0')){await tap('Z');await until(()=>get('s.portLane===0'),'acknowledged output lane',100);}assert.equal(await get('s.portLane'),0);
  const cell=volumeGridGround(world,3216,3024,{accurate:true}),at=projectPlanetPoint((await state()).camera,cell);assert.ok(at);await pointer(at);await wait(250);
  console.log('HAUL_PLACEMENT',JSON.stringify(await get('({cell:s.getCell(s.input.activePointer),error:s.placementError(s.getCell(s.input.activePointer))})')));
  await pointer(at,'mousePressed',{button:'left',clickCount:1});await pointer(at,'mouseReleased',{button:'left',clickCount:1});
  const station=await until(()=>get("s.units.find(p=>p.kind==='freight')&&({x:s.units.find(p=>p.kind==='freight').x,y:s.units.find(p=>p.kind==='freight').y,dir:s.units.find(p=>p.kind==='freight').dir,portLane:s.units.find(p=>p.kind==='freight').portLane,id:s.units.find(p=>p.kind==='freight').id})"),'actual winch construction',400);console.log('HAUL_STATION',JSON.stringify(station));assert.deepEqual([station.x,station.y,station.dir,station.portLane],[3200,3008,0,0]);
  for(const [x,y,dir] of [[3264,3008,3],[3264,2976,2]]){await get(`(v.dispatch('build',{kind:'belt',x:${x},y:${y},dir:${dir},portLane:0}),true)`);await until(()=>get(`s.units.some(p=>p.kind==='belt'&&p.x===${x}&&p.y===${y}&&p.dir===${dir})`),'actual haul output belt',200);}
  for(const [x,y] of around)await walk(volumeGridGround(world,x,y,{accurate:true}),12);console.log('HAUL_UPPER_APPROACH',JSON.stringify((await state()).position));
  assert.equal(await get('s.saveProgressAsync()'),true);await writeFile(join(out,'actual-haul-station-save.json'),await evaluate("localStorage.getItem('ashfall.volume.v2.7')"));console.log('HAUL_STATION_SAVE',join(out,'actual-haul-station-save.json'));
  }else{assert.ok(await get("s.units.some(p=>p.kind==='freight'&&p.x===3200&&p.y===3008&&p.dir===0)"));if(await get("s.units.find(p=>p.kind==='freight').portLane!==0")){await get("(v.dispatch('rotate',{unitId:s.units.find(p=>p.kind==='freight').id}),true)");await until(()=>get("s.units.find(p=>p.kind==='freight').portLane===0"),'correct restored outlet lane');}console.log('HAUL_STATION_SAVE_RELOADED');}
  await until(()=>get("s.units.some(p=>p.kind==='belt'&&p.x===3264&&p.y===3008&&p.inDir===0)&&s.units.some(p=>p.kind==='belt'&&p.x===3264&&p.y===2976&&p.inDir===3)"),'actual connected output lanes');
  if(await get("s.units.filter(p=>p.kind==='turret'&&p.powered).length<3")){
   // Actual early base must be protected during the underground cargo trip.
   // Use real movement and normal stock/placement; do not mute raids or power.
   for(const [x,y] of [[3312,3040],[3312,3200],[3040,3200]])await walk(volumeGridGround(world,x,y,{accurate:true}),14);
   for(const [x,y] of [[3008,3072],[2944,3232],[3072,3104]]){await get(`(v.dispatch('build',{kind:'turret',x:${x},y:${y},dir:0,portLane:0}),true)`);await until(()=>get(`s.units.some(p=>p.kind==='turret'&&p.x===${x}&&p.y===${y}&&p.powered)`),'actual surface defense',200);}
   for(const [x,y] of [[3312,3200],[3312,3040],[3290,3040]])await walk(volumeGridGround(world,x,y,{accurate:true}),14);
   assert.equal(await get('s.saveProgressAsync()'),true);await writeFile(join(out,'actual-defended-station-save.json'),await evaluate("localStorage.getItem('ashfall.volume.v2.7')"));console.log('HAUL_DEFENDED_SAVE',join(out,'actual-defended-station-save.json'));
  }

  await until(()=>evaluate("!document.querySelector('#volume-haul-panel').hidden&&!document.querySelector('[data-haul-action=begin]').hidden"),'real surface landing');
  await evaluate("document.querySelector('[data-haul-action=begin]').click()");await until(()=>get("s.snapshot.volumeHaul?.mode==='trace'"),'server starts cable trace');await shot('07-haul-begin');
  undergroundCheckpoint=false;returning=false;for(const [x,y] of around.slice(0,-1).reverse())await walk(volumeGridGround(world,x,y,{accurate:true}),10);await walk(mouth.approach,12);let previous=mouth.approach;
  for(const target of mouth.tunnel.slice(1,6)){await route(previous,target);previous=target;const h=await get('s.snapshot.volumeHaul');console.log('HAUL_TRACE',JSON.stringify({length:h.length,blocked:h.blocked,reason:h.reason,depth:(await state()).depth}));assert.ok(!h.blocked,'actual cable must fit the walked cave route');}
  await route(previous,iron.air);await until(()=>evaluate("!document.querySelector('[data-haul-action=finish]').hidden"),'actual lower landing button');await evaluate("document.querySelector('[data-haul-action=finish]').click()");
  const line=await until(()=>get("s.snapshot.volumeHaul?.mode==='upper'&&s.snapshot.volumeHaul"),'server finalizes actual cable',400);console.log('HAUL_LINE',JSON.stringify({length:line.length,points:line.points.length,powered:line.powered}));assert.ok(line.length>500&&line.powered);
  await evaluate("document.querySelector('[data-haul-action=call]').click()");await until(()=>get("s.snapshot.volumeHaul?.mode==='lower'"),'physical capsule travels to lower landing',600);await shot('08-haul-lower');
  const before=await bag();await evaluate("document.querySelector('#volume-haul-panel select').value='hematite';document.querySelector('[data-haul-action=load]').click()");await until(()=>get('s.snapshot.volumeHaul?.cargo.hematite===8'),'actual bag cargo loaded');assert.equal((await bag()).hematite,before.hematite-8);
  await evaluate("document.querySelector('[data-haul-action=send]').click()");await until(()=>get("s.snapshot.volumeHaul?.mode==='up'&&s.snapshot.volumeHaul.distance<s.snapshot.volumeHaul.length-12"),'loaded capsule in motion');await shot('09-haul-up');
  assert.equal(await get('s.saveProgressAsync()'),true);const rawMid=await evaluate("localStorage.getItem('ashfall.volume.v2.7')");await writeFile(join(out,'actual-capsule-mid-save.json'),rawMid);const mid=JSON.parse(rawMid);assert.equal(mid.haul.capsule.mode,'up');assert.equal(mid.haul.capsule.cargo.hematite,8);await call('Page.reload');
  await until(async()=>{const p=await state();return p?.metrics?.chunks>=8&&await get('!!v.session&&!!s.snapshot?.volumeHaul')&&p;},'actual haul save reload');assert.ok((await state()).depth>180);assert.equal((await bag()).hematite,before.hematite-8);console.log('HAUL_RELOAD_PASS');
  let checks=0;const unload=await until(async()=>{if(await get("s.snapshot.phase==='lost'"))throw Error('real base destroyed during haul test');if(++checks%80===0)console.log('HAUL_PROGRESS',JSON.stringify(await get("({haul:s.snapshot.volumeHaul,core:s.snapshot.coreHealth,phase:s.snapshot.phase,cargo:s.units.filter(p=>p.kind==='freight'||p.kind==='belt'||p.kind==='crate').map(p=>({kind:p.kind,x:p.x,y:p.y,dir:p.dir,inDir:p.inDir,portLane:p.portLane,powered:p.powered,hematite:p.hematite}))})")));return get("s.snapshot.volumeHaul?.mode==='upper'&&s.units.find(p=>p.kind==='crate'&&p.x===3200&&p.y===2976)?.hematite===8&&s.snapshot.volumeHaul");},'capsule arrives via two actual conveyor bends into storage while miner stays below',800);assert.ok((await state()).depth>180);await shot('10-haul-arrived');assert.deepEqual(errors,[]);console.log('VOLUME_HAUL_PASS',JSON.stringify({depth:(await state()).depth,length:unload.length,stored:await get("s.units.find(p=>p.kind==='crate'&&p.x===3200&&p.y===2976).hematite"),errors}));
 }

 }
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
