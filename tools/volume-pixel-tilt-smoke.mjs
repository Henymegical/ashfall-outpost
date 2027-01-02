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
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-pixel-tilt-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'exostratum-volume-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png'};
const server=createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://localhost').pathname,f=resolve(root,'.'+decodeURIComponent(path==='/'?'/index.html':path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}let data=await readFile(f);
 if(/[/\\]assets[/\\]index-[^/\\]+\.js$/.test(f))data=Buffer.from((process.env.VOLUME_SHELL_DIAGNOSTIC==='1'?data.toString('utf8').replace('gl_FragColor=vec4(floor(clamp(color,0.0,1.0)*96.0)/96.0,1.0);','gl_FragColor=vec4(uMode>.5?.20:.10,depth>34.?0.10:0.90,depth>34.?0.90:0.10,1.);'):data.toString('utf8')).replace(/new ([\w$]+)\.Game\(\{type:\1\.AUTO,parent:"game"/,'window.__ashTestGame=new $1.Game({type:$1.AUTO,parent:"game"'));
 res.setHeader('content-type',mime[extname(f)]||'application/octet-stream');res.end(data);
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const reserve=createServer();await new Promise(r=>reserve.listen(0,'127.0.0.1',r));const debugPort=reserve.address().port;await new Promise(r=>reserve.close(r));
const browser=spawn(chrome,['--headless=new',...(process.env.VOLUME_GPU_QA==='1'&&process.platform==='win32'?['--enable-gpu','--use-angle=d3d11']:[]),'--remote-debugging-port='+debugPort,'--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,'--window-size=1920,800','about:blank'],{stdio:'ignore',windowsHide:true});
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




 const seed=117167442,match=createMatch(0,seed,{volume:true}),player=addPlayer(match,'local'),world=match.volumeWorld,n=vnorm([-.05441568665687031,-.007403378811091902,.9984909228570086]),r=planetSurfaceRadius(world,n);assert.ok(excavateVolume(world,vscale(n,r-5),28).changed>0);const h=raycastVolume(world,vscale(n,r+60),vscale(n,-1),140),position=vadd(h.point,vscale(n,2)),frame=planetTangentBasis(position);assert.ok(volumeCanOccupy(world,position));player.volumeActor=createVolumePlayer(world,{position});match.solarClock=1.5/24*1440000;const raw=serializeVolumeMatch(match);
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1920,height:800,deviceScaleFactor:1,mobile:false});await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('tiltFixture')){localStorage.setItem('ashfall.volume.v2.${seed}',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('tiltFixture','1');}`});await call('Page.navigate',{url:base+'/?seed='+seed+'&fog=off'});
 const read=()=>get('({camera:v.camera,p:v.actor.position,zoom:v.visualZoom,dist:v.distance,pitchOffset:v.devCamera.pitchOffset,targetPitch:v.devCamera.targetPitch,gl:v.renderer.metrics.gl,chunks:v.renderer.metrics.chunks})');await until(async()=>{const p=await read();return p&&p.chunks>=16&&p;},'actual shallow pit camera');
 for(let i=0;i<10;i++){await pointer({x:950,y:400},'mouseWheel',{deltaX:0,deltaY:120});await wait(100);}await until(()=>get('v.distance===1150&&v.visualZoom<.51'),'zoomed out');
 await pointer({x:900,y:420},'mousePressed',{button:'middle',buttons:4,clickCount:1});await pointer({x:944,y:360},'mouseMoved',{button:'middle',buttons:4});await wait(1000);let rows=[];const landmarks=[];for(let x=-1000;x<=1000;x+=140)for(let y=-1000;y<=1000;y+=140){const k=vnorm(vadd(position,vadd(vscale(frame.right,x),vscale(frame.forward,y))));landmarks.push(vscale(k,planetSurfaceRadius(world,k)+20));}
 for(let i=0;i<76;i++){await pointer({x:944,y:360-i},'mouseMoved',{button:'middle',buttons:4});await until(()=>get('Math.abs(v.devCamera.pitchOffset-v.devCamera.targetPitch)<.0008'),'one pixel settles',100);const p=await read();assert.equal(p.gl,0);rows.push(p);if(i===28||i===29||i===40)await shot('pixel-'+i);}
 await pointer({x:944,y:285},'mouseReleased',{button:'middle',buttons:0,clickCount:1});let maxLens=0,maxEye=0,maxJump=0;for(let i=1;i<rows.length;i++){const a=rows[i-1].camera,b=rows[i].camera;maxLens=Math.max(maxLens,Math.abs(a.perspective-b.perspective));maxEye=Math.max(maxEye,vlength(vsub(a.eye,b.eye)));for(const l of landmarks){const u=projectPlanetPoint(a,l),v=projectPlanetPoint(b,l);if(u&&v&&[u,v].every(q=>q.x>0&&q.x<1920&&q.y>0&&q.y<800))maxJump=Math.max(maxJump,Math.hypot(u.x-v.x,u.y-v.y));}}console.log('PIXEL_TILT_RESULT',JSON.stringify({samples:rows.length,maxLens,maxEye,maxJump,depth:volumeDepth(world,position),errors}));await writeFile(join(out,'samples.json'),JSON.stringify(rows));assert.deepEqual(errors,[]);if(process.env.VOLUME_TILT_BASELINE!=='1'){assert.ok(maxLens<.025,'continuous exterior perspective from one-pixel drag');assert.ok(maxEye<8,'no camera eye snap');assert.ok(maxJump<35,'no large scene jump');}
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
