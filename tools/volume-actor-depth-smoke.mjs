import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {vadd,vscale,vnorm,vsub,vdot,vlength,terraformVolumeSurface,planetSurfaceRadius} from '../shared/simulation/planet-volume.js';
import {volumeUnitCenter} from '../shared/simulation/volume-grid.js';
import {projectPlanetPoint,makePlanetCamera,planetScreenRay} from '../shared/simulation/planet-camera.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {surfaceProfile} from '../shared/simulation/surface-ecology.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'ore',out=resolve('.dot-reports/volume-actor-depth-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'ashfall-volume-fog-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png'};
const server=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://localhost').pathname,f=resolve(root,'.'+decodeURIComponent(path==='/'?'/index.html':path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}let data=await readFile(f);if(/[/\\]assets[/\\]index-[^/\\]+\.js$/.test(f))data=Buffer.from(data.toString('utf8').replace(/new ([\w$]+)\.Game\(\{type:\1\.AUTO,parent:"game"/,'window.__ashTestGame=new $1.Game({type:$1.AUTO,parent:"game"'));res.setHeader('content-type',mime[extname(f)]||'application/octet-stream');res.end(data);}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const reserve=createServer();await new Promise(r=>reserve.listen(0,'127.0.0.1',r));const debugPort=reserve.address().port;await new Promise(r=>reserve.close(r));
const browser=spawn(chrome,['--headless=new','--remote-debugging-port='+debugPort,'--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{stdio:['ignore','ignore','pipe'],windowsHide:true});
browser.stderr.on('data',d=>{const s=String(d);if(/DevTools listening|FATAL|error while loading/i.test(s))console.log('CHROME',s.slice(0,400));});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let socket;
try{
 let port;for(let i=0;i<200;i++){try{const r=await fetch('http://127.0.0.1:'+debugPort+'/json/version');if(r.ok){port=debugPort;break;}}catch(e){if(i===0||i===199)console.log('CDP_WAIT',e.cause?.code??e.message);}await wait(250);}assert.ok(port);
 const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});let id=0;const pending=new Map(),errors=[];
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);console.log('JSERROR',errors.at(-1));}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},60000).unref();});
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const until=async(fn,label,max=200)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));return r.data;};

 const match=createMatch(0,7,{volume:true}),player=addPlayer(match,'local'),world=match.volumeWorld,actor=player.volumeActor;
 const basepoint=volumeUnitCenter(world,{x:3328,y:3168,w:32,h:32},{accurate:true}),point=vadd(basepoint,vscale(vnorm(basepoint),2.3));
 const camera=makePlanetCamera(actor.position,actor.frame,{yaw:Math.PI/3,pitch:Math.PI/4,distance:580,perspective:.16,zoom:1,width:1280,height:800});
 const projected=projectPlanetPoint(camera,point),ray=planetScreenRay(camera,projected.x,projected.y),up=vnorm(point),along=vnorm(vsub(ray.direction,vscale(up,vdot(ray.direction,up)))),n=vnorm(vsub(point,vscale(along,36))),center=vscale(n,planetSurfaceRadius(world,n));
 let changed=0;for(let i=0;i<4;i++){const f=terraformVolumeSurface(world,center,vlength(center)+57,24,100000,{regolith:true});console.log('RIDGE_STEP',i,f.changed,f.error);assert.ok(!f.error||f.error==='already-level');changed+=f.changed;if(!f.changed)break;}assert.ok(changed>0);
 assert.ok(volumeCanOccupy(world,point));
 const hit=raycastVolume(world,ray.origin,ray.direction,1800);assert.ok(hit&&vlength(vsub(hit.point,point))>35);
 const raw=serializeVolumeMatch(match),profile=surfaceProfile('roottrap'),qaId='qa-saved-roottrap';
 raw.combat.enemies.push({awake:true,id:qaId,kind:'roottrap',cave:false,raid:false,position:point,home:point,health:profile.health,maxHp:profile.health,direction:[1,0,0],walkPhase:0});
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('actorDepthFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('actorDepthFixture','1');}`});await call('Page.navigate',{url:base+'/?world=volume&cameraLegacy=1&seed=7&fog=off'});
 const ready=()=>evaluate(`(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet,o=s?.children.list.find(x=>x.volumeLast?.id==='${qaId}');return v?.surfaceDepthReady&&o?.visible&&o.alpha>.7&&(o.volumeSurfaceDepthBound||o.volumeDepthGraphicsBound)&&v.renderer.metrics.chunks>=4})()`);
 await until(ready,'real rooted fauna ready',500);
 if(process.env.VOLUME_BLOOM_QA==='1'){assert.ok(await evaluate(`(()=>{const b=document.querySelector('[data-effect="bloom"]');if(!b)throw Error('missing bloom toggle');if(b.getAttribute('aria-pressed')!=='true')b.click();return b.getAttribute('aria-pressed')==='true';})()`));await wait(300);}
 const key=async(k,down)=>call('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code:'Key'+k,key:k.toLowerCase(),windowsVirtualKeyCode:k.charCodeAt(0)});
 await key('E',true);await wait(150);await key('E',false);
 await until(()=>evaluate(`(()=>{const v=window.__ashTestGame.scene.getScenes(true)[0].volumePlanet;return v.orbit.yaw===v.orbit.target&&Math.abs(v.orbit.yaw-60)<1})()`),'turn behind ridge',400);
 if(process.env.VOLUME_LOW_QA==='1'){
  await evaluate('document.querySelector("#volume-dev-camera").click();true');await wait(250);
  const pointer=async(p,type='mouseMoved',extra={})=>call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...extra}),a={x:640,y:390},b={x:640,y:239};
  await pointer(a,'mousePressed',{button:'middle',buttons:4,clickCount:1});await pointer(b,'mouseMoved',{buttons:4});await pointer(b,'mouseReleased',{button:'middle',buttons:0,clickCount:1});
  await until(()=>evaluate('window.__ashTestGame.scene.getScenes(true)[0].volumePlanet.camera.pitch<.3'),'free camera reaches low pitch',500);
 }
 const inspect=()=>evaluate(`(()=>{const s=window.__ashTestGame.scene.getScenes(true)[0],v=s.volumePlanet,o=s.children.list.find(x=>x.volumeLast?.id==='${qaId}');if(!o?.visible||o.alpha<.7||!(o.volumeSurfaceDepthInput||o.volumeDepthGraphicsInput))return null;window.__qaActor=o;window.__qaActorInput=o.volumeSurfaceDepthInput??o.volumeDepthGraphicsInput;window.__qaScene=s;s.scene.pause();return {x:Math.round(o.x),y:Math.round(o.y),scale:o.scaleX/(o.volumeFaunaPixelStep??1),position:o.volumePosition,depth:v.surfaceDepthMetrics,commandCount:o.volumeFaunaDrawCount??o.commandBuffer?.length??0,pipeline:o.pipeline.name,gl:s.game.renderer.gl.getError()}})()`);
 const target=await until(inspect,'real graphics actor behind terrain',500);console.log('ACTOR_DEPTH_TARGET',JSON.stringify(target));assert.ok(target.commandCount>0&&target.gl===0);
 await wait(400);const on=await shot('01-actor-depth-on');
 await evaluate('window.__qaActor.volumeDepthGraphicsInput=null;window.__qaActor.volumeSurfaceDepthInput=null;true');await wait(400);const off=await shot('02-actor-depth-off');
 await evaluate('if(window.__qaActor.uploadFaunaPose)window.__qaActor.volumeSurfaceDepthInput=window.__qaActorInput;else window.__qaActor.volumeDepthGraphicsInput=window.__qaActorInput;window.__qaActor.setVisible(false);true');await wait(400);const hidden=await shot('03-actor-hidden');
 const compare=await evaluate(`(async()=>{const read=async s=>{const i=new Image();i.src='data:image/png;base64,'+s;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);return x.getImageData(0,0,c.width,c.height).data};const a=await read('${on}'),b=await read('${off}'),c=await read('${hidden}'),t=${JSON.stringify(target)},r=Math.ceil(37*t.scale),diff=(f,g,i)=>Math.abs(f[i]-g[i])+Math.abs(f[i+1]-g[i+1])+Math.abs(f[i+2]-g[i+2]);let shown=0,clipped=0,peak=0;for(let y=Math.max(0,t.y-2*r);y<Math.min(800,t.y+r);y++)for(let x=Math.max(0,t.x-r);x<Math.min(1280,t.x+r);x++){const i=(y*1280+x)*4,d=diff(b,c,i);if(d>25){shown++;peak=Math.max(peak,d);if(diff(a,c,i)<12&&diff(a,b,i)>25)clipped++;}}return {shown,clipped,peak};})()`);console.log('ACTOR_DEPTH_COMPARE',JSON.stringify(compare));assert.ok(compare.shown>12&&compare.clipped>=compare.shown*.95,'actual procedural fauna pixels hidden by physical terrain');
 await evaluate('window.__qaActor.setVisible(true);window.__qaScene.scene.resume();true');
 if(process.env.VOLUME_LOW_QA==='1'){await evaluate('document.querySelector("#volume-dev-camera").click();true');await until(()=>evaluate('!window.__qaScene.volumePlanet.devCamera.enabled'),'reset ordinary camera',400);}
 for(let i=0;i<2;i++){const old=await evaluate('window.__qaScene.volumePlanet.orbit.target');await key('E',true);await wait(150);await key('E',false);await until(()=>evaluate('window.__qaScene.volumePlanet.orbit.target!=='+old+'&&window.__qaScene.volumePlanet.orbit.yaw===window.__qaScene.volumePlanet.orbit.target'),'turn to open side',400);}
 const clear=await until(inspect,'same actor from clear side',500);
 await wait(400);const clearOn=await shot('04-actor-clear');
 await evaluate('window.__qaActor.setVisible(false);true');await wait(400);const clearOff=await shot('05-actor-clear-hidden');
 const visibleDiff=await evaluate(`(async()=>{const read=async s=>{const i=new Image();i.src='data:image/png;base64,'+s;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);return x.getImageData(0,0,c.width,c.height).data};const a=await read('${clearOn}'),b=await read('${clearOff}'),t=${JSON.stringify(clear)},r=Math.ceil(37*t.scale);let count=0;for(let y=Math.max(0,t.y-2*r);y<Math.min(800,t.y+r);y++)for(let x=Math.max(0,t.x-r);x<Math.min(1280,t.x+r);x++){const i=(y*1280+x)*4;if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>25)count++;}return count;})()`);console.log('ACTOR_CLEAR_PIXELS',visibleDiff);assert.ok(visibleDiff>12,'near-facing real fauna not accidentally hidden');
 assert.deepEqual(errors,[]);console.log('ACTOR_DEPTH_PASS',JSON.stringify({compare,visibleDiff,errors}));
 }finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
