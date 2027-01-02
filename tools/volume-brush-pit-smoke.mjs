import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {projectPlanetPoint,planetScreenRay,planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {createVolumePlayer,volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {vnorm,vscale,vadd,planetSurfaceRadius,volumeDepth,excavateVolume,sampleVolumeDensity,vdot,vsub,vlength,createPlanetVolume,volumeBrushSurfaceRadius} from '../shared/simulation/planet-volume.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {volumeOverheadRock} from '../src/volume-camera-follow.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-brush-pit-'+label),chrome=process.env.CHROME_PATH;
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
 const seed=117167442,match=createMatch(0,seed,{volume:true}),a=addPlayer(match,'local'),world=match.volumeWorld,n=vnorm([-.15,-.06,1]),r=planetSurfaceRadius(world,n),frame=planetTangentBasis(n);
 for(const d of [0,26,48])assert.ok(excavateVolume(world,vscale(n,r-d),38).changed>0);
 const floor=volumeBrushSurfaceRadius(world,n),center=vscale(n,floor),rim=vscale(n,r),rawDepth=r-floor;assert.ok(rawDepth>70);
 let selected;for(const axis of [frame.forward,frame.right,vscale(frame.forward,-1),vscale(frame.right,-1)]){for(const d of [70,85,100,115]){const k=vnorm(vadd(rim,vscale(axis,d))),rr=volumeBrushSurfaceRadius(world,k),p=vscale(k,rr+2);if(!volumeCanOccupy(world,p))continue;const head=vadd(p,vscale(k,16)),hr=raycastVolume(world,head,vnorm(vsub(center,head)),150);if(hr&&vlength(vsub(hr.point,center))<22){selected={p,axis};break;}}if(selected)break;}
 // If the true floor is occluded from the rim, choose a legal near edge;
 // the live tool must be able to paint the visible wall and adjacent floor.
 if(!selected){const k=vnorm(vadd(rim,vscale(frame.right,75)));selected={p:vscale(k,volumeBrushSurfaceRadius(world,k)+2),axis:frame.right};}
 a.volumeActor=createVolumePlayer(world,{position:selected.p});assert.ok(volumeCanOccupy(world,selected.p));a.bag.stone=350; // Explicit isolated terrain-tool fixture; not a campaign grant.
 const raw=serializeVolumeMatch(match);await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('brushFixture')){localStorage.setItem('ashfall.volume.v2.${seed}',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('brushFixture','1');}`});await call('Page.navigate',{url:base+'/?seed='+seed});
 await until(async()=>get('v.renderer.metrics.chunks>=16&&v.session&&s.snapshot?.bag?.stone>=350'),'actual isolated brush fixture',600);await wait(1000);await pointer({x:650,y:250},'mousePressed',{button:'middle',buttons:4,clickCount:1});await pointer({x:650,y:550},'mouseMoved',{button:'middle',buttons:4});await pointer({x:650,y:550},'mouseReleased',{button:'middle',buttons:0,clickCount:1});await until(()=>get('v.camera.pitch>1.43'),'overhead brush view');
 const read=()=>get('({camera:v.camera,p:v.actor.position,plan:v.levelPlan,reason:v.levelGuardCache?.reason,edits:v.world.edits.size,stone:s.snapshot.bag.stone,triangles:v.renderer.metrics.triangles,chunks:v.renderer.metrics.chunks,levelCave:v.levelCave})');
 await shot('01-original-pit');await tap('Y');await until(()=>get('v.levelMode&&!v.levelCave'),'Y surface brush');await pointer({x:640,y:400},'mouseWheel',{deltaX:0,deltaY:240});await wait(600);
 // Pick a legal visible reference near the lip rather than sampling rock
 // from a synthetic screen point or calling the authority directly.
 const cam=(await read()).camera;let ref;
 for(const d of [50,65,80,95]){const p=vscale(vnorm(vadd(rim,vscale(selected.axis,d))),r),q=projectPlanetPoint(cam,p);if(!q)continue;await pointer(q);await wait(260);const now=await read();if(now.plan&&now.reason===null&&vlength(now.plan.hitPoint)>r-20){ref=q;break;}}
 assert.ok(ref,'actual legal reference on rim');await pointer(ref,'mousePressed',{button:'left',buttons:1,clickCount:1});await until(()=>get('v.levelHeld&&v.levelReference'),'reference held');const before=await read();console.log('BRUSH_REF',JSON.stringify({height:before.plan.targetRadius,r,stone:before.stone,position:before.p}));
 let target;for(const d of [0,8,16,24,32,40]){const p=vadd(center,vscale(selected.axis,d)),q=projectPlanetPoint((await read()).camera,p);if(!q)continue;await pointer(q,'mouseMoved',{buttons:1});await wait(600);const now=await read();console.log("BRUSH_TARGET_TRY",JSON.stringify({d,q,point:now.plan?.hitPoint,depth:now.plan?r-vlength(now.plan.hitPoint):null,reason:now.reason}));if(now.plan&&now.reason===null&&vlength(now.plan.hitPoint)<r-15){target=q;break;}}
 assert.ok(target,'actual reachable deep pit target');let frames=[];for(let i=0;i<24;i++){await wait(300);const now=await read();frames.push({edits:now.edits,stone:now.stone,chunks:now.chunks,triangles:now.triangles,reason:now.reason});if(i===7)await shot('02-brush-working');}
 await pointer(target,'mouseReleased',{button:'left',buttons:0,clickCount:1});await get('s.saveProgressAsync()');const save=JSON.parse(await evaluate(`localStorage.getItem('ashfall.volume.v2.${seed}')`)),filledWorld=createPlanetVolume(seed,save.volumeWorld),after=volumeBrushSurfaceRadius(filledWorld,n);console.log('BRUSH_RESULT',JSON.stringify({initialDepth:rawDepth,finalDepth:r-after,before,after,frames,errors}));assert.ok(after-floor>20,'actual Y raised deep pit more than one pulse');assert.ok(frames.every(x=>x.chunks>=before.chunks-1),'no disappearing mesh as brush operates');assert.deepEqual(errors,[]);await shot('03-after-brush');
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
