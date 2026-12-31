import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {beginVolumeScreencast} from './volume-screencast.mjs';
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
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-basic-factory-'+label),chrome=process.env.CHROME_PATH;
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
 console.log('browser launched');let port;for(let i=0;i<200;i++){try{const r=await fetch('http://127.0.0.1:'+debugPort+'/json/version');if(r.ok){port=debugPort;break;}}catch{}await wait(250);}assert.ok(port);if(process.env.VOLUME_GPU_QA==='1')await volumeBrowserGpu(port);console.log('CDP ready');const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});let id=0;const pending=new Map(),errors=[];
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.consoleAPICalled'&&['warning','error'].includes(m.params.type)){console.log('CONSOLE',m.params.args.map(a=>a.value??a.description).join(' '));}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);console.log('JSERROR',errors.at(-1));}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},60000).unref();});
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return "+expression+"})()");
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 const state=()=>get("({position:v.actor.position,frame:v.actor.frame,depth:v.world.radius-Math.hypot(...v.actor.position),camera:v.camera,travel:v.actor.travel,edits:v.world.edits.size,units:s.units.map(p=>({kind:p.kind,x:p.x,y:p.y,powered:p.powered})),metrics:v.renderer.metrics,mode:s.volumeMode,status:document.querySelector('#game-status').textContent})");
 const until=async(fn,label,max=400)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const press=async(code,down=true)=>call('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code:code.length===1?'Key'+code:code,key:code.length===1?code.toLowerCase():code,windowsVirtualKeyCode:code.length===1?code.charCodeAt(0):code==='Escape'?27:0});
 const tap=async(code)=>{await press(code);await press(code,false);await wait(130);};
 const pointer=async(p,type='mouseMoved',extra={})=>call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...extra});
 const units=[unit('relay',2880,3040),unit('crate',3136,3072),unit('machine',3008,2944),unit('drill',3200,3136,0),unit('furnace',3200,3008),unit('turret',3040,3168),unit('lamp',3008,3040),unit('belt',3104,3008,0),unit('belt',3136,3008,1),unit('belt',3136,3040,1)];
 if(process.env.VOLUME_UNIT_MATCHER_QA==='1')for(let i=0;i<256;i++)units.push(unit('belt',4000+(i%16)*32,4000+Math.floor(i/16)*32,0));
 units[7].ore=1;units[7].elapsed=0;if(process.env.BELT_BATCH==='1')units[7].enabled=false;if(process.env.VOLUME_ROTATION_QA==='1')units.push(unit('belt',3040,3008,0));
 const fixture={version:2,seed:7,units:units.map(p=>({...p,volumeGrid:true})),powerOverride:true};
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('basicFactoryFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(fixture))});sessionStorage.setItem('basicFactoryFixture','1');}`});
 await call('Page.navigate',{url:base+'/?world=volume&cameraLegacy=1&seed=7'+(process.env.BELT_BATCH==='1'?'&beltBatch=1':'')});
 await until(()=>get("s.units.length==="+units.length+"&&s.units.every(p=>p.view?.gpuMesh)"),'every basic structure really uses a GPU mesh');
 if(process.env.BELT_BATCH==='1')await until(()=>get('v.beltBatch?.metrics?.instances>=3&&s.units.filter(p=>p.kind==="belt").every(p=>p.view?.volumeDirectBelt?.model)'),'real geometry instanced');
 const meshInfo=await get("s.units.map(p=>({kind:p.kind,mesh:!!p.view.gpuMesh,powered:p.powered,animated:p.view.volumeDirectBelt?.animated??p.view.gpuMesh.animated,shape:p.volumeBeltSignature}))");console.log('WORLD_MESHES',JSON.stringify(meshInfo));
 assert.ok(meshInfo.filter(p=>p.kind==='belt').every(p=>p.animated===p.powered));
 if(process.env.BELT_BATCH==='1'){
 const metrics=await get('v.beltBatch.metrics');assert.ok(metrics.instances>=3&&metrics.drawCalls<=metrics.groups*3);console.log('INSTANCED_BELTS_READY',JSON.stringify(metrics));
 const points=await get("s.units.filter(p=>p.kind==='belt').map(p=>({x:p.view.x,y:p.view.y,dir:p.dir,inDir:p.inDir,shape:p.view.volumeDirectBelt?.model?.vertices?.length}))");assert.ok(points.every(p=>p.shape>0));
 await shot('00-direct-close');
 await until(()=>get("s.units.some(p=>p.kind==='belt'&&!p.powered&&p.ore>0&&p.cargoView?.visible)"),'held physical cargo present');
 const held=await get("(()=>{const p=s.units.find(p=>p.kind==='belt'&&!p.powered&&p.ore>0),c=p.cargoView;window.__beltTestCargo=c;window.__beltTestCargoRender=c.renderWebGL;return {x:Math.round(c.x),y:Math.round(c.y),size:Math.ceil(c.displayWidth/2)+3}})()");
 await wait(600);const on=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,'00-cargo-visible.png'),Buffer.from(on.data,'base64'));
 await evaluate('window.__beltTestCargo.renderWebGL=()=>{}');await wait(400);const off=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,'00-cargo-hidden.png'),Buffer.from(off.data,'base64'));
 await evaluate('window.__beltTestCargo.renderWebGL=window.__beltTestCargoRender');await wait(400);const on2=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,'00-cargo-restored.png'),Buffer.from(on2.data,'base64'));
 const diff=await evaluate(`(async()=>{const read=async s=>{const i=new Image();i.src='data:image/png;base64,'+s;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);return x.getImageData(0,0,c.width,c.height).data};const a=await read('${on.data}'),b=await read('${off.data}'),c=await read('${on2.data}'),{x,y,size}=${JSON.stringify(held)};let count=0,peak=0;for(let yy=Math.max(0,y-size);yy<Math.min(800,y+size);yy++)for(let xx=Math.max(0,x-size);xx<Math.min(1280,x+size);xx++){let i=(yy*1280+xx)*4;const d=(f,g)=>Math.abs(f[i]-g[i])+Math.abs(f[i+1]-g[i+1])+Math.abs(f[i+2]-g[i+2]);const ab=d(a,b),cb=d(c,b),ac=d(a,c);if(ab>25&&cb>25&&ac<30){count++;peak=Math.max(peak,Math.min(ab,cb));}}return {count,peak};})()`);console.log('INSTANCED_CARGO_SAMPLE',JSON.stringify({held,diff}));assert.ok(diff.count>=5&&diff.peak>30,'real visible cargo changes screen pixels with depth enabled');console.log('INSTANCED_CARGO_PIXELS_PASS',JSON.stringify(diff));

}
if(process.env.VOLUME_MECHANISM_QA==='1'){await until(()=>get("s.units.some(p=>p.kind==='drill'&&p.process&&p.drillVisual?.stage!=='rest'&&p.drillVisual?.lift<19)"),'authoritative drilling animated');console.log('DRILL_ANIM_PASS',JSON.stringify(await get("s.units.filter(p=>p.kind==='drill').map(p=>({process:p.process,motion:p.drillVisual}))")));const before=await get("s.units.find(p=>p.kind==='machine').frame");await until(()=>get("s.units.find(p=>p.kind==='machine').frame>"+before),'generator mechanism clock advances');}

 if(process.env.VOLUME_RIGID_MECHANISM_ONLY==='1'){
  // Keep the drill/cargo timings independent: a held belt screenshot can
  // otherwise finish the drill's batch before the animation assertion.
  const signature=()=>get("(()=>{const p=s.units.find(p=>p.kind==='drill'),v=p?.view?.volumeRigidPose?.mechanismVertices;if(!v?.length||!p.process||!p.powered||p.drillVisual?.stage==='rest')return null;let hash=0;for(let i=0;i<v.length;i+=7)hash=(Math.imul(hash,31)+Math.round((v[i]+2*v[i+1]+3*v[i+2])*1000))|0;return {hash,stage:p.drillVisual.stage,lift:p.drillVisual.lift,vertices:v.length}})()");
  const first=await until(signature,'actual direct powered drill geometry');const next=await until(async()=>{const q=await signature();return q&&q.hash!==first.hash&&q;},'actual changing direct helical mechanism geometry');assert.ok(first.vertices>0&&next.vertices>0);await shot('01-direct-drill-active');assert.deepEqual(errors,[]);console.log('VOLUME_RIGID_MECHANISM_PASS',JSON.stringify({first,next,errors}));
 }else{
 if(process.env.VOLUME_SHADOW_QA==='1'){await until(()=>get('v.shadowMetrics?.visible>=5&&s.children.list.some(o=>o.name==="volume-world-shadows"&&o.commandBuffer.length>0)'),'physical world shadow layer');console.log('VOLUME_SHADOW_PASS',JSON.stringify(await get('v.shadowMetrics')));}
 const stopVideo=process.env.VOLUME_VIDEO_QA==='1'?await beginVolumeScreencast(socket,call,out,'factory-in-motion'):null;
 if(process.env.BELT_BATCH==='1'){await evaluate("document.getElementById('power').click()");await until(()=>get("s.units.filter(p=>p.kind==='belt').every(p=>p.powered&&p.view.volumeDirectBelt?.animated)"),'power-all starts the held physical load');}
 const cargo=await until(()=>get("s.units.some(p=>p.kind==='belt'&&p.cargoView?.visible&&p.ore>0)"),'physical cargo drawn on powered GPU belt');
 const poses=[];for(let i=0;i<8;i++){const p=await get("s.units.filter(p=>p.kind==='belt'&&p.cargoView?.visible).map(p=>({x:p.x,y:p.y,elapsed:p.elapsed,cx:p.cargoView.x,cy:p.cargoView.y,draws:p.view.gpuMesh.draws,phase:p.view.gpuMesh.phase}))");poses.push(...p);await wait(80);}
 await until(()=>get("s.units.some(p=>p.kind==='crate'&&p.x===3136&&p.y===3072&&p.ore>=1)"),'actual authoritative delivery to receiving crate');
 if(process.env.VOLUME_FRAME_PROFILE!=='1')assert.ok(new Set(poses.map(p=>p.cx+':'+p.cy)).size>=2,'cargo actually moves across the frame');await shot('01-powered-line');
 if(process.env.VOLUME_FRAME_PROFILE==='1'){
  await evaluate(`(()=>{const s=window.__ashTestGame.scene.getScenes(true)[0],v=s.volumePlanet,p=window.__volumePerf={data:{},frames:[],start:performance.now()};
  const wrap=(o,k,n=k)=>{if(typeof o?.[k]!=='function')return;const f=o[k];o[k]=function(...args){const start=performance.now();try{return f.apply(this,args);}finally{(p.data[n]??=[]).push(performance.now()-start);}};};
  for(const k of ['update','streamNature','syncNature','drawCaveDecor','collectVolumeLights','drawVolumeShadows','drawCombat','drawPeers','drawCaveNavigation','drawAtmosphere','drawVolumeLights','sessionStep'])wrap(v,k);
  for(const k of ['update','render'])wrap(v.renderer,k,'renderer.'+k);
  for(const k of ['drawCellPreview','targetUnit','updateStatus'])wrap(s,k,'scene.'+k);
  wrap(s,'drawProp','scene.drawProp');wrap(s.textures,'createCanvas','texture.createCanvas');wrap(s.textures,'addCanvas','texture.addCanvas');
  const create=s.textures.createCanvas;s.textures.createCanvas=function(...args){const t=create.apply(this,args);wrap(t,'refresh','texture.refresh');return t;};
  const get=CanvasRenderingContext2D.prototype.getImageData;CanvasRenderingContext2D.prototype.getImageData=function(...args){const begin=performance.now();try{return get.apply(this,args);}finally{(p.data['canvas.getImageData']??=[]).push(performance.now()-begin);}};

  const tick=t=>{if(!p.stop){p.frames.push(t);requestAnimationFrame(tick);}};requestAnimationFrame(tick);return true;})()`);
  const sample=async(label,ms)=>{await wait(ms);const result=await evaluate(`(()=>{const p=window.__volumePerf,stat=x=>{const a=x.slice().sort((x,y)=>x-y),pick=q=>Math.round((a[Math.min(a.length-1,Math.floor(a.length*q))]??0)*100)/100;return {n:a.length,p50:pick(.5),p95:pick(.95),sum:Math.round(a.reduce((s,n)=>s+n,0)*100)/100}};const f=p.frames.slice(1).map((t,i)=>t-p.frames[i]),value={frames:stat(f),parts:Object.fromEntries(Object.entries(p.data).map(([k,a])=>[k,stat(a)]))};p.data={};p.frames=[];return value;})()`);console.log('VOLUME_FRAME_PROFILE',label,JSON.stringify(result));};
  await sample('stationary',6000);await press('A');await sample('walking',6000);await press('A',false);await tap('Q');await sample('turn',4000);await evaluate('window.__volumePerf.stop=true');
  assert.deepEqual(errors,[]);const hashes=await get(`(()=>{const out={};for(const k of s.textures.getTextureKeys()){if(!/^(tree|rock|crystal|deposit)-/.test(k))continue;const c=s.textures.get(k).getSourceImage();if(!c?.getContext)continue;const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let h=2166136261;for(const b of d)h=Math.imul(h^b,16777619)>>>0;out[k]=[c.width,c.height,h];}return out})()`);await writeFile(join(out,'texture-hashes.json'),JSON.stringify(hashes));const keys=Object.keys(hashes);for(const key of keys){const bytes=await get(`(()=>{const c=s.textures.get(${JSON.stringify(key)}).getSourceImage(),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let str='';for(let i=0;i<d.length;i+=8192)str+=String.fromCharCode(...d.subarray(i,i+8192));return btoa(str)})()`);await writeFile(join(out,key+'.rgba'),Buffer.from(bytes,'base64'));}console.log("PROFILE_PASS");
 }
 else {
 await tap('Q');await until(()=>get('v.orbit.yaw===v.orbit.target'),'orbit settles');await shot('02-rotated-factory');if(stopVideo)await stopVideo();
 const factory=await get("s.units.map(p=>({kind:p.kind,ore:p.ore,mesh:!!p.view.gpuMesh,powered:p.powered}))");assert.ok(factory.every(p=>p.mesh));
 const unauthorized=await get("(v.dispatch('build',{kind:'synth',x:3072,y:3008,dir:0,portLane:0}),true)");assert.ok(unauthorized);await wait(500);assert.ok(!await get("s.units.some(p=>p.kind==='synth')"));
 assert.equal(await evaluate("!document.querySelector('[data-item=synth]')||document.querySelector('[data-item=synth]').disabled"),true);
 if(process.env.VOLUME_UNIT_MATCHER_QA==='1'){
  const initial=await get("(()=>{window.__ashRealUnitViews=new Map(s.units.map(p=>[p.id,p.view]));return {count:s.units.length,time:s.snapshot.time}})()");
  assert.ok(initial.count>=266);
  await until(()=>get('s.snapshot.time>'+ (initial.time+1000)),'more authoritative factory snapshots');
  assert.ok(await get("s.units.every(p=>window.__ashRealUnitViews.get(p.id)===p.view)"));
  const old=await get("(()=>{const p=s.units.find(p=>p.kind==='lamp');return {id:p.id,x:p.x,y:p.y,px:p.view.x,py:p.view.y}})()");
  let selected=false;for(const [dx,dy] of [[0,0],[0,-12],[0,-20],[-7,-8],[7,-8]]){await pointer({x:old.px+dx,y:old.py+dy});await wait(150);if(await get('v.hoverUnit?.id==='+JSON.stringify(old.id))){selected=true;break;}}
  assert.ok(selected,'actual lamp under pointer');await tap('X');await until(()=>get('!s.units.some(p=>p.id==='+JSON.stringify(old.id)+')'),'actual demolition');
  assert.ok(await get('!s.props.some(p=>p.id==='+JSON.stringify(old.id)+')&&s.units.every(p=>window.__ashRealUnitViews.get(p.id)===p.view)'));
  await get("s.select('lamp',true)");const cam=await get('v.camera'),w=createPlanetVolume(7),q=projectPlanetPoint(cam,volumeGridGround(w,old.x+16,old.y+16,{accurate:true}));await pointer(q);
  await until(()=>get("s.building==='lamp'&&s.getCell(s.input.activePointer)&&!s.placementError(s.getCell(s.input.activePointer))"),'legal replacement ground');
  await pointer(q,'mousePressed',{button:'left',clickCount:1});await pointer(q,'mouseReleased',{button:'left',clickCount:1});
  await until(()=>get('s.units.some(p=>p.kind==="lamp"&&p.id!=='+JSON.stringify(old.id)+')'),'new authoritative lamp');
  const final=await get("({units:s.units.length,props:s.props.filter(p=>p.kind==='lamp').length,stable:s.units.filter(p=>p.kind!=='lamp').every(p=>window.__ashRealUnitViews.get(p.id)===p.view),newView:s.units.find(p=>p.kind==='lamp').view!==window.__ashRealUnitViews.get("+JSON.stringify(old.id)+")})");
  assert.equal(final.units,initial.count);assert.equal(final.props,1);assert.ok(final.stable&&final.newView);await shot('03a-unit-matcher-rebuild');console.log('VOLUME_UNIT_MATCHER_PASS',JSON.stringify(final));
 }

 await evaluate("document.querySelector('#camera-lock-toggle').click()");await until(()=>evaluate("document.querySelector('#camera-lock-toggle').getAttribute('aria-pressed')==='true'"),'fixed camera toggle');
 if(process.env.VOLUME_INPUT_QA==='1'){
  assert.equal(await get('v.terrainScale'),.65);assert.ok(!await evaluate("[...document.querySelectorAll('#graphics-controls button')].some(b=>b.textContent.includes('Рельеф'))"));
  await get("(s.stock.belt=Math.max(1,s.stock.belt),s.select('belt',true),true)");await pointer({x:650,y:440});await until(()=>get('s.ghost?.view?.gpuMesh&&s.ghost.previewDir===s.ghost.dir'),'initial belt ghost mesh');const before=await get('s.ghost.dir');await tap('R');await until(()=>get('s.ghost.dir!=='+before+'&&s.ghost.previewDir===s.ghost.dir&&s.ghost.view.gpuMesh.dir===s.ghost.dir'),'ghost actual geometry rotates');await tap('Escape');
  await evaluate("document.querySelector('#touch-controls-toggle').click()");await until(()=>get('v.touchEnabled'),'touch enabled on desktop');const start=await get('Object.values(s.snapshot.volumeActors)[0].travel');const stick=await evaluate("(()=>{const r=document.querySelector('.volume-touch-stick').getBoundingClientRect();return {x:r.x+r.width*.8,y:r.y+r.height*.5}})()");await pointer(stick,'mousePressed',{button:'left',buttons:1,clickCount:1});await until(()=>get('v.touchMove.x>.3&&Object.values(s.snapshot.volumeActors)[0].travel>'+ (start+4)),'joystick moves real player');await pointer(stick,'mouseReleased',{button:'left',buttons:0,clickCount:1});await until(()=>get('v.touchMove.x===0&&v.touchMove.y===0'),'joystick released');await shot('03-touch-controls');await evaluate("document.querySelector('#touch-controls-toggle').click()");await until(()=>get('!v.touchEnabled'),'touch disabled restores keyboard');console.log('VOLUME_INPUT_PASS');
 }
 if(process.env.VOLUME_MOBILE_QA==='1'){
  await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:3});await call('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});await until(()=>get('v.logicalWidth===844&&v.logicalHeight<=410'),'mobile canvas resized');
  if(!await get('v.touchEnabled'))await evaluate("document.querySelector('#touch-controls-toggle').click()");const start=await get('Object.values(s.snapshot.volumeActors)[0].travel');const stick=await evaluate("(()=>{const r=document.querySelector('.volume-touch-stick').getBoundingClientRect();return {x:r.x+r.width*.8,y:r.y+r.height*.5}})()");await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...stick,id:0}]});await until(()=>get('v.touchMove.x>.3&&Object.values(s.snapshot.volumeActors)[0].travel>'+ (start+4)),'touch joystick moves player');await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await until(()=>get('v.touchMove.x===0&&v.touchMove.y===0'),'touch release stops movement');await shot('04-mobile-landscape');console.log('VOLUME_MOBILE_PASS');
 }
 if(process.env.VOLUME_MECHANISM_QA==='1'||process.env.VOLUME_TURRET_QA==='1'){await get('(s.startWave(),true)');await call('Emulation.setTouchEmulationEnabled',{enabled:false});await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await until(()=>get('v.logicalWidth===1280&&s.units.some(p=>p.kind==="turret"&&p.view?.visible)'), 'turret in desktop viewport');await until(()=>get('v.turretVisuals.size>0&&s.units.some(p=>p.kind==="turret"&&Number.isFinite(p.volumeVisualAngle)&&Number.isFinite(p.volumeVisualShotAt))'), 'real in-game turret visual from authoritative shot',1200);const visual=await get("s.units.filter(p=>p.kind==='turret').map(p=>({aim:p.volumeVisualAngle,shot:p.volumeVisualShotAt}))");assert.ok(visual.some(p=>Number.isFinite(p.aim)&&Number.isFinite(p.shot)));console.log('TURRET_VISUAL_PASS',JSON.stringify(visual));await shot('05-turret-visual');}
 if(process.env.VOLUME_ROTATION_QA==='1'){
  if(process.env.VOLUME_MOBILE_QA==='1'){await call('Emulation.setTouchEmulationEnabled',{enabled:false});await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await until(()=>get('v.logicalWidth===1280'),'desktop viewport restored');if(await get('v.touchEnabled'))await evaluate("document.querySelector('#touch-controls-toggle').click()");}
  const w=createPlanetVolume(7);await get("(s.stock.belt=Math.max(2,s.stock.belt),s.dir=1,s.select('belt',true),true)");const cam=await get('v.camera'),point=projectPlanetPoint(cam,volumeGridGround(w,3088,3024));await pointer(point);await until(()=>get('s.ghost?.previewInDir===0&&s.ghost.previewDir===1&&s.ghost.view.gpuMesh.inDir===0&&v.previewFootprint.length===4'),'curved physical preview with same collision outline');await shot('06-elbow-preview');
  await tap('R');await until(()=>get('s.ghost.previewDir===2&&s.ghost.view.gpuMesh.dir===2'),'R rotates ghost');await tap('R');await until(()=>get('s.ghost.previewDir===3&&s.ghost.previewInDir===0&&s.ghost.view.gpuMesh.inDir===0'),'R bends ghost to opposite elbow');
  await pointer(point,'mousePressed',{button:'left',clickCount:1});await pointer(point,'mouseReleased',{button:'left',clickCount:1});await until(()=>get('s.units.some(p=>p.kind==="belt"&&p.x===3072&&p.y===3008&&p.dir===3&&p.inDir===0)'),'physical elbow placed from preview');await tap('Escape');await pointer(point);await until(()=>get('v.previewFootprint.length===4&&v.hoverUnit?.kind==="belt"'),'hover true collision quadrilateral');await tap('R');await until(()=>get('s.units.some(p=>p.kind==="belt"&&p.x===3072&&p.y===3008&&p.dir===0&&(p.view.volumeDirectBelt?.dir??p.view.gpuMesh.dir)===0)'),'placed belt rotates through server');await shot('07-placed-rotation');
  const machine=await get("(()=>{const p=s.units.find(p=>p.kind==='machine');return {x:p.view.x,y:p.view.y,dir:p.dir}})()");let selected=false;for(const [dx,dy] of [[0,-15],[0,-25],[-8,-15],[8,-15],[0,0]]){await pointer({x:machine.x+dx,y:machine.y+dy});await wait(180);if(await get('v.hoverUnit?.kind==="machine"')){selected=true;break;}}assert.ok(selected,'actual pointed generator mesh');await tap('R');await until(()=>get('s.units.some(p=>p.kind==="machine"&&p.dir!=='+machine.dir+'&&(p.view.volumeRigidPose?.dir??p.view.gpuMesh.bodyDir)===p.dir)'),'placed generator chassis rotates');await shot('08-building-body-turn');console.log('VOLUME_ROTATION_PASS');
 }
 if(process.env.VOLUME_PERSPECTIVE_QA==='1'){
  const pose=()=>get("s.units.filter(p=>p.view?.gpuMesh&&p.view.visible&&p.kind!=='belt').map(p=>({kind:p.kind,pitch:(p.view.volumeRigidPose?.pitch??p.view.gpuMesh.pitch),rotation:p.view.rotation,yaw:p.view.gpuMesh.yaw,texture:p.view.texture.key}))");
  const original=await pose(),start=await get('v.actor.position'),oldCamera=await get('v.camera.target');await shot('09-local-view-before-walk');
  let done=false;for(const k of ['A','S','D','W']){await press(k);for(let i=0;i<30;i++){await wait(100);const position=await get('v.actor.position');if(Math.hypot(...position.map((v,i)=>v-start[i]))>150){done=true;break;}}await press(k,false);if(done)break;}
  assert.ok(done,'ordinary walking changes viewpoint');await until(async()=>{const p=await get('v.camera.target');return Math.hypot(...p.map((v,i)=>v-oldCamera[i]))>100;},'camera follows actual translated player');
  await wait(600);const after=await pose();console.log('PERSPECTIVE_SAMPLE',JSON.stringify({original,after}));assert.ok(after.some(p=>original.some(q=>q.kind===p.kind&&(Math.abs(p.pitch-q.pitch)>.75||Math.abs(p.rotation-q.rotation)>.015))),'same physical structure changes local perspective without Q/E');assert.ok(after.every(p=>original.find(q=>q.kind===p.kind)?.texture===p.texture),'stable shared texture during viewpoint motion');
  await shot('10-local-view-after-walk');const beforeZoom=await pose();for(let i=0;i<4;i++)await pointer({x:640,y:400},'mouseWheel',{deltaX:0,deltaY:240});await wait(700);const zoomed=await pose();
  assert.ok(zoomed.some(p=>beforeZoom.find(q=>q.kind===p.kind))&&zoomed.filter(p=>beforeZoom.find(q=>q.kind===p.kind)).every(p=>beforeZoom.find(q=>q.kind===p.kind).texture===p.texture),'zoom does not swap stable mesh texture');
  await shot('11-local-view-zoomed');console.log('VOLUME_PERSPECTIVE_PASS',JSON.stringify({original,after,zoomed}));
 }
 if(process.env.VOLUME_MESH_DEV_QA==='1'){
  await until(()=>get('s.units.filter(p=>p.kind!=="belt").every(p=>(p.view?.volumeRigidPose||p.view?.gpuMesh?.mechanism)&&(p.view.volumeRigidPose?.mechanismVertices?.length??p.view.gpuMesh.mechanismCount)>0&&(!p.marker||!p.marker.visible))'),'depth-tested animated details, no detached overlays');
  const modelState=()=>get('s.units.filter(p=>p.kind!=="belt").map(p=>({kind:p.kind,visible:p.view.visible&&p.view.alpha>.005,direct:!!p.view.volumeDirectRigid,pitch:(p.view.volumeRigidPose?.pitch??p.view.gpuMesh.pitch),mechanism:(p.view.volumeRigidPose?.mechanismVertices?.length??p.view.gpuMesh.mechanismCount??0),body:(p.view.volumeRigidPose?.model?.vertices?.length??p.view.gpuMesh.model.vertices.length),physical:!!(p.view.volumeRigidPose?.physical??p.view.gpuMesh.physical),overlay:!!p.marker?.visible}))');
  const before=await modelState();console.log('DEV_MESH_BEFORE',JSON.stringify(before));
  await evaluate('document.querySelector("#volume-dev-camera").click()');await until(()=>get('v.devCamera.enabled'),'DEV view enabled for mesh QA');
  // Real free yaw and low viewing angle; repeat four distinct azimuths.
  for(let i=0;i<4;i++){const start={x:640,y:390},end={x:900,y:i===0?235:390};await pointer(start,'mousePressed',{button:'middle',buttons:4,clickCount:1});await pointer(end,'mouseMoved',{buttons:4});await pointer(end,'mouseReleased',{button:'middle',buttons:0,clickCount:1});await wait(400);
   const models=await modelState(),visible=models.filter(p=>p.visible);await shot('dev-mesh-yaw-'+i);console.log('DEV_MESH_ANGLE',i,JSON.stringify(models));
   // Offscreen units need no pose. An alpha-fading unit can temporarily use
   // the original FBO, so compare real body geometry, not an unused FBO key.
   assert.ok(visible.length>0&&visible.every(p=>p.mechanism>0&&!p.overlay&&p.physical&&before.some(q=>q.kind===p.kind&&q.body===p.body)));
   assert.ok(visible.some(p=>p.direct&&p.pitch<30),'actual direct models remain present at grazing angle');
  }
  await evaluate('document.querySelector("#volume-dev-camera").click()');await until(()=>get('!v.devCamera.enabled'),'camera normal reset');
  console.log('VOLUME_MESH_DEV_PASS');
 }
 assert.deepEqual(errors,[]);console.log('BASIC_FACTORY_PASS',JSON.stringify({meshInfo,poses,factory,errors}));}
}}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
