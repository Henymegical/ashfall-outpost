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
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-distant-pit-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'exostratum-volume-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png'};
const server=createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://localhost').pathname,f=resolve(root,'.'+decodeURIComponent(path==='/'?'/index.html':path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}let data=await readFile(f);
 if(/[/\\]assets[/\\]index-[^/\\]+\.js$/.test(f))data=Buffer.from(data.toString('utf8').replace('gl_FragColor=vec4(floor(clamp(color,0.0,1.0)*96.0)/96.0,1.0);','gl_FragColor=vec4(uMode>.5?.35:.10,depth>34.?0.10:0.90,depth>34.?0.90:0.10,1.0);').replace(/new ([\w$]+)\.Game\(\{type:\1\.AUTO,parent:"game"/,'window.__ashTestGame=new $1.Game({type:$1.AUTO,parent:"game"'));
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




 const seed=512,m=createMatch(0,seed,{volume:true}),p=addPlayer(m,'local'),n=vnorm([-.11,.07,1]),surface=planetSurfaceRadius(m.volumeWorld,n),frame=planetTangentBasis(vscale(n,surface)),world=m.volumeWorld;
 const forward=vadd(vscale(frame.forward,Math.cos(-Math.PI/6)),vscale(frame.right,Math.sin(-Math.PI/6))),pitNormal=vnorm(vadd(vscale(n,surface),vscale(forward,560))),pitSurface=planetSurfaceRadius(world,pitNormal);
 for(const d of [0,20,36])assert.ok(excavateVolume(world,vscale(pitNormal,pitSurface-d),38).changed>0);
 const hit=raycastVolume(world,vscale(n,surface+60),vscale(n,-1),250),position=vadd(hit.point,vscale(n,2));
 assert.ok(volumeCanOccupy(world,position));p.volumeActor=createVolumePlayer(world,{position});m.solarClock=0;const raw=serializeVolumeMatch(m);
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(location.origin===${JSON.stringify(base)})localStorage.setItem('ashfall.volume.v2.${seed}',${JSON.stringify(JSON.stringify(raw))});`});
 await call('Page.navigate',{url:base+'/?seed='+seed+'&fog=off'});await until(()=>get('!!v.session&&!!s.snapshot&&v.renderer.metrics.chunks>=16'),'initial actual world',600);
 for(let i=0;i<3;i++){await call('Input.dispatchMouseEvent',{type:'mouseWheel',x:650,y:390,deltaX:0,deltaY:110});await wait(250);}
 await wait(1200);
 const read=()=>get('({position:[...v.actor.position],camera:v.camera,depth:v.frameDepth,gl:v.renderer.metrics.gl,chunks:v.renderer.metrics.chunks,editedVisible:v.renderer.metrics.editedVisible??0,editedReady:v.renderer.metrics.editedVisibleReady??0,health:v.actor.health})');
 async function check(name){const r=await read(),c=r.camera,q=projectPlanetPoint(c,vscale(pitNormal,pitSurface));assert.ok(q&&q.x>60&&q.x<c.width-60&&q.y>60&&q.y<c.height-60,'distant excavation is on screen');const samples=[];for(let y=Math.max(0,Math.floor(q.y-95));y<Math.min(c.height,q.y+95);y+=2)for(let x=Math.max(0,Math.floor(q.x-95));x<Math.min(c.width,q.x+95);x+=2){const ray=planetScreenRay(c,x,y),near=vadd(ray.origin,vscale(ray.direction,c.near/Math.max(.001,vdot(ray.direction,c.view)))),hit=raycastVolume(world,near,ray.direction,1800);if(hit&&vlength(vsub(hit.point,vscale(pitNormal,pitSurface)))<100&&volumeDepth(world,hit.point)>15)samples.push([x,y]);}
 const pixels=await evaluate(`(()=>{const v=window.__ashTestGame.scene.getScenes(true)[0].volumePlanet,c=v.canvas,gl=c.getContext('webgl'),w=c.width,h=c.height,a=new Uint8Array(w*h*4);v.renderer.render({...v.camera,starShadows:false},v.actor.position,[],[],null,[],null,[],null);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,a);const rgb=[];for(const [x,y] of ${JSON.stringify(samples)}){const j=((h-1-Math.floor(y*h/800))*w+Math.floor(x*w/1280))*4;rgb.push([a[j],a[j+1],a[j+2]]);}return {rgb,image:c.toDataURL()};})()`);
 const near=pixels.rgb.filter(([red,g,b])=>red<60&&(g>180||b>180)).length,far=pixels.rgb.filter(([red,g,b])=>red>=65&&g>180).length,row={name,distance:vlength(vsub(r.position,vscale(pitNormal,pitSurface))),camera:q,expected:samples.length,actualNear:near,coarsePlug:far,editedVisible:r.editedVisible,editedReady:r.editedReady,gl:r.gl};console.log('DISTANT_PIT',JSON.stringify(row));await writeFile(join(out,name+'.png'),Buffer.from(pixels.image.split(',')[1],'base64'));return row;}
 const rows=[];rows.push(await check('initial'));await wait(3000);rows.push(await check('settled'));if(process.env.VOLUME_DISTANT_EXPECT==='1'){assert.ok(rows[1].editedVisible>0&&rows[1].editedReady===rows[1].editedVisible,'visible altered surface loaded before approach');assert.ok(rows[1].expected>20&&rows[1].actualNear/rows[1].expected>.9,'distant physical pit retained without filling coarse plug');}
 assert.deepEqual(errors,[]);await writeFile(join(out,'distant.json'),JSON.stringify(rows));console.log('DISTANT_PIT_PASS',JSON.stringify(rows));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
