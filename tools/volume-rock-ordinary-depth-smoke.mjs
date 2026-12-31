import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {vadd,vscale,vnorm,vsub,vdot,vlength,terraformVolumeSurface,planetSurfaceRadius} from '../shared/simulation/planet-volume.js';
import {createVolumePlayer} from '../shared/simulation/planet-volume-player.js';
import {physicalVolumeGridGround,volumePlacementLevel,volumeUnitCenter} from '../shared/simulation/volume-grid.js';
import {unit,outputCell} from '../shared/simulation/factory.js';
import {projectPlanetPoint,makePlanetCamera,planetScreenRay} from '../shared/simulation/planet-camera.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {createVolumeStarterDeposits} from '../shared/simulation/volume-surface.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'ore',out=resolve('.dot-reports/volume-ore-depth-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'ashfall-volume-fog-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png'};
const server=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://localhost').pathname,f=resolve(root,'.'+decodeURIComponent(path==='/'?'/index.html':path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}let data=await readFile(f);if(/[/\\]assets[/\\]index-[^/\\]+\.js$/.test(f))data=Buffer.from(data.toString('utf8').replace(/new ([\w$]+)\.Game\(\{type:\1\.AUTO,parent:"game"/,'window.__ashTestGame=new $1.Game({type:$1.AUTO,parent:"game"'));res.setHeader('content-type',mime[extname(f)]||'application/octet-stream');res.end(data);}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const browser=spawn(chrome,['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{stdio:'ignore',windowsHide:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let socket;
try{
 let port;for(let i=0;i<80;i++){try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];if(port)break;}catch{}await wait(250);}assert.ok(port);
 const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});let id=0;const pending=new Map(),errors=[];
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);console.log('JSERROR',errors.at(-1));}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},60000).unref();});
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const state=()=>evaluate(`(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v?.session||!s.snapshot)return null;const desc=p=>({id:p.id,kind:p.kind,dist:Math.hypot(...p.volumeLastPoint.map((n,i)=>n-v.actor.position[i])),x:p.view.x,y:p.view.y,alpha:p.view.alpha,fog:p.view.volumeFog,tint:p.view.tintFill,pipeline:p.view.pipeline?.name});const visible=p=>p.volumeLastPoint&&p.view?.visible&&p.view.alpha>.7&&p.view.x>180&&p.view.x<1140&&p.view.y>165&&p.view.y<690;return {camera:v.camera,zoom:v.visualZoom,distance:v.distance,position:v.actor.position,props:[...v.natureViews].filter(visible).map(desc),units:s.units.filter(visible).map(desc),enemies:s.children.list.filter(o=>o.volumeLast&&o.visible&&o.volumeVisibilityAlpha>.4&&!o.volumeLast.cave).map(o=>({id:o.volumeLast.id,distance:Math.hypot(...o.volumePosition.map((n,i)=>n-v.actor.position[i])),fog:o.volumeFog,alpha:o.alpha,x:o.x,y:o.y})),surfaceDepth:v.surfaceDepthMetrics,depthReady:v.surfaceDepthReady,ore:v.oreMetrics,gpuOre:v.renderer.metrics.ore,cells:s.oreCells.filter(p=>p.view?.visible).map(p=>({x:p.x,y:p.y,reserve:p.reserve,bound:p.view.volumeOreBound})),combat:v.combatMetrics,mist:v.mistMetrics,nature:v.natureMetrics,gl:s.game.renderer.gl.getError(),terrainGL:v.renderer.metrics.gl}})()`);
 const until=async(fn,label,max=200)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));return r.data;};
 const match=createMatch(0,7,{volume:true}),player=addPlayer(match,'local'),world=match.volumeWorld;
 // Raise a genuine terrain ridge using the production terraform routine,
