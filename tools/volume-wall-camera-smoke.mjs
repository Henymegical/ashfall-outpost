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
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-wall-camera-'+label),chrome=process.env.CHROME_PATH;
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



 const dolly=process.env.VOLUME_DOLLY_CAVE==='1',stable=process.env.VOLUME_STABLE_CAVE==='1'||dolly,seed=117167442,match=createMatch(0,seed,{volume:true}),player=addPlayer(match,'local'),world=match.volumeWorld,position=process.env.VOLUME_WALL_SECOND==='1'?[578.5686358361851,209.71534359738536,2886.8747481405444]:[457.04320539103935,200.4693071091086,2934.421319746363];
 assert.ok(volumeCanOccupy(world,position)&&volumeOverheadRock(world,position)>.8);player.volumeActor=createVolumePlayer(world,{position});const raw=serializeVolumeMatch(match);
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('wallCameraFixture')){localStorage.setItem('ashfall.volume.v2.${seed}',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('wallCameraFixture','1');}`});await call('Page.navigate',{url:base+'/?seed='+seed+'&fog=off'+(stable?'&stableCave=1':'')});
 const read=()=>get('({position:[...v.actor.position],render:v.renderPosition??v.actor.position,camera:v.camera,depth:v.frameDepth,scale:s.player.volumePhysicalScale??s.player.scaleX,visible:s.player.visible,pose:s.player.volumeFaunaDrawCount??0,bounds:s.player.volumeFaunaPaintBounds??null,gl:s.game.renderer.gl.getError(),terrainGL:v.renderer.metrics.gl,chunks:v.renderer.metrics.chunks})');
 await until(async()=>{const r=await read();return r&&r.camera?.interior&&vlength(vsub(r.position,position))<6&&r.chunks>=16&&r;},'real near-wall cave fixture',600);
 await wait(1800);const samples=[];
 const baseline=process.env.VOLUME_WALL_BASELINE==='1';
 async function sample(label){
  const r=await read(),c=r.camera,q=projectPlanetPoint(c,r.render);let cornerDensity=-Infinity,hitCount=0;for(const x of [0,c.width/2,c.width])for(const y of [0,c.height/2,c.height]){const ray=planetScreenRay(c,x,y),near=vadd(ray.origin,vscale(ray.direction,c.near/Math.max(.001,vdot(ray.direction,c.view))));cornerDensity=Math.max(cornerDensity,sampleVolumeDensity(world,near));if(raycastVolume(world,ray.origin,ray.direction,680))hitCount++;}
  const row={label,depth:r.depth,position:r.position,eye:c.eye,distance:c.distance,scale:r.scale,projection:q?.scale,near:c.near,yaw:c.yaw,requestedYaw:c.requestedYaw,perspective:c.perspective,aperture:c.localAperture?.radius??0,focal:c.scale,dolly:!!c.physicalDolly,shoulder:c.shoulderOffset??0,eyeDensity:sampleVolumeDensity(world,c.eye),cornerDensity,hitCount,pose:r.pose,bounds:r.bounds,visible:r.visible,gl:r.gl,terrainGL:r.terrainGL};samples.push(row);console.log('WALL_CAMERA',JSON.stringify(row));await shot(label);
  if(!baseline){assert.equal(r.gl,0);assert.equal(r.terrainGL,0);assert.ok(q&&Math.abs(q.scale-r.scale)<1e-5);if(dolly){assert.ok(c.physicalDolly&&Math.abs(c.yaw-c.requestedYaw)<1e-6&&c.distance>0&&row.aperture===0&&row.eyeDensity<0&&row.cornerDensity<0);}else if(stable){assert.ok(c.stableCave&&Math.abs(c.yaw-c.requestedYaw)<1e-6&&c.distance>=60&&c.localAperture.radius<=42);}else assert.ok(row.eyeDensity<0&&row.cornerDensity<0);if(!dolly&&!label.startsWith('walk-'))assert.ok(row.distance>30,'camera finds an open shoulder in this cave instead of a fisheye at the wall');assert.ok(row.pose>20&&row.bounds&&r.visible,'coherent live character pose');}
 }
 await sample('01-close-wall');
 for(const [name,dy] of [['02-look-up',-170],['03-look-down',265]]){await pointer({x:650,y:420},'mousePressed',{button:'middle',buttons:4,clickCount:1});await pointer({x:650,y:420+dy},'mouseMoved',{button:'middle',buttons:4});await pointer({x:650,y:420+dy},'mouseReleased',{button:'middle',buttons:0,clickCount:1});await wait(1000);await sample(name);}
 for(let i=0;i<2;i++){const old=await get('v.orbit.target');await tap('E');await until(()=>get('v.orbit.target!=='+old+'&&v.orbit.yaw===v.orbit.target'),'turn around wall',400);await wait(550);await sample('04-orbit-'+i);}
 if(!baseline&&process.env.VOLUME_WALL_SECOND!=='1'){
  // Actual input, not a fixture teleport: walk along/into the cave wall.
  const before=await read();await evaluate("(()=>{const s=window.__ashTestGame.scene.getScenes(true)[0];window.__wallFrames=[];s.events.on('postupdate',()=>{const v=s.volumePlanet;if(v.camera?.interior&&v.avatarProjection&&window.__wallFrames.length<3000)window.__wallFrames.push({distance:v.camera.distance,near:v.camera.near,scale:s.player.volumePhysicalScale,clear:v.camera.interiorNearClear,view:[...v.camera.view],yaw:v.camera.yaw,requested:v.camera.requestedYaw,aperture:v.camera.localAperture?.radius??0,focal:v.camera.scale,dolly:!!v.camera.physicalDolly,eye:[...v.camera.eye],position:[...v.actor.position]});});return true;})()");
  for(const [k,ms] of [['W',700],['A',520],['D',850],['S',520]]){await press(k,true);await wait(ms);await press(k,false);await wait(250);}
  await sample('walk-wall-after');
  const frames=await evaluate('window.__wallFrames');const scales=frames.map(f=>f.scale),moved=vlength(vsub((await read()).position,before.position));const solid=frames.filter(f=>sampleVolumeDensity(world,f.eye)>=0).length,unclear=frames.filter(f=>!f.clear).length;
  const maxViewJump=Math.max(...frames.slice(1).map((f,i)=>Math.acos(Math.max(-1,Math.min(1,vdot(f.view,frames[i].view))))*180/Math.PI));console.log('WALL_WALK_FRAMES',JSON.stringify({frames:frames.length,moved,maxViewJump,apertureFrames:frames.filter(f=>f.aperture>0).length,minScale:Math.min(...scales),maxScale:Math.max(...scales),solid,unclear,minDist:Math.min(...frames.map(f=>f.distance))}));
  assert.ok(frames.length>10&&moved>2&&Math.min(...frames.map(f=>f.distance))>(dolly?0:12));if(dolly){assert.ok(solid===0&&unclear===0&&maxViewJump<12&&frames.every(f=>f.dolly&&Math.abs(f.yaw-f.requested)<1e-6&&f.aperture===0));const lens=frames.map(f=>f.focal);assert.ok(Math.max(...lens)-Math.min(...lens)<1e-4,'collision never changes focal length');}else {if(stable)assert.ok(maxViewJump<12&&frames.every(f=>Math.abs(f.yaw-f.requested)<1e-6&&f.aperture<=42));else assert.ok(solid===0&&unclear===0);assert.ok(Math.max(...scales)-Math.min(...scales)<1e-5,'stable world scale through actual walking');}
 }
 assert.deepEqual(errors,[]);console.log('WALL_CAMERA_PASS',JSON.stringify(samples));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
