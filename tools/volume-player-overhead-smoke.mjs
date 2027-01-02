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
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-player-overhead-'+label),chrome=process.env.CHROME_PATH;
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



 const seed=117167442,match=createMatch(0,seed,{volume:true}),player=addPlayer(match,'local'),world=match.volumeWorld,pit=process.env.VOLUME_OVERHEAD_PIT==='1',n=vnorm(pit?[0,180,3072]:[-.11,.07,1]),excavated=pit?excavateVolume(world,vscale(n,planetSurfaceRadius(world,n)),28):null,h=raycastVolume(world,vscale(n,planetSurfaceRadius(world,n)+60),vscale(n,-1),140),position=vadd(h.point,vscale(n,2)),frame=planetTangentBasis(position);
 const baseCam=makePlanetCamera(position,frame,{yaw:-Math.PI/6,pitch:Math.PI*17/36,distance:580,perspective:.16}),along=vnorm(vsub(baseCam.up,vscale(n,vdot(baseCam.up,n)))),rn=vnorm(vadd(position,vscale(along,34))),ground=vscale(rn,planetSurfaceRadius(world,rn));let changed=0;for(let i=0;i<(pit?0:4);i++){const f=terraformVolumeSurface(world,ground,vlength(ground)+20,26,100000,{regolith:true});changed+=f.changed;if(!f.changed)break;}if(pit)changed=excavated.changed;assert.ok(changed>0&&volumeCanOccupy(world,position));player.volumeActor=createVolumePlayer(world,{position,forward:frame.forward});const raw=serializeVolumeMatch(match);
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('overheadFixture')){localStorage.setItem('ashfall.volume.v2.${seed}',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('overheadFixture','1');}`});await call('Page.navigate',{url:base+'/?seed='+seed+'&fog=off'});
 const read=()=>get('({position:[...v.actor.position],render:v.renderPosition??v.actor.position,camera:v.camera,depth:v.surfaceDepthMetrics,scale:s.player.volumePhysicalScale??s.player.scaleX,visible:s.player.visible,bound:s.player.volumeSurfaceDepthBound,gl:s.game.renderer.gl.getError(),chunks:v.renderer.metrics.chunks})');
 await until(async()=>{const r=await read();return r&&r.depth?.active&&r.bound&&r.chunks>=16&&r;},'real local actor uses physical terrain depth',500);await pointer({x:650,y:250},'mousePressed',{button:'middle',buttons:4,clickCount:1});await pointer({x:650,y:550},'mouseMoved',{button:'middle',buttons:4});await pointer({x:650,y:550},'mouseReleased',{button:'middle',buttons:0,clickCount:1});await until(async()=>{const r=await read();return r?.camera.pitch>1.43&&r;},'actual overhead camera',400);await wait(700);
 const r=await read(),q=projectPlanetPoint(r.camera,r.render);assert.equal(r.gl,0);assert.ok(r.visible&&q);await evaluate("(()=>{const s=window.__ashTestGame.scene.getScenes(true)[0];window.__p=s.player;window.__depth=s.player.volumeSurfaceDepthInput;s.scene.pause();})()");await wait(350);const on=await shot('01-overhead-depth-on');await evaluate('window.__p.volumeSurfaceDepthInput=null;true');await wait(350);const off=await shot('02-overhead-depth-off');await evaluate('window.__p.volumeSurfaceDepthInput=window.__depth;window.__p.setVisible(false);true');await wait(350);const hidden=await shot('03-overhead-hidden');
 const data=await evaluate(`(async()=>{const read=async s=>{const i=new Image();i.src='data:image/png;base64,'+s;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);return x.getImageData(0,0,c.width,c.height).data};const a=await read('${on}'),b=await read('${off}'),c=await read('${hidden}'),t=${JSON.stringify(q)},r=Math.ceil(35*t.scale),diff=(f,g,i)=>Math.abs(f[i]-g[i])+Math.abs(f[i+1]-g[i+1])+Math.abs(f[i+2]-g[i+2]);let shown=0,visible=0,upper=0,upperVisible=0;for(let y=Math.max(0,Math.floor(t.y-2*r));y<Math.min(800,Math.ceil(t.y+r));y++)for(let x=Math.max(0,Math.floor(t.x-r));x<Math.min(1280,Math.ceil(t.x+r));x++){const i=(y*1280+x)*4;if(diff(b,c,i)>25){shown++;const top=y<t.y-12*t.scale;if(top)upper++;if(diff(a,c,i)>25){visible++;if(top)upperVisible++;}}}return {shown,visible,upper,upperVisible};})()`);
 console.log('PLAYER_OVERHEAD',JSON.stringify({changed,point:r.position,pitch:r.camera.pitch,scale:r.scale,...data}));assert.ok(data.shown>100&&data.upper>50);if(process.env.VOLUME_OVERHEAD_BASELINE!=='1'){assert.ok(data.upperVisible/data.upper>.72,'overhead real capsule upper body stays visible on its own slope');assert.ok(data.visible/data.shown>.65);}assert.deepEqual(errors,[]);
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
