import {createVolumePlayer,volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {vlength,vsub,volumeDepth} from '../shared/simulation/planet-volume.js';
import {CAVE_CREATURES} from '../shared/simulation/cave-creatures.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-cave-actor-light-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'exostratum-volume-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png'};
const server=createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://localhost').pathname,f=resolve(root,'.'+decodeURIComponent(path==='/'?'/index.html':path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}let data=await readFile(f);
 if(/[/\\]assets[/\\]index-[^/\\]+\.js$/.test(f))data=Buffer.from(data.toString('utf8').replace(/new ([\w$]+)\.Game\(\{type:\1\.AUTO,parent:"game"/,'window.__ashTestGame=new $1.Game({type:$1.AUTO,parent:"game"'));
 res.setHeader('content-type',mime[extname(f)]||'application/octet-stream');res.end(data);
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const browser=spawn(chrome,['--headless=new',...(process.env.VOLUME_GPU_QA==='1'&&process.platform==='win32'?['--enable-gpu','--use-angle=d3d11']:[]),'--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{stdio:'ignore',windowsHide:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let socket;
try{
 let port;for(let i=0;i<80;i++){try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];if(port)break;}catch{}await wait(250);}
 assert.ok(port);if(process.env.VOLUME_GPU_QA==='1')await volumeBrowserGpu(port);const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});let id=0;const pending=new Map(),errors=[];
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);console.log('JSERROR',errors.at(-1));}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},60000).unref();});
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return "+expression+"})()");
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));return r.data;};
 const state=()=>get("({position:v.actor.position,frame:v.actor.frame,depth:v.world.radius-Math.hypot(...v.actor.position),yaw:v.yaw,camera:v.camera,travel:v.actor.travel,edits:v.world.edits.size,units:s.units.map(p=>({kind:p.kind,x:p.x,y:p.y,powered:p.powered})),metrics:v.renderer.metrics,mode:s.volumeMode,status:document.querySelector('#game-status').textContent})");
 const until=async(fn,label,max=400)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 // Test the production shaders in an actual traversable cave save. The
 // fixture is a position walked to in the ordinary seed-7 cave regression.
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 const m=createMatch(0,7),player=addPlayer(m,'local'),world=m.volumeWorld,position=[778.0771931280334,122.35117683860685,2679.604535297];assert.ok(volumeDepth(world,position)>120&&volumeCanOccupy(world,position));player.volumeActor=createVolumePlayer(world,{position});player.zone='volume';const raw=serializeVolumeMatch(m);
 // Isolated QA save: actual legal occupied cave floor positions and real
 // passive fauna. No fake drawn sprites, changes to normal campaign or AI.
 const creatures=[[841.511,120.916,2648.181],[735.481,123.9,2713.531],[779.552,192.643,2681.485]];
 for(const [i,p] of creatures.entries()){assert.ok(volumeCanOccupy(world,p));raw.combat.enemies.push({awake:true,id:'qa-cave-light-'+i,kind:'lamellid',cave:true,raid:false,position:p,home:p,health:CAVE_CREATURES.lamellid.hp,maxHp:CAVE_CREATURES.lamellid.hp,direction:[1,0,0],walkPhase:0});}

 await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('caveActorLightFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('caveActorLightFixture','1');}`});await call('Page.navigate',{url:base+'/?seed=7'});
 const actors=()=>get(`(()=>{const a=s.children.list.filter(o=>o.volumeLast?.id?.startsWith('qa-cave-light-')&&o.visible&&o.alpha>.5);return {actors:a.map(o=>({id:o.volumeLast.id,position:o.volumePosition,tint:o.volumeStarTint,moving:o.volumeLast.moving,alpha:o.alpha,commands:o.commandBuffer?.length??0})),light:v.camera.headlamp,metrics:v.combatMetrics,gl:v.renderer.metrics.gl,phaserGl:s.game.renderer.gl.getError(),player:v.actor.position,health:v.actor.health};})()`);
 const lit=await until(async()=>{const p=await actors();return p?.actors.length>=2&&p.actors.some(o=>o.tint?.[0]>.86)&&p.metrics.caveLight&&await get('v.renderer.metrics.chunks>=30&&v.camera.cutaway>.8&&v.renderer.metrics.sectionConnectivity?.reachable>0')&&p;},'visible actual living cave fauna receiving light after terrain preparation',700);
 assert.equal(lit.gl,0);assert.equal(lit.phaserGl,0);assert.ok(lit.health>0&&lit.actors.every(o=>o.commands>0));await shot('01-actors-lit');
 await evaluate('document.querySelector("[data-effect=lights]").click()');const unlit=await until(async()=>{const p=await actors();return p?.actors.length>=2&&!p.light.active&&p.actors.every(o=>Math.abs(o.tint?.[0]-.82)<.001)&&p;},'actual cave fauna no local light');await shot('02-actors-ambient');assert.equal(unlit.metrics.caveLight.sampled,0);
 await evaluate('document.querySelector("[data-effect=lights]").click()');const relit=await until(async()=>{const p=await actors();return p?.actors.length>=2&&p.light.active&&p.actors.some(o=>o.tint?.[0]>.86)&&p;},'real fauna lighting restored');assert.equal(relit.gl,0);
 await call('Input.dispatchMouseEvent',{type:'mousePressed',x:640,y:390,button:'middle',buttons:4,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:900,y:140,buttons:4});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:900,y:140,button:'middle',buttons:0,clickCount:1});await until(()=>get('v.camera.pitch<.78&&Math.abs(v.devCamera.yawOffset-v.devCamera.targetYaw)<.02'),'physical camera orbit');
 const orbit=await until(async()=>{const p=await actors();return p?.actors.length>=2&&p.actors.every(o=>o.commands>0)&&p;},'actual fauna remains visible');assert.ok(vlength(vsub(orbit.light.source,relit.light.source))<8);assert.ok(vlength(vsub(orbit.light.heading,relit.light.heading))<.05);assert.equal(orbit.gl,0);assert.equal(orbit.phaserGl,0);await shot('03-actors-orbit');for(let i=0;i<5;i++)await call('Input.dispatchMouseEvent',{type:'mouseWheel',x:640,y:390,deltaX:0,deltaY:-240});await until(()=>get('v.distance===300&&Math.abs(v.visualZoom-580/300)<.03'),'zoomed actual cave fauna');await shot('04-actors-close');
 if(process.env.VOLUME_CAVE_DEPTH_QA==='1'){
  const meta=await until(()=>get(`(()=>{const a=s.children.list.filter(o=>o.volumeLast?.id?.startsWith('qa-cave-light-')&&o.visible&&o.alpha>.7&&o.volumeDepthGraphicsInput);return v.surfaceDepthReady&&v.surfaceDepthMetrics.cave&&a.length>=2&&({depth:v.surfaceDepthMetrics,actors:a.map(o=>({id:o.volumeLast.id,x:o.x,y:o.y,scale:o.scaleX,position:o.volumePosition,alpha:o.alpha,commands:o.commandBuffer?.length??0}))});})()`),'shared actual cave depth and graphics bindings');
  await get(`(()=>{const a=s.children.list.filter(o=>o.volumeLast?.id?.startsWith('qa-cave-light-')&&o.visible&&o.alpha>.7&&o.volumeDepthGraphicsInput);window.__caveActors=a;window.__caveInputs=a.map(o=>o.volumeDepthGraphicsInput);window.__caveScene=s;s.scene.pause();return true;})()`);await wait(300);const on=await shot('05-depth-on');
  await evaluate('window.__caveActors.forEach(o=>o.volumeDepthGraphicsInput=null)');await wait(250);const off=await shot('06-depth-off');await evaluate('window.__caveActors.forEach(o=>o.setVisible(false))');await wait(250);const hidden=await shot('07-actors-hidden');
  await evaluate('window.__caveActors.forEach((o,i)=>{o.volumeDepthGraphicsInput=window.__caveInputs[i];o.setVisible(true)});window.__caveScene.scene.resume();true');await wait(250);const pixelResult=await call('Runtime.evaluate',{awaitPromise:true,returnByValue:true,expression:`(async()=>{const imgs=${JSON.stringify([on,off,hidden])},data=[];for(const b64 of imgs){const img=new Image();img.src='data:image/png;base64,'+b64;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);data.push(ctx.getImageData(0,0,c.width,c.height));}const a=data[0],b=data[1],h=data[2],diff=(x,j)=>Math.max(Math.abs(x.data[j]-h.data[j]),Math.abs(x.data[j+1]-h.data[j+1]),Math.abs(x.data[j+2]-h.data[j+2]))>8;return ${JSON.stringify(meta.actors)}.map(o=>{const r=Math.ceil(34*o.scale);let visible=0,unmasked=0,masked=0;for(let y=Math.max(0,Math.floor(o.y-r));y<Math.min(a.height,Math.ceil(o.y+r));y++)for(let x=Math.max(0,Math.floor(o.x-r));x<Math.min(a.width,Math.ceil(o.x+r));x++){const j=(y*a.width+x)*4,v=diff(a,j),u=diff(b,j);visible+=Number(v);unmasked+=Number(u);masked+=Number(u&&!v);}return {id:o.id,visible,unmasked,masked,ratio:visible/Math.max(1,unmasked)};});})()`});if(pixelResult.exceptionDetails)throw Error('real cave pixel read failed');const comparison=pixelResult.result.value;assert.ok(comparison.some(o=>o.masked>100&&o.ratio<.85),'actual foreground rock hides creature pixels');assert.ok(comparison.some(o=>o.visible>100&&o.ratio>.75),'actual exposed creature remains visible');meta.comparison=comparison;await writeFile(join(out,'depth-meta.json'),JSON.stringify(meta));console.log('VOLUME_CAVE_DEPTH_PASS',JSON.stringify(meta));
 }

 const moved=await until(async()=>{const p=await actors();return p?.actors.some(o=>o.moving||lit.actors.some(a=>a.id===o.id&&vlength(vsub(a.position,o.position))>5))&&p;},'actual cave fauna movement',250);
 assert.ok(moved.metrics.caveLight.sampled<=4&&moved.health>0);assert.deepEqual(errors,[]);console.log('VOLUME_CAVE_ACTOR_LIGHT_PASS',JSON.stringify({lit,unlit,relit,orbit,moved,errors}));

}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
