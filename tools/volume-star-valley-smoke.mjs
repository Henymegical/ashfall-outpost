import {PLANET_FACES,chartRadial} from '../shared/simulation/planet-sphere.js';
import {planetSurfaceRadius} from '../shared/simulation/planet-volume.js';
import {surfaceRoundGround} from '../shared/simulation/volume-combat.js';
import {createVolumePlayer,volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {volumeStarDirection,VOLUME_SOLAR_PERIOD_MS,solarClock,VOLUME_STAR_INITIAL} from '../shared/simulation/volume-star-light.js';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {vsub,vnorm,vlength,vadd,vscale} from '../shared/simulation/planet-volume.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-star-valley-'+label),chrome=process.env.CHROME_PATH;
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
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 const state=()=>get("({position:v.actor.position,frame:v.actor.frame,depth:v.world.radius-Math.hypot(...v.actor.position),yaw:v.yaw,camera:v.camera,travel:v.actor.travel,edits:v.world.edits.size,units:s.units.map(p=>({kind:p.kind,x:p.x,y:p.y,powered:p.powered})),metrics:v.renderer.metrics,mode:s.volumeMode,status:document.querySelector('#game-status').textContent})");
 const until=async(fn,label,max=400)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 // A deterministic, physical exterior valley well below the nominal radius.
 // This is a visual fixture, not a claim that the player walked there.
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 const m=createMatch(0,151),player=addPlayer(m,'local'),world=m.volumeWorld,candidates=[];for(const f of PLANET_FACES)for(let y=2;y<30;y++)for(let x=2;x<30;x++){const n=chartRadial(f.id,x,y,32),h=planetSurfaceRadius(world,n)-world.radius;if(h>-55||Math.abs(n[1])>.65)continue;const phase=Math.atan2(n[0],n[2])-Math.atan2(VOLUME_STAR_INITIAL[0],VOLUME_STAR_INITIAL[2]),clock=solarClock(phase/(2*Math.PI)*VOLUME_SOLAR_PERIOD_MS);const star=volumeStarDirection(clock);if(n.reduce((a,v,i)=>a+v*star[i],0)<.65)continue;candidates.push({n,h,clock});}
 candidates.sort((a,b)=>a.h-b.h);let chosen=null;for(const c of candidates){const ground=surfaceRoundGround(world,c.n);if(!ground)continue;const p=vadd(ground,vscale(vnorm(ground),2.5));if(!volumeCanOccupy(world,p))continue;chosen={...c,p};break;}assert.ok(chosen,'actual low exterior terrain');player.volumeActor=createVolumePlayer(world,{position:chosen.p});m.solarClock=chosen.clock;const raw=serializeVolumeMatch(m);
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('valleyFixture')){localStorage.setItem('ashfall.volume.v2.151',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('valleyFixture','1');}`});await call('Page.navigate',{url:base+'/?seed=151'});
 const p=await until(async()=>{const p=await state();return p?.metrics?.chunks>=30&&await get('v.session&&s.snapshot&&v.natureMetrics?.views>100&&v.frameDepth<12&&v.camera.cutaway<.05')&&p;},'actual low exterior valley',700);await wait(800);const meta=await get('({nominal:v.world.radius-Math.hypot(...v.actor.position),depth:v.frameDepth,clock:s.snapshot.solarClock,star:v.camera.starDirection,cut:v.camera.cutaway,status:document.querySelector("#game-status").textContent,gl:v.renderer.metrics.gl,phaserGl:s.game.renderer.gl.getError()})');assert.ok(meta.nominal>50&&meta.depth<12&&meta.cut<.05);assert.equal(meta.gl,0);assert.equal(meta.phaserGl,0);await shot('01-valley-surface');assert.deepEqual(errors,[]);console.log('VOLUME_LOW_VALLEY_PASS',JSON.stringify({chosen,meta,errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
