import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {vadd,vscale,vnorm,vsub,vlength} from '../shared/simulation/planet-volume.js';
import {createVolumePlayer,volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {CAVE_CREATURES} from '../shared/simulation/cave-creatures.js';
import {previewCaveLockedCharge} from '../shared/simulation/volume-cave-charge.js';
import {lineClearVolume} from '../shared/simulation/volume-combat.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'ore',out=resolve('.dot-reports/volume-crusher-encounter-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'exostratum-volume-fog-'));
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


 const seed=7,match=createMatch(0,seed,{volume:true}),player=addPlayer(match,'local'),world=match.volumeWorld,profile=CAVE_CREATURES.crusher,origin=createVolumePlayer(world,{position:world.mouth.chamber});
 const aim=vadd(vscale(origin.frame.forward,Math.cos(3*Math.PI/8)),vscale(origin.frame.right,Math.sin(3*Math.PI/8))),path=previewCaveLockedCharge(world,origin.position,aim,profile);assert.ok(path?.wall&&path.travel>115);
 const candidate=path.points.find(p=>vlength(vsub(p,origin.position))>114&&vlength(vsub(p,origin.position))<155);assert.ok(candidate&&volumeCanOccupy(world,candidate));player.volumeActor=createVolumePlayer(world,{position:candidate});player.health=100;
 const lift=p=>vadd(p,vscale(vnorm(p),12));assert.ok(lineClearVolume(world,lift(origin.position),lift(player.volumeActor.position)));
 // Isolated fixture instantiates one existing rare creature in a real cave,
 // not a painted mockup. The actual worker owns targeting, clock and charge.
 const raw=serializeVolumeMatch(match);raw.combat.enemies.push({awake:true,id:'qa-crusher-encounter',kind:'crusher',cave:true,raid:false,position:origin.position,home:origin.position,health:profile.hp,maxHp:profile.hp,direction:aim,walkPhase:0});
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('crusherFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('crusherFixture','1');}
 // The fixture uses the real local worker pause command during the slow
 // software renderer's startup, then freezes the first actual charge
 // warning (no injected AI phase, no simulation time or HP modification).
 const qaPost=Worker.prototype.postMessage;Worker.prototype.postMessage=function(message,...args){const result=qaPost.call(this,message,...args);if(message?.kind==='init'&&message.raw?.combat?.enemies?.some(e=>e.id==='qa-crusher-encounter')&&!window.__qaCrusherWorker){window.__qaCrusherWorker=this;qaPost.call(this,{kind:'pause',value:true});this.addEventListener('message',event=>{const e=event.data?.kind==='snapshot'&&event.data.data?.volumeEnemies?.['qa-crusher-encounter'];if(e?.phase==='windup'&&e.attackType==='charge'&&!window.__qaCrusherFreeze){window.__qaCrusherFreeze=true;qaPost.call(this,{kind:'pause',value:true});}else if(e?.phase==='recover'&&e.attackType==='charge'&&window.__qaCrusherFreeze&&!window.__qaCrusherRecovery){window.__qaCrusherRecovery=true;qaPost.call(this,{kind:'pause',value:true});}});}return result;};`});await call('Page.navigate',{url:base+'/?seed=7'});
 const get=expression=>evaluate(`(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return ${expression};})()`);
 const tell=()=>get(`(()=>{const e=s.snapshot?.volumeEnemies?.['qa-crusher-encounter'],o=s.children.list.find(x=>x.volumeLast?.id==='qa-crusher-encounter'),p=o?.chargeTell;if(!e||!p?.preview||e.phase!=='windup'||e.attackType!=='charge'||p.drawn<2||!o.visible)return null;return {phase:e.phase,aim:e.aim,position:e.position,time:s.snapshot.time,until:e.windupUntil,drawn:p.drawn,path:p.preview.points,wall:p.preview.wall,travel:p.preview.travel,health:s.snapshot.health??v.actor.health,gl:v.renderer.metrics.gl};})()`);
 const debug=()=>get(`(()=>{const e=s.snapshot?.volumeEnemies?.['qa-crusher-encounter'],o=s.children.list.find(x=>x.volumeLast?.id==='qa-crusher-encounter');return {time:s.snapshot?.time,position:v.actor.position,depth:v.frameDepth,enemy:e,view:o?{visible:o.visible,alpha:o.alpha,x:o.x,y:o.y,drawn:o.chargeTell?.drawn,preview:o.chargeTell?.preview&&{travel:o.chargeTell.preview.travel,wall:o.chargeTell.preview.wall,points:o.chargeTell.preview.points.length}}:null,gl:v.renderer.metrics.gl,health:v.actor.health,phase:s.snapshot?.phase}})()`);
 const ready=await until(()=>get('v.session&&s.snapshot&&v.renderer.metrics.chunks>=4'),'actual cave loaded',350);assert.ok(await evaluate('Boolean(window.__qaCrusherWorker)'));console.log('CRUSHER_READY',JSON.stringify(await debug()));await shot('00-actual-cave');await get('(v.session.setPaused(false),true)');let checks=0;
 const warning=await until(async()=>{const r=await tell();if(++checks%20===0)console.log('CRUSHER_WAIT',JSON.stringify(await debug()));return r;},'actual crusher windup and same physical drawn corridor',350);await get('(v.session.setPaused(true),true)');await wait(300);const frozen=await tell();const active=frozen??warning;assert.ok(active.drawn>=2&&active.path.length>=5&&active.gl===0);await shot('01-crusher-actual-windup');console.log('CRUSHER_WARNING',JSON.stringify({drawn:active.drawn,wall:active.wall,travel:active.travel,points:active.path.length,gl:active.gl,camera:await get('v.camera.pitch')}));
 await get('(v.session.setPaused(false),true)');
 const recovered=await until(()=>get(`(()=>{const e=s.snapshot?.volumeEnemies?.['qa-crusher-encounter'],o=s.children.list.find(x=>x.volumeLast?.id==='qa-crusher-encounter');return e?.phase==='recover'&&e.exposedUntil>s.snapshot.time&&o?.chargeWeak?{position:e.position,exposed:e.exposedUntil-s.snapshot.time,health:v.actor.health,gl:v.renderer.metrics.gl,weak:o.chargeWeak}:null})()`),'actual wall/normal recovery plus rendered weak-point marker',500);await get('(v.session.setPaused(true),true)');await wait(250);await shot('02-crusher-exposed');assert.equal(recovered.gl,0);assert.ok(recovered.exposed>0);assert.ok(vlength(vsub(recovered.position,active.path.at(-1)))<30,'actual endpoint stays near bounded physical warning');assert.deepEqual(errors,[]);console.log('VOLUME_CRUSHER_ENCOUNTER_PASS',JSON.stringify({warning:{...active,path:active.path.length},recovered,errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
