import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {projectPlanetPoint,planetScreenRay} from '../shared/simulation/planet-camera.js';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {createVolumePlayer,volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {vnorm,vscale,vadd,planetSurfaceRadius,volumeDepth,excavateVolume,sampleVolumeDensity,vdot} from '../shared/simulation/planet-volume.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {volumeOverheadRock} from '../src/volume-camera-follow.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-owner-pits-'+label),chrome=process.env.CHROME_PATH;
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
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return "+expression+"})()");
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 const state=()=>get("({position:v.actor.position,frame:v.actor.frame,depth:v.world.radius-Math.hypot(...v.actor.position),yaw:v.yaw,camera:v.camera,travel:v.actor.travel,edits:v.world.edits.size,phase:s.snapshot?.phase,core:s.snapshot?.coreHealth,health:v.actor.health,units:s.units.map(p=>({kind:p.kind,x:p.x,y:p.y,powered:p.powered})),metrics:v.renderer.metrics,mode:s.volumeMode,status:document.querySelector('#game-status').textContent})");
 const until=async(fn,label,max=400)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const press=async(code,down=true)=>call('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code:code.length===1?'Key'+code:code,key:code.length===1?code.toLowerCase():code,windowsVirtualKeyCode:code.length===1?code.charCodeAt(0):code==='Escape'?27:0});
 const tap=async(code)=>{await press(code);await press(code,false);await wait(130);};
 const pointer=async(p,type='mouseMoved',extra={})=>call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...extra});


 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 const seed=117167442,baseline=process.env.VOLUME_OWNER_BASELINE==='1',samples=[];
 const fixture=(kind)=>{const match=createMatch(0,seed,{volume:true}),player=addPlayer(match,'local'),world=match.volumeWorld;let position;
  if(kind==='cave'){const center=world.mouth.tunnel[3],n=vnorm(center),h=raycastVolume(world,center,vscale(n,-1),190);assert.ok(h);position=vadd(h.point,vscale(n,2));}
  else{const [normal,levels,r]=kind==='shallow'?[vnorm([-.11,.07,1]),[6],42]:kind==='deep'?[vnorm([-.15,-.06,1]),[0,26,48],38]:[vnorm([-.11,.07,1]),[],38],surface=planetSurfaceRadius(world,normal);for(const d of levels)assert.ok(excavateVolume(world,vscale(normal,surface-d),r).changed>0);const h=raycastVolume(world,vscale(normal,surface+60),vscale(normal,-1),250);assert.ok(h);position=vadd(h.point,vscale(normal,2));}
  assert.ok(volumeCanOccupy(world,position));player.volumeActor=createVolumePlayer(world,{position});player.health=100;match.solarClock=21.3/24*1440000;const actual={depth:volumeDepth(world,position),roof:volumeOverheadRock(world,position),edits:world.edits.size};return {raw:serializeVolumeMatch(match),actual,world};};
 const checkExterior=(world,r,row)=>{if(process.env.VOLUME_SAFE_EXTERIOR_QA==='1'&&!r.interior){const c=r.camera;row.near=c.near;row.exteriorClear=c.exteriorClear;row.eyeDensity=sampleVolumeDensity(world,c.eye);let nearDensity=-Infinity;for(const x of [0,c.width/2,c.width])for(const y of [0,c.height/2,c.height]){const ray=planetScreenRay(c,x,y),p=vadd(ray.origin,vscale(ray.direction,c.near/Math.max(.001,vdot(ray.direction,c.view))));nearDensity=Math.max(nearDensity,sampleVolumeDensity(world,p));}row.nearDensity=nearDensity;assert.ok(c.near>0&&c.exteriorClear&&row.eyeDensity<0&&nearDensity<0,'real eye and nine near-plane samples are in air');}};
 const read=()=>get('({seed:v.world.seed,position:v.renderPosition??v.actor.position,depth:v.frameDepth,cut:v.camera?.cutaway,interior:!!v.camera?.interior,blend:v.interiorBlend,scale:(s.player.volumePhysicalScale??s.player.scaleX),zoom:v.visualZoom,camera:v.camera,chunks:v.renderer.metrics.chunks,backdrop:v.renderer.metrics.backdropCut??v.renderer.surfaceDepthGeometry?.cut,gl:v.renderer.metrics.gl,health:v.actor.health,edits:v.world.edits.size,pitchDiff:Math.abs(v.devCamera.pitchOffset-v.devCamera.targetPitch)})');
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.navigate',{url:base+'/?seed='+seed});await until(()=>get('!!v.session&&!!s.snapshot'),'initial isolated seed',400);
 for(const kind of ['surface','shallow','deep','cave']){
  const {raw,actual,world}=fixture(kind);const inject=await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(location.origin===${JSON.stringify(base)}){localStorage.setItem('ashfall.volume.v2.${seed}',${JSON.stringify(JSON.stringify(raw))});localStorage.setItem('ashfall.lastSeed',${JSON.stringify(String(seed))});}`});await call('Page.reload',{ignoreCache:true});
  await until(async()=>{const r=await read();return r&&r.seed===seed&&r.chunks>=16&&r.edits===actual.edits&&Math.abs(r.depth-actual.depth)<8&&r;},'actual '+kind+' physical fixture',600);await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:inject.identifier});await wait(2500);
  if(process.env.VOLUME_PIT_WALK_QA==='1'&&(kind==='shallow'||kind==='deep')){
   await evaluate(`(()=>{const s=window.__ashTestGame.scene.getScenes(true)[0],v=s.volumePlanet;window.__pitFrames=[];window.__pitStop=false;function frame(t){if(window.__pitStop)return;const c=v.camera;if(c)window.__pitFrames.push({t,p:[...v.actor.position],eye:[...c.eye],view:[...c.view],pitch:c.pitch,distance:c.distance,interior:!!c.interior,blend:v.interiorBlend??0,scale:v.avatarScale,cut:v.cutaway});requestAnimationFrame(frame);}requestAnimationFrame(frame);})()`);
   for(const k of ['W','S','A','D','W','S']){await press(k);await wait(550);await press(k,false);await wait(220);}
   const frames=await evaluate('window.__pitStop=true;window.__pitFrames'),movement=frames.slice(1).reduce((a,c,i)=>a+Math.hypot(...c.p.map((n,j)=>n-frames[i].p[j])),0),switches=frames.slice(1).filter((c,i)=>c.interior!==frames[i].interior).length,jumps=frames.slice(1).map((c,i)=>Math.acos(Math.max(-1,Math.min(1,c.view.reduce((s,n,j)=>s+n*frames[i].view[j],0))))*180/Math.PI);console.log('PIT_WALK',JSON.stringify({kind,frames:frames.length,movement,switches,maxViewJump:Math.max(...jumps),interior:frames.filter(f=>f.interior).length}));await writeFile(join(out,kind+'-walk.json'),JSON.stringify(frames));await shot(kind+'-walk');
   assert.ok(frames.length>30&&movement>15,'actual character walking');assert.ok(switches<=1,'no repeated exterior/cave camera toggling');assert.ok(Math.max(...jumps)<30,'no instantaneous huge view jumps');
   // Reposition to original isolated test fixture for static angle comparisons.
   const restore=await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(location.origin===${JSON.stringify(base)})localStorage.setItem('ashfall.volume.v2.${seed}',${JSON.stringify(JSON.stringify(raw))});`});await call('Page.reload',{ignoreCache:true});await until(async()=>{const p=await read();return p&&p.seed===seed&&p.chunks>=16&&Math.abs(p.depth-actual.depth)<8;},'restored isolated pit fixture',600);await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:restore.identifier});await wait(1800);
  }
  for(const [angle,dy] of [['normal',0],['lower',-195],['upper',310]]){
   if(dy){await pointer({x:650,y:420},'mousePressed',{button:'middle',buttons:4,clickCount:1});await pointer({x:650,y:420+dy},'mouseMoved',{button:'middle',buttons:4});await pointer({x:650,y:420+dy},'mouseReleased',{button:'middle',buttons:0,clickCount:1});await wait(1600);}
   const r=await read(),q=projectPlanetPoint(r.camera,r.position);const row={kind,angle,depth:r.depth,roof:actual.roof,cut:r.cut,interior:r.interior,blend:r.blend,scale:r.scale,projection:q?.scale,zoom:r.zoom,backdrop:r.backdrop,gl:r.gl,health:r.health};checkExterior(world,r,row);samples.push(row);console.log('PIT_SAMPLE',JSON.stringify(row));await shot(kind+'-'+angle);
   if(!baseline){assert.equal(r.gl,0);assert.ok(q&&Math.abs(r.scale-q.scale)<.00001,'avatar uses actual world projection instead of its own resize');if(kind==='shallow'||kind==='deep'){assert.equal(r.interior,false,'open pit must never enter underground camera');assert.ok(r.cut<.04,'open pit must not cut roof');assert.ok(r.backdrop>70,'coarse globe covered by proven real near geometry');}}
  }
  if(kind==='shallow'||kind==='deep'){
   const before=await read();for(let i=0;i<4;i++){await call('Input.dispatchMouseEvent',{type:'mouseWheel',x:650,y:390,deltaX:0,deltaY:-110});await wait(250);}await wait(1200);const r=await read(),q=projectPlanetPoint(r.camera,r.position);const row={kind,angle:'zoom',depth:r.depth,roof:actual.roof,cut:r.cut,interior:r.interior,blend:r.blend,scale:r.scale,projection:q?.scale,zoom:r.zoom,backdrop:r.backdrop,gl:r.gl,health:r.health};checkExterior(world,r,row);samples.push(row);console.log('PIT_SAMPLE',JSON.stringify(row));await shot(kind+'-zoom');if(!baseline){assert.ok(r.zoom>before.zoom*1.2,'actual user zoom changes both world and character');assert.ok(q&&Math.abs(q.scale-r.scale)<.00001);}
  }
 }
 const sizes=samples.filter(x=>x.projection!=null).map(x=>x.scale/x.zoom),range=Math.max(...sizes)/Math.min(...sizes);console.log('OWNER_PIT_RESULT',JSON.stringify({baseline,range,samples,errors}));if(!baseline){assert.ok(range<1.035,'constant world scale at constant zoom across surface, pits and cave');assert.equal(samples.filter(x=>x.kind==='cave').some(x=>x.interior),true);assert.deepEqual(errors,[]);}
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
