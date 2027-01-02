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
import {createVolumePlayer,volumeCanOccupy,stepVolumePlayer} from '../shared/simulation/planet-volume-player.js';
import {vnorm,vscale,vadd,planetSurfaceRadius,volumeDepth,excavateVolume,sampleVolumeDensity,vdot,vsub,vlength,createPlanetVolume,volumeBrushSurfaceRadius} from '../shared/simulation/planet-volume.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {volumeOverheadRock} from '../src/volume-camera-follow.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-tight-tunnel-'+label),chrome=process.env.CHROME_PATH;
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


 const seed=117167442,match=createMatch(0,seed,{volume:true}),a=addPlayer(match,'local'),world=match.volumeWorld,n=vnorm([-.19,.11,1]),r=planetSurfaceRadius(world,n),surfaceBase=vscale(n,r),frame=planetTangentBasis(n),centers=[];for(let i=0;i<=12;i++){const angle=i*.13,offset=vadd(vscale(frame.forward,27*i),vscale(frame.right,45*Math.sin(angle*3.2))),nn=vnorm(vadd(surfaceBase,offset)),height=planetSurfaceRadius(world,nn),depth=8+i*8,c=vscale(nn,height-depth);centers.push(c);assert.ok(excavateVolume(world,c,28).changed>0);}
 const points=centers.map(c=>{const n=vnorm(c),h=raycastVolume(world,c,vscale(n,-1),80);assert.ok(h);for(const z of [2,4,6,8,10,12,16,20,24]){const p=vadd(h.point,vscale(n,z));if(volumeCanOccupy(world,p))return p;}throw Error('fixture has no legal position');});
 const exteriorNormal=vnorm(vadd(surfaceBase,vscale(frame.forward,-52))),outside=vscale(exteriorNormal,planetSurfaceRadius(world,exteriorNormal)+3);assert.ok(volumeCanOccupy(world,outside));a.volumeActor=createVolumePlayer(world,{position:outside});assert.ok(volumeCanOccupy(world,a.volumeActor.position));const raw=serializeVolumeMatch(match);
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('tunnelFixture')){localStorage.setItem('ashfall.volume.v2.${seed}',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('tunnelFixture','1');}`});await call('Page.navigate',{url:base+'/?seed='+seed+(process.env.VOLUME_STABLE_CAVE==='1'?'&stableCave=1':'')});
 await until(async()=>get('v.renderer.metrics.chunks>=16&&v.session&&s.snapshot'),'actual player in excavated curved passage',600);
 await evaluate(`(()=>{const s=window.__ashTestGame.scene.getScenes(true)[0],v=s.volumePlanet;window.__tunnelFrames=[];s.events.on('postupdate',()=>{const c=v.camera;if(c&&window.__tunnelFrames.length<20000)window.__tunnelFrames.push({t:performance.now(),p:[...v.actor.position],yaw:c.yaw,requested:v.yaw+v.devCamera.yawOffset,movementYaw:v.movementYaw,view:[...c.view],distance:c.distance,interior:!!c.interior,clear:c.interiorNearClear,stable:!!c.stableCave,aperture:c.localAperture?.radius??0,perspective:c.perspective,keys:[s.keys.W.isDown,s.keys.A.isDown,s.keys.S.isDown,s.keys.D.isDown]});});})()`);
 const read=()=>get('({p:v.actor.position,frame:v.actor.frame,yaw:v.movementHeading?v.movementYaw:(v.camera.interior?v.camera.yaw:v.yaw+v.devCamera.yawOffset),camera:v.camera,grounded:v.actor.grounded,gl:v.renderer.metrics.gl,health:v.actor.health,depth:v.frameDepth})');
 const held=new Set(),keys=async wants=>{for(const k of [...held])if(!wants.includes(k)){await press(k,false);held.delete(k);}for(const k of wants)if(!held.has(k)){await press(k);held.add(k);}};
 async function walk(goal,index){let best=Infinity,stall=0;for(let i=0;i<220;i++){const p=await read(),d=vsub(goal,p.p),h=vsub(d,vscale(p.frame.up,vdot(d,p.frame.up))),distance=vlength(h);assert.ok(volumeCanOccupy(world,p.p),'real capsule never penetrates rock');if(distance<10){await keys('');await wait(150);return p;}
 const c=Math.cos(p.yaw),s=Math.sin(p.yaw),right=vadd(vscale(p.frame.right,c),vscale(p.frame.forward,s)),forward=vadd(vscale(p.frame.forward,c),vscale(p.frame.right,-s)),x=vdot(h,right),y=vdot(h,forward),target=(Math.abs(x)>.42*Math.abs(y)?(x<0?'A':'D'):'')+(Math.abs(y)>.42*Math.abs(x)?(y<0?'S':'W'):'');await keys(target);await wait(85);await keys('');await wait(65);
 if(distance<best-1){best=distance;stall=0;}else if(++stall>6){
 // A sloping lip may require a diagonal jump rather than walking straight
 // into its solid face. Probe the independent fixture's real capsule, then
 // perform only the chosen ordinary key presses in the browser. No teleport,
 // state grant, collision override or alteration of the live world.
 const actual=await read(),initial=vlength(vsub(goal,actual.p));let option={target,jump:true,score:initial,ms:200};
 for(const k of ['W','WA','A','SA','S','SD','D','WD'])for(const jump of [false,true])for(const ms of [125,200,300]){
  const q=createVolumePlayer(world,{position:actual.p,forward:actual.frame.forward});for(let t=0;t<ms;t+=25)stepVolumePlayer(world,q,{x:(k.includes('D')?1:0)-(k.includes('A')?1:0),y:(k.includes('W')?1:0)-(k.includes('S')?1:0),yaw:actual.yaw,jump:jump&&t===0},25);const score=vlength(vsub(goal,q.position));if(score<option.score-.5)option={target:k,jump,score,ms};
 }
 await keys(option.target);if(option.jump)await call('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32});await wait(option.ms);if(option.jump)await call('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32});await keys('');await wait(260);console.log('TIGHT_LIP_STEER',index,option.target,option.jump,Math.round(initial-option.score));stall=0;best=distance;}
}
 throw Error('physical narrow tunnel stuck '+JSON.stringify({index,goal,actual:await read()}));}
 const samples=[];for(let i=0;i<points.length;i++){const p=await walk(points[i],i);samples.push(p);console.log('TIGHT_DOWN_WAYPOINT',i,Math.round(p.depth));if(i===4||i===8)await tap('Q');}const deep=await read();console.log('TIGHT_TUNNEL_DESCENT',JSON.stringify({depth:deep.depth,position:deep.p}));assert.ok(deep.depth>100);await shot('01-deep-bend');
 for(let i=points.length-2;i>=0;i--){const p=await walk(points[i],i);samples.push(p);console.log('TIGHT_UP_WAYPOINT',i,Math.round(p.depth));if(i===8||i===4)await tap('E');}// Exit the naturally undercut entrance along the reachable side lip, not through its solid overhang.
 const sideNormal=vnorm(vadd(surfaceBase,vscale(frame.right,52))),sideExit=vscale(sideNormal,planetSurfaceRadius(world,sideNormal)+3);assert.ok(volumeCanOccupy(world,sideExit));await walk(sideExit,'side lip');const exit=await walk(outside,'exit');console.log('TIGHT_TUNNEL_RETURN',JSON.stringify({depth:exit.depth,position:exit.p,health:exit.health}));assert.ok(exit.depth<15&&exit.health>0);await shot('02-back-outside');const frames=await evaluate('window.__tunnelFrames');let flips=0,heldFlips=0,basisFlips=0,minDistance=Infinity,maxViewJump=0;for(let i=1;i<frames.length;i++){const a=frames[i-1],b=frames[i],angle=(x,y)=>Math.abs(Math.atan2(Math.sin(x-y),Math.cos(x-y)));if(angle(a.requested,b.requested)<.05&&a.interior&&b.interior){const angleJump=Math.acos(Math.max(-1,Math.min(1,vdot(a.view,b.view))))*180/Math.PI;maxViewJump=Math.max(maxViewJump,angleJump);minDistance=Math.min(minDistance,b.distance);if(angleJump>45)flips++;if(b.keys.some(Boolean)&&a.keys.every((k,j)=>k===b.keys[j])){if(angle(a.yaw,b.yaw)>Math.PI/4)heldFlips++;if(Number.isFinite(a.movementYaw)&&Number.isFinite(b.movementYaw)&&angle(a.movementYaw,b.movementYaw)>.15)basisFlips++;}}}console.log('TIGHT_TUNNEL_RESULT',JSON.stringify({frames:frames.length,flips,heldFlips,basisFlips,maxViewJump,minDistance,stableFrames:frames.filter(f=>f.stable).length,apertureFrames:frames.filter(f=>f.aperture>0).length,errors}));assert.ok(basisFlips===0);await writeFile(join(out,'tunnel-frames.json'),JSON.stringify(frames));assert.ok(flips===0,'automatic shoulder must not jump more than 45 degrees in a frame');assert.deepEqual(errors,[]);
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
