import {caveDecorPhysicalVisible} from '../src/volume-cave-decor-visibility.js';
import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {projectPlanetPoint,makePlanetCamera,planetTangentBasis,planetScreenRay} from '../shared/simulation/planet-camera.js';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {createVolumePlayer,volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {vnorm,vscale,vadd,planetSurfaceRadius,volumeDepth,excavateVolume,sampleVolumeDensity,terraformVolumeSurface,vsub,vdot,vlength} from '../shared/simulation/planet-volume.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {volumeOverheadRock} from '../src/volume-camera-follow.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-cave-decor-wall-'+label),chrome=process.env.CHROME_PATH;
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
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));return r.data;};
 const state=()=>get("({position:v.actor.position,frame:v.actor.frame,depth:v.world.radius-Math.hypot(...v.actor.position),yaw:v.yaw,camera:v.camera,travel:v.actor.travel,edits:v.world.edits.size,phase:s.snapshot?.phase,core:s.snapshot?.coreHealth,health:v.actor.health,units:s.units.map(p=>({kind:p.kind,x:p.x,y:p.y,powered:p.powered})),metrics:v.renderer.metrics,mode:s.volumeMode,status:document.querySelector('#game-status').textContent})");
 const until=async(fn,label,max=400)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const press=async(code,down=true)=>call('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code:code.length===1?'Key'+code:code,key:code.length===1?code.toLowerCase():code,windowsVirtualKeyCode:code.length===1?code.charCodeAt(0):code==='Escape'?27:0});
 const tap=async(code)=>{await press(code);await wait(150);await press(code,false);await wait(130);};
 const pointer=async(p,type='mouseMoved',extra={})=>call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...extra});




 const exterior=process.env.VOLUME_DECOR_EXTERIOR==='1',seed=117167442,match=createMatch(0,seed,{volume:true}),player=addPlayer(match,'local'),world=match.volumeWorld,n=vnorm([.18,.07,1]),position=exterior?vscale(n,planetSurfaceRadius(world,n)+3):[578.5686358361851,209.71534359738536,2886.8747481405444];assert.ok(volumeCanOccupy(world,position)&&(exterior?volumeOverheadRock(world,position)<.05:volumeOverheadRock(world,position)>.8));player.volumeActor=createVolumePlayer(world,{position});const raw=serializeVolumeMatch(match);
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('decorWallFixture')){localStorage.setItem('ashfall.volume.v2.${seed}',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('decorWallFixture','1');}`});await call('Page.navigate',{url:base+'/?seed='+seed+'&fog=off'});
 const read=()=>get('({position:v.actor.position,camera:v.camera,metrics:v.caveDecorMetrics,decor:v.caveBillboards?.map(p=>({id:p.id,type:p.type,point:p.point,normal:p.normal,opacity:p.opacity})),gl:v.renderer.metrics.gl,chunks:v.renderer.metrics.chunks})');
 await until(async()=>{const r=await read();return r?.camera&&Boolean(r.camera.interior)!==exterior&&r.chunks>=16&&(exterior?r.metrics?.prepared>0:r.decor?.some(x=>x.type==='fungi'||x.type==='fan'))&&r;},'actual cave decor loaded',600);await wait(900);const baseline=process.env.VOLUME_DECOR_WALL_BASELINE==='1',rows=[];
 if(exterior){await pointer({x:650,y:400},'mousePressed',{button:'middle',buttons:4,clickCount:1});await pointer({x:650,y:210},'mouseMoved',{button:'middle',buttons:4});await pointer({x:650,y:210},'mouseReleased',{button:'middle',buttons:0,clickCount:1});await wait(1300);}
 // Actual middle-mouse turns, the hidden candidate is naturally generated.
 for(let turn=0;turn<8;turn++){
  if(turn){await pointer({x:650,y:400},'mousePressed',{button:'middle',buttons:4,clickCount:1});await pointer({x:519,y:400},'mouseMoved',{button:'middle',buttons:4});await pointer({x:519,y:400},'mouseReleased',{button:'middle',buttons:0,clickCount:1});await wait(1100);}
  const r=await read(),shown=r.decor.filter(p=>p.opacity>.1),hidden=shown.filter(p=>!caveDecorPhysicalVisible(world,r.camera,p)),visible=shown.length-hidden.length;rows.push({turn,yaw:r.camera.yaw,visible,hidden:hidden.map(p=>({id:p.id,type:p.type})),rejected:r.metrics.rejectedByRock??0});console.log('CAVE_DECOR_WALL',JSON.stringify(rows.at(-1)));assert.equal(r.gl,0);
  if(!baseline){assert.ok(hidden.length===0,'no fully rock-occluded physical body submitted');}
  if(turn===1||turn===7)await shot('angle-'+turn);
 }
 if(!exterior)assert.ok(rows.some(x=>x.visible>0),'existing real visible plants and scree remain');assert.ok(baseline?rows.some(x=>x.hidden.length):rows.some(x=>x.rejected>0),'real independent wall tested');assert.deepEqual(errors,[]);console.log('CAVE_DECOR_WALL_PASS',JSON.stringify(rows));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
