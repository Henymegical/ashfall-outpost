import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {vadd,vscale,vnorm,vsub,vdot} from '../shared/simulation/planet-volume.js';
import {createVolumePlayer} from '../shared/simulation/planet-volume-player.js';
import {physicalVolumeGridGround,radialToVolumeGrid,volumeDistanceToFootprint} from '../shared/simulation/volume-grid.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'slide',out=resolve('.dot-reports/volume-slide-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'exostratum-volume-slide-'));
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
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const state=()=>evaluate(`(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v?.session||!s.snapshot)return null;const p=s.snapshot.volumeActors[v.session.playerId],e=document.querySelector('#game-version'),r=e.getBoundingClientRect();return {position:p.position,travel:p.travel,ack:p.ack,health:p.health,core:s.snapshot.coreHealth,yaw:v.yaw,label:e.textContent,rect:{x:r.x,bottom:r.bottom,width:r.width},height:innerHeight}})()`);
 const until=async(fn,label,max=200)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 // The only fixture is a legal saved start beside the actual core.
 // All following movement is real D key input to the authoritative worker.
 const match=createMatch(0,7,{volume:true}),player=addPlayer(match,'local'),world=match.volumeWorld,core=match.units.find(p=>p.kind==='relay'),x=core.x+32,y=core.y-11;
 const ground=physicalVolumeGridGround(world,x,y,{accurate:true}),pos=vadd(ground,vscale(vnorm(ground),3)),target=physicalVolumeGridGround(world,x+80,y+60,{accurate:true}),up=vnorm(pos),delta=vsub(target,pos),heading=vnorm(vsub(delta,vscale(up,vdot(delta,up)))),frame=planetTangentBasis(pos,heading),yaw=-Math.PI/6,forward=vadd(vscale(heading,Math.sin(yaw)),vscale(frame.right,-Math.cos(yaw)));
 player.volumeActor=createVolumePlayer(world,{position:pos,forward});const raw=serializeVolumeMatch(match),expectedVersion=JSON.parse(await readFile(resolve('package.json'),'utf8')).version,expectedCommit=process.env.EXPECTED_COMMIT??(()=>{try{return execFileSync('git',['rev-parse','--short=7','HEAD'],{encoding:'utf8'}).trim();}catch{return 'dev';}})();
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('slideFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('slideFixture','1');}`});await call('Page.navigate',{url:base+'/?seed=7'});
 const start=await until(async()=>{const s=await state();return s?.position&&s?.label&&s;},'real sphere and HUD');const before=radialToVolumeGrid(start.position);assert.equal(start.label,expectedVersion+' · '+expectedCommit);assert.ok(start.rect.x<20&&start.rect.bottom>start.height-20&&start.rect.width>40);assert.ok(Math.abs(start.yaw-yaw)<.01);assert.ok(Math.abs(before.x-x)<3&&Math.abs(before.y-y)<3);await shot('01-core-before-slide');
 await call('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyD',key:'d',windowsVirtualKeyCode:68});
 let closest=Infinity,samples=0;try{
 const slid=await until(async()=>{const s=await state();if(!s)return null;const p=radialToVolumeGrid(s.position),distance=volumeDistanceToFootprint(s.position,core,world.radius);closest=Math.min(closest,distance);samples++;assert.ok(distance>=8.995,'authoritative actor never penetrates core');return p.x-before.x>=60&&{s,p,distance};},'single D key slides along real core edge',120);assert.ok(slid.p.y-before.y<5&&slid.s.health===100&&slid.s.core===150);console.log('VOLUME_SLIDE_PASS',JSON.stringify({before,after:slid.p,advance:slid.p.x-before.x,inward:slid.p.y-before.y,closest,samples,ack:slid.s.ack,label:slid.s.label}));await shot('02-slid-along-core');
 }finally{await call('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyD',key:'d',windowsVirtualKeyCode:68}).catch(()=>{});}
 assert.deepEqual(errors,[]);
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