// without touching the actual naturally generated rock's anchor.
 const rock=volumeUnitCenter(world,{x:3360,y:3072,w:32,h:32},{accurate:true}),actor=player.volumeActor;
 const camera=makePlanetCamera(actor.position,actor.frame,{yaw:Math.PI/3,pitch:Math.PI/4,distance:580,perspective:.16,zoom:1,width:1280,height:800});
 const projected=projectPlanetPoint(camera,rock),ray=planetScreenRay(camera,projected.x,projected.y),up=vnorm(rock),along=vnorm(vsub(ray.direction,vscale(up,vdot(ray.direction,up)))),n=vnorm(vsub(rock,vscale(along,36))),center=vscale(n,planetSurfaceRadius(world,n));
 for(let i=0;i<4;i++){const f=terraformVolumeSurface(world,center,vlength(center)+57,26,100000,{regolith:true});assert.ok(f.changed>0&&!f.error);}
 assert.ok(vlength(vsub(raycastVolume(world,ray.origin,ray.direction,1800).point,rock))>45);
 assert.ok(vlength(vsub(volumeUnitCenter(world,{x:3360,y:3072,w:32,h:32},{accurate:true}),rock))<2);
 const raw=serializeVolumeMatch(match);
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('fogFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('fogFixture','1');}`});await call('Page.navigate',{url:base+'/?world=volume&seed=7&fog=on'});
 await until(async()=>{const p=await state();return p?.nature?.views>60&&p?.mist?.continuous&&p?.ore?.rendered>=10&&p?.camera?.fog&&p;},'surface initialized',500);
await until(async()=>{const p=await state();return p?.ore?.rendered>=10&&p.gpuOre.drawCalls===1&&p;},'normal view',500);
 const key=async(k,down)=>call('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code:'Key'+k,key:k.toLowerCase(),windowsVirtualKeyCode:k.charCodeAt(0)});
 await key('E',true);await wait(150);await key('E',false);
 await until(()=>evaluate(`(()=>{const s=window.__ashTestGame.scene.getScenes(true)[0];return s.volumePlanet.orbit.yaw===s.volumePlanet.orbit.target&&Math.abs(s.volumePlanet.orbit.yaw-60)<1})()`),'yaw60',400);
 await shot('00-normal');
 // Verify the exact same camera with postprocessing enabled.
 assert.ok(await evaluate(`(()=>{const b=document.querySelector('[data-effect="bloom"]');if(!b)throw Error('missing bloom toggle');if(b.getAttribute('aria-pressed')!=='true')b.click();return b.getAttribute('aria-pressed')==='true';})()`));await wait(400);
 await shot('00-ordinary-bloom');
 const rotations=[];
 for(let turn=0;turn<4;turn++){const before=await state();await key('E',true);await wait(150);await key('E',false);
  const targetYaw=before.camera.yaw+Math.PI/2;const p=await until(async()=>{const p=await state();return p?.depthReady&&Math.abs(Math.atan2(Math.sin(p.camera.yaw-targetYaw),Math.cos(p.camera.yaw-targetYaw)))<.02&&p;},'quarter rotation with terrain depth',500);
  assert.equal(p.gl,0);assert.equal(p.terrainGL,0);assert.ok(p.surfaceDepth.triangles>1000&&p.mist.surfaceVisible>0);rotations.push({yaw:p.camera.yaw,triangles:p.surfaceDepth.triangles,clouds:p.mist.surfaceVisible,depthSubmissionMs:p.surfaceDepth.ms});await shot('orbit-'+turn);
 }console.log('ORDINARY_ORBIT_DEPTH_PASS',JSON.stringify(rotations));
 const target=await until(()=>evaluate(`(()=>{const s=window.__ashTestGame.scene.getScenes(true)[0],v=s.volumePlanet,p=[...v.natureViews].find(p=>p.x===3360&&p.y===3072&&p.kind==='rock');if(!p?.view?.visible||p.view.alpha<.7||!v.surfaceDepthReady||Math.abs(v.camera.pitch-Math.PI/4)>.03)return null;const t=p.view,source=t.texture.getSourceImage(),data=source.getContext('2d').getImageData(0,0,source.width,source.height).data,points=[];for(let y=0;y<source.height;y++)for(let x=0;x<source.width;x++){let i=(y*source.width+x)*4;if(data[i+3]>230)points.push([Math.round(t.x+(x+.5-t.displayOriginX)*t.scaleX),Math.round(t.y+(y+.5-t.displayOriginY)*t.scaleY),data[i],data[i+1],data[i+2]]);}window.__s=s;s.scene.pause();return {x:t.x,y:t.y,alpha:t.alpha,scale:t.scaleX,depth:v.surfaceDepthMetrics,point:p.volumeLastPoint,camera:v.camera,points};})()`),'actual rock behind raised ridge in ordinary camera',500);
 console.log('TARGET',JSON.stringify({...target,points:target.points.length}));
 await wait(500);const on=await shot('01-rock-depth-on');
 await evaluate(`(()=>{const s=window.__s;s.children.list.find(x=>x.name==='volume-terrain-depth-prepass').setVisible(false);s.volumePlanet.surfaceDepthReady=false;s.volumePlanet.surfaceDepthPipeline.surfaceDepthEnabled=false;})()`);await wait(500);const off=await shot('02-rock-depth-off');
 const compare=await evaluate(`(async()=>{const read=async s=>{const i=new Image();i.src='data:image/png;base64,'+s;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);return x.getImageData(0,0,c.width,c.height).data;};const a=await read('${on}'),b=await read('${off}'),points=${JSON.stringify(target.points)};let change=0,avg=0;for(const [x,y] of points){const i=(y*1280+x)*4,d=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);avg+=d;if(d>18)change++;}return {pixels:points.length,change,average:avg/points.length};})()`);
 console.log('DEPTH_ROCK_COMPARE',JSON.stringify(compare));assert.ok(compare.change>8,'true ridge hides real natural rock in ordinary 45-degree camera, including Bloom');assert.deepEqual(errors,[]);
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
