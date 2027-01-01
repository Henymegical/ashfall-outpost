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
import {prismSporeTell,prismSporeLobes} from '../shared/simulation/volume-prism-spore.js';
import {lineClearVolume} from '../shared/simulation/volume-combat.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'ore',out=resolve('.dot-reports/volume-prism-encounter-'+label),chrome=process.env.CHROME_PATH;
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


 const seed=7,match=createMatch(0,seed,{volume:true}),player=addPlayer(match,'local'),world=match.volumeWorld,profile=CAVE_CREATURES.prism,origin=createVolumePlayer(world,{position:world.mouth.chamber});
 const aim=vadd(vscale(origin.frame.forward,Math.cos(3*Math.PI/8)),vscale(origin.frame.right,Math.sin(3*Math.PI/8))),path=previewCaveLockedCharge(world,origin.position,aim,CAVE_CREATURES.crusher);
 const candidate=path.points.find(p=>vlength(vsub(p,origin.position))>=125&&vlength(vsub(p,origin.position))<=160);assert.ok(candidate&&volumeCanOccupy(world,candidate));player.volumeActor=createVolumePlayer(world,{position:candidate});player.health=100;
 const lift=p=>vadd(p,vscale(vnorm(p),12));assert.ok(lineClearVolume(world,lift(origin.position),lift(player.volumeActor.position)));
 const raw=serializeVolumeMatch(match);raw.combat.enemies.push({awake:true,id:'qa-prism-encounter',kind:'prism',cave:true,raid:false,position:origin.position,home:origin.position,health:profile.hp,maxHp:profile.hp,direction:aim,walkPhase:0});
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('prismFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('prismFixture','1');}
 const qaPost=Worker.prototype.postMessage;Worker.prototype.postMessage=function(message,...args){const result=qaPost.call(this,message,...args);if(message?.kind==='init'&&message.raw?.combat?.enemies?.some(e=>e.id==='qa-prism-encounter')&&!window.__qaPrismWorker){window.__qaPrismWorker=this;qaPost.call(this,{kind:'pause',value:true});this.addEventListener('message',event=>{const e=event.data?.kind==='snapshot'&&event.data.data?.volumeEnemies?.['qa-prism-encounter'];if(e?.phase==='windup'&&e.attackType==='spore'&&!window.__qaPrismFreeze){window.__qaPrismFreeze=true;qaPost.call(this,{kind:'pause',value:true});}else if(e?.phase==='recover'&&e.attackType==='spore'&&window.__qaPrismFreeze&&!window.__qaPrismRecovery){window.__qaPrismRecovery=true;qaPost.call(this,{kind:'pause',value:true});}});}return result;};`});await call('Page.navigate',{url:base+'/?seed=7'});
 const get=expression=>evaluate(`(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return ${expression};})()`);
 await until(()=>get('v.session&&s.snapshot&&v.renderer.metrics.chunks>=4'),'actual cave loaded',350);assert.ok(await evaluate('Boolean(window.__qaPrismWorker)'));const yaw=await get('v.orbit.yaw');await call('Input.dispatchKeyEvent',{type:'keyDown',key:'e',code:'KeyE',windowsVirtualKeyCode:69});await wait(100);await call('Input.dispatchKeyEvent',{type:'keyUp',key:'e',code:'KeyE',windowsVirtualKeyCode:69});await until(()=>get('v.orbit.yaw===v.orbit.target&&v.orbit.yaw!=='+yaw),'turn physical camera toward prism',350);await get('(v.session.setPaused(false),true)');
 const warning=await until(()=>get(`(()=>{const e=s.snapshot?.volumeEnemies?.['qa-prism-encounter'],o=s.children.list.find(x=>x.volumeLast?.id==='qa-prism-encounter'),p=o?.prismTell;if(!e||!p||e.phase!=='windup'||e.attackType!=='spore'||p.drawn<6)return null;return {phase:e.phase,aim:e.aim,position:e.position,drawn:p.drawn,lobes:p.lobes.map(l=>({direction:l.direction,distance:l.distance})),time:s.snapshot.time,gl:v.renderer.metrics.gl};})()`),'actual locked prism tell',400);
 assert.equal(warning.lobes.length,3);assert.ok(warning.lobes.every(l=>l.distance>20));await shot('01-three-lobe-warning');await get('(v.session.setPaused(false),true)');
 const recovered=await until(()=>get(`(()=>{const e=s.snapshot?.volumeEnemies?.['qa-prism-encounter'],o=s.children.list.find(x=>x.volumeLast?.id==='qa-prism-encounter');if(!e||e.phase!=='recover'||e.exposedUntil<=s.snapshot.time)return null;return {exposed:e.exposedUntil-s.snapshot.time,shots:Object.values(s.snapshot.volumeShots??{}).filter(x=>x.kind==='prism-spore').map(x=>x.direction),gl:v.renderer.metrics.gl,health:v.actor.health};})()`),'actual spore release and exposure',350);
 assert.equal(recovered.shots.length,3);const intended=prismSporeLobes(warning.position,warning.aim);assert.ok(recovered.shots.every((d,i)=>vlength(vsub(d,intended[i]))<.02));assert.ok(recovered.exposed>500);assert.equal(errors.length,0);await shot('02-spores-and-exposure');console.log('PRISM_ENCOUNTER_BROWSER_PASS',JSON.stringify({warning,recovered,errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
