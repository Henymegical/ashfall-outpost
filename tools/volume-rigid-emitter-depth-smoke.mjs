import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {vadd,vscale,vnorm,vsub,vdot,vlength,terraformVolumeSurface,planetSurfaceRadius} from '../shared/simulation/planet-volume.js';
import {volumeUnitCenter,volumePlacementLevel,volumeFootprintsOverlap} from '../shared/simulation/volume-grid.js';
import {projectPlanetPoint,makePlanetCamera,planetScreenRay} from '../shared/simulation/planet-camera.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {unit} from '../shared/simulation/factory.js';

const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'ore',out=resolve('.dot-reports/volume-rigid-emitter-depth-'+label),chrome=process.env.CHROME_PATH;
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
 const qaId='qa-test-lamp',p={...unit('lamp',3232,3200,2),volumeGrid:true,id:qaId};assert.ok(volumePlacementLevel(world,p)&&!match.units.some(q=>volumeFootprintsOverlap(p,q)),'legal real lamp footprint before terrain ridge');match.units.push(p);match.unitsById.set(p.id,p);match.powerOverride=true;const point=volumeUnitCenter(world,p,{accurate:true});
 const camera=makePlanetCamera(actor.position,actor.frame,{yaw:Math.PI/3,pitch:Math.PI/4,distance:580,perspective:.16,zoom:1,width:1280,height:800});
 const projected=projectPlanetPoint(camera,point),ray=planetScreenRay(camera,projected.x,projected.y),up=vnorm(point),along=vnorm(vsub(ray.direction,vscale(up,vdot(ray.direction,up)))),n=vnorm(vsub(point,vscale(along,58))),center=vscale(n,planetSurfaceRadius(world,n));
 let changed=0;for(let i=0;i<4;i++){const f=terraformVolumeSurface(world,center,vlength(center)+57,40,100000,{regolith:true});console.log('RIDGE_STEP',i,f.changed,f.error);assert.ok(!f.error||f.error==='already-level');changed+=f.changed;if(!f.changed)break;}assert.ok(changed>0);
 const hit=raycastVolume(world,ray.origin,ray.direction,1800);assert.ok(hit&&vlength(vsub(hit.point,point))>35);
 const raw=serializeVolumeMatch(match);
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('actorDepthFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('actorDepthFixture','1');}`});await call('Page.navigate',{url:base+'/?world=volume&cameraLegacy=1&seed=7&fog=off'});
 const ready=()=>evaluate(`(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet,o=s?.children.list.find(x=>x.name==='volume-emitter-glow'&&x.volumeEmitterId==='${qaId}:bulb');return v?.surfaceDepthReady&&o?.visible&&o.alpha>.08&&o.volumeSurfaceDepthInput&&v.renderer.metrics.chunks>=4})()`);
 await until(ready,'real powered lamp glow depth bound',500);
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
 const inspect=()=>evaluate(`(()=>{const s=window.__ashTestGame.scene.getScenes(true)[0],v=s.volumePlanet,p=s.units.find(x=>x.id==='${qaId}'),o=s.children.list.find(x=>x.name==='volume-emitter-glow'&&x.volumeEmitterId==='${qaId}:bulb'),scatter=s.children.list.find(x=>x.name==='volume-fog-scatter'&&x.volumeEmitterId==='${qaId}:bulb');if(!o?.visible||o.alpha<.08||!o.volumeSurfaceDepthInput||!p?.view?.volumeDirectRigid)return null;window.__qaGlow=o;window.__qaGlowDepth=o.volumeSurfaceDepthInput;window.__qaScene=s;scatter?.setVisible(false);s.scene.pause();return {x:Math.round(o.x),y:Math.round(o.y),radius:Math.ceil(Math.max(o.displayWidth,o.displayHeight)/2)+15,alpha:o.alpha,point:o.volumeSurfaceDepthInput.point,gl:s.game.renderer.gl.getError()}})()`);
 const target=await until(inspect,'real direct machine source depth',500);console.log('RIGID_EMITTER_TARGET',JSON.stringify(target));assert.equal(target.gl,0);
 await wait(300);const on=await shot('01-emitter-depth-on');
 await evaluate('window.__qaGlow.volumeSurfaceDepthInput=null;true');await wait(300);const off=await shot('02-emitter-depth-off');
 await evaluate('window.__qaGlow.setVisible(false);true');await wait(300);const hidden=await shot('03-emitter-hidden');
 const compare=await evaluate(`(async()=>{const read=async s=>{const i=new Image();i.src='data:image/png;base64,'+s;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);return x.getImageData(0,0,c.width,c.height).data};const a=await read('${on}'),b=await read('${off}'),c=await read('${hidden}'),t=${JSON.stringify(target)},r=t.radius,diff=(f,g,i)=>Math.abs(f[i]-g[i])+Math.abs(f[i+1]-g[i+1])+Math.abs(f[i+2]-g[i+2]);let shown=0,clipped=0,peak=0;for(let y=Math.max(0,t.y-r);y<Math.min(800,t.y+r);y++)for(let x=Math.max(0,t.x-r);x<Math.min(1280,t.x+r);x++){const i=(y*1280+x)*4,d=diff(b,c,i);if(d>12){shown++;peak=Math.max(peak,d);if(diff(a,c,i)<7&&diff(a,b,i)>12)clipped++;}}return {shown,clipped,peak};})()`);console.log('RIGID_EMITTER_COMPARE',JSON.stringify(compare));assert.ok(compare.shown>5&&compare.clipped>3,'actual glow fragments clipped by terrain/model depth');assert.deepEqual(errors,[]);console.log('RIGID_EMITTER_DEPTH_PASS',JSON.stringify({compare,errors}));
 }finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
