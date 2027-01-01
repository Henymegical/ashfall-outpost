import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {vadd,vscale,vnorm} from '../shared/simulation/planet-volume.js';
import {volumeUnitCenter} from '../shared/simulation/volume-grid.js';
import {volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {surfaceProfile} from '../shared/simulation/surface-ecology.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'ore',out=resolve('.dot-reports/volume-fauna-integrity-'+label),chrome=process.env.CHROME_PATH;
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


 const match=createMatch(0,7,{volume:true}),player=addPlayer(match,'local'),world=match.volumeWorld;const raw=serializeVolumeMatch(match);
 // Isolated fixture: actual legal surface positions, normal moving AI and
 // ordinary camera. No painted test creature or fake frame.
 for(const [i,[kind,x,y]] of [['grazer',3328,3168],['skitter',3392,3008],['shellback',3136,2656],['glider',2784,2592],['grazer',3456,2784],['skitter',2752,3392],['grazer',3648,3104]].entries()){
  const foot=volumeUnitCenter(world,{x,y,w:32,h:32},{accurate:true}),point=vadd(foot,vscale(vnorm(foot),2.3));if(!volumeCanOccupy(world,point))continue;const profile=surfaceProfile(kind);raw.combat.enemies.push({awake:true,id:'qa-fauna-'+i,kind,cave:false,raid:false,position:point,home:point,health:profile.health,maxHp:profile.health,direction:[1,0,0],walkPhase:0});}
 console.log('FAUNA_FIXTURE',JSON.stringify(raw.combat.enemies.map(e=>({id:e.id,kind:e.kind,position:e.position}))));
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('faunaFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('faunaFixture','1');}`});await call('Page.navigate',{url:base+'/?world=volume&seed=7&fog=off'});
 const get=expression=>evaluate(`(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return ${expression};})()`);
 const ready=()=>get("v.surfaceDepthReady&&v.renderer.metrics.chunks>=4&&s.children.list.filter(o=>o.volumeLast&&!o.volumeLast.cave&&o.visible&&o.alpha>.7&&o.volumeDepthGraphicsBound).length>=3");await until(ready,'actual moving fauna',500);
 for(let i=0;i<5;i++)await call('Input.dispatchMouseEvent',{type:'mouseWheel',x:640,y:390,deltaY:120,deltaX:0});await wait(700);
 const samples=[];
 async function capture(i){const meta=await get(`(()=>{const os=s.children.list.filter(o=>o.volumeLast&&!o.volumeLast.cave&&o.visible&&o.alpha>.65&&o.volumeDepthGraphicsInput&&o.x>90&&o.x<1190&&o.y>90&&o.y<560);window.__fauna=os;window.__faunaInputs=os.map(o=>o.volumeDepthGraphicsInput);window.__scene=s;s.scene.pause();return {camera:v.camera,actors:os.map(o=>({id:o.volumeLast.id,kind:o.volumeLast.kind,x:o.x,y:o.y,scale:o.scaleX,position:o.volumeRenderPosition??o.volumePosition,rawPosition:o.volumePosition,server:o.volumeLast.position,normal:o.volumeSupportNormal,alpha:o.alpha,moving:o.volumeLast.moving,commands:o.commandBuffer.length})),gl:s.game.renderer.gl.getError()};})()`);await wait(250);await shot(i+'-depth-on');await evaluate('window.__fauna.forEach(o=>o.volumeDepthGraphicsInput=null);true');await wait(200);await shot(i+'-depth-off');await evaluate('window.__fauna.forEach((o,j)=>{o.volumeDepthGraphicsInput=window.__faunaInputs[j];o.setVisible(false)});true');await wait(200);await shot(i+'-hidden');await evaluate('window.__fauna.forEach(o=>o.setVisible(true));window.__scene.scene.resume();true');await writeFile(join(out,i+'-meta.json'),JSON.stringify(meta));assert.equal(meta.gl,0);assert.ok(meta.actors.length>=2&&meta.actors.every(a=>a.commands>0));samples.push(meta);console.log('FAUNA_FRAME',i,JSON.stringify(meta));}
 for(let i=0;i<5;i++){await wait(450);await capture(i);await call('Input.dispatchKeyEvent',{type:'keyDown',key:'e',code:'KeyE',windowsVirtualKeyCode:69});await wait(110);await call('Input.dispatchKeyEvent',{type:'keyUp',key:'e',code:'KeyE',windowsVirtualKeyCode:69});await wait(550);if(i<4){await get('v.orbit.turn(1)');await until(()=>get('Math.abs(v.orbit.yaw-v.orbit.target)<.1'),'orbit settled',400);}}
 assert.ok(new Set(samples.map(m=>Math.round(m.camera.yaw*180/Math.PI)%360)).size>=4);assert.ok(samples.some(m=>m.actors.some(a=>a.moving)));assert.deepEqual(errors,[]);console.log('FAUNA_INTEGRITY_PASS',JSON.stringify({frames:samples.length,animals:samples.reduce((n,m)=>n+m.actors.length,0)}));
 }finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
