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
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-star-pit-'+label),chrome=process.env.CHROME_PATH;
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




 const seed=512,baseline=process.env.VOLUME_STAR_ENTRANCE_BASELINE==='1',world=createMatch(0,seed,{volume:true}).volumeWorld,rows=[];
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.navigate',{url:base+'/?seed='+seed+'&fog=off'});await until(()=>get('!!v.session&&!!s.snapshot'),'initial game',400);
 for(const [name,radius] of [['surface',0],['shallow-pit',20],['open-pit-20',24],['open-pit-24',28]]) {
  const m=createMatch(0,seed,{volume:true}),p=addPlayer(m,'local'),n=vnorm([-.11,.07,1]),surface=planetSurfaceRadius(m.volumeWorld,n);
  if(radius)assert.ok(excavateVolume(m.volumeWorld,vscale(n,surface),radius).changed>0);
  const hit=raycastVolume(m.volumeWorld,vscale(n,surface+60),vscale(n,-1),200),position=vadd(hit.point,vscale(n,2));
  assert.ok(volumeCanOccupy(m.volumeWorld,position));p.volumeActor=createVolumePlayer(m.volumeWorld,{position});m.solarClock=21.3/24*1440000;const raw=serializeVolumeMatch(m);
  const inject=await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(location.origin===${JSON.stringify(base)})localStorage.setItem('ashfall.volume.v2.${seed}',${JSON.stringify(JSON.stringify(raw))});`});await call('Page.reload',{ignoreCache:true});await until(async()=>get('v.renderer.metrics.chunks>=24&&v.natureViews.size>20&&Math.hypot(...v.actor.position.map((x,i)=>x-'+JSON.stringify(position)+'[i]))<8'),'real '+name+' fixture',600);await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:inject.identifier});await wait(1800);
  const before=await get('({depth:v.frameDepth,cut:v.camera.cutaway,active:v.renderer.metrics.starShadow.active,receiver:v.phaserStarShadow?.metrics.active,position:v.actor.position,interior:!!v.camera.interior,backdrop:v.renderer.metrics.backdropCut,shadow:v.renderer.metrics.starShadow,star:v.camera.starDirection,nature:[...v.natureViews].filter(p=>p.view?.visible).length,gl:v.renderer.metrics.gl})');assert.equal(before.gl,0);await shot(name+'-normal');
  if(process.env.VOLUME_PIT_ANGLE_QA==='1'){
   for(const [angle,dy] of [['horizon',-170],['overhead',295],['back',-125]]){
    await pointer({x:650,y:420},'mousePressed',{button:'middle',buttons:4,clickCount:1});await pointer({x:650,y:420+dy},'mouseMoved',{button:'middle',buttons:4});await pointer({x:650,y:420+dy},'mouseReleased',{button:'middle',buttons:0,clickCount:1});await wait(1400);const a=await get('({pitch:v.camera.pitch,interior:!!v.camera.interior,active:v.renderer.metrics.starShadow.active,receiver:v.phaserStarShadow?.metrics.active,gl:v.renderer.metrics.gl})');assert.ok(a.active&&a.receiver&&!a.interior&&a.gl===0);await shot(name+'-'+angle);console.log('PIT_LIGHT_ANGLE',JSON.stringify({name,angle,...a}));
   }
  }

  // Use the real geometry and actual star caster vertices with fixed camera
  // and lights to compare the rendered ground, not merely a boolean flag.
  const check=await evaluate(`(async()=>{const s=window.__ashTestGame.scene.getScenes(true)[0],v=s.volumePlanet,c=v.camera,casters=v.renderer.shadowGeometry?.casters??null,position=[...v.actor.position],des=v.caveBillboards??[],field=v.surfaceLightField??null;s.scene.pause();const render=enabled=>{v.renderer.render({...c,starShadows:enabled},position,[],des,field,[],null,[],casters);return v.canvas.toDataURL();};const a=render(true),b=render(false);const read=async s=>{const i=new Image();i.src=s;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);return x.getImageData(0,0,c.width,c.height).data};const x=await read(a),y=await read(b);let dark=0,light=0;for(let i=0;i<x.length;i+=4){const d=(y[i]+y[i+1]+y[i+2])-(x[i]+x[i+1]+x[i+2]);if(d>12)dark++;if(d<-12)light++;}return {dark,light};})()`);
  const row={name,...before,...check};rows.push(row);console.log('STAR_PIT',JSON.stringify(row));if(!baseline){assert.ok(row.active&&row.receiver,'same real shadow map remains available');assert.ok(row.dark>40,'visible world terrain receives real stellar shadows');assert.equal(row.interior,false);assert.ok(await evaluate('!document.querySelector("#volume-cave-camera-toggle")&&!document.querySelector("#volume-stable-cave-camera")&&document.querySelector("#volume-cave-section-dev")?.textContent.includes("DEV")'));}
 }
 assert.deepEqual(errors,[]);console.log('STAR_PIT_PASS',JSON.stringify(rows));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
