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
import {wardenResonanceBand,wardenResonanceContains} from '../shared/simulation/volume-warden-resonance.js';
import {lineClearVolume} from '../shared/simulation/volume-combat.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'ore',out=resolve('.dot-reports/volume-warden-encounter-'+label),chrome=process.env.CHROME_PATH;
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



 const seed=7,match=createMatch(0,seed,{volume:true}),player=addPlayer(match,'local'),world=match.volumeWorld,profile=CAVE_CREATURES.warden;
 // Both positions rest on actual generated chamber floors. Starting in the
 // chamber center would drop the guardian onto a different radial level.
 const origin=createVolumePlayer(world,{position:[789.6253211360096,128.4406095207377,2675.846031682036]}),candidate=[755.7450990399137,42.08788314552045,2702.684924753003],aim=vnorm(vsub(candidate,origin.position));
 const lift=p=>vadd(p,vscale(vnorm(p),12)),outer=wardenResonanceBand(profile,'resonance-outer');
 assert.ok(wardenResonanceContains(origin.position,candidate,outer)&&volumeCanOccupy(world,origin.position)&&volumeCanOccupy(world,candidate)&&lineClearVolume(world,lift(origin.position),lift(candidate)));player.volumeActor=createVolumePlayer(world,{position:candidate});player.health=100;
 const raw=serializeVolumeMatch(match);raw.combat.enemies.push({awake:true,id:'qa-warden-encounter',kind:'warden',cave:true,raid:false,position:origin.position,home:origin.position,health:profile.hp,maxHp:profile.hp,direction:aim,walkPhase:0});
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('wardenFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('wardenFixture','1');}
 const qaPost=Worker.prototype.postMessage;Worker.prototype.postMessage=function(message,...args){const result=qaPost.call(this,message,...args);if(message?.kind==='init'&&message.raw?.combat?.enemies?.some(e=>e.id==='qa-warden-encounter')&&!window.__qaWardenWorker){window.__qaWardenWorker=this;qaPost.call(this,{kind:'pause',value:true});this.addEventListener('message',event=>{const e=event.data?.kind==='snapshot'&&event.data.data?.volumeEnemies?.['qa-warden-encounter'];if(!e)return;const phase=e.phase==='windup'?e.attackType:e.phase==='recover'&&e.attackType==='resonance-outer'?'recover':null;if(!phase||!['resonance-inner','resonance-outer','recover'].includes(phase))return;window.__qaWardenPhases??=[];if(!window.__qaWardenPhases.includes(phase)){window.__qaWardenPhases.push(phase);qaPost.call(this,{kind:'pause',value:true});}});}return result;};`});await call('Page.navigate',{url:base+'/?seed=7'});
 const get=expression=>evaluate(`(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return ${expression};})()`);
 const status=()=>get("(()=>{const e=s.snapshot?.volumeEnemies?.['qa-warden-encounter'],o=s.children.list.find(x=>x.volumeLast?.id==='qa-warden-encounter');return {phase:e?.phase,type:e?.attackType,time:s.snapshot?.time,position:v.actor.position,enemy:e?.position,drawn:o?.wardenTell?.drawn??0,lines:o?.wardenTell?.lines?.length??0,band:o?.wardenTell?.band,health:v.actor.health,snapshotHealth:s.snapshot?.health,warning:v.combatWarning,weak:o?.chargeWeak??false,exposed:e?.exposedUntil??0,visible:o?.visible??false,gl:v.renderer.metrics.gl};})()");
 const turn=async()=>{const yaw=await get('v.orbit.yaw');await call('Input.dispatchKeyEvent',{type:'keyDown',key:'e',code:'KeyE',windowsVirtualKeyCode:69});await wait(100);await call('Input.dispatchKeyEvent',{type:'keyUp',key:'e',code:'KeyE',windowsVirtualKeyCode:69});await until(()=>get('v.orbit.yaw===v.orbit.target&&v.orbit.yaw!=='+yaw),'orbit to see committed guardian',160);};
 const observe=async type=>{for(let angle=0;angle<4;angle++){for(let i=0;i<30;i++){const e=await status();if(e.type===type&&e.phase==='windup'&&e.visible&&e.drawn>0)return e;await wait(120);}console.log('WARDEN_ANGLE',angle,JSON.stringify(await status()));await turn();}throw Error('Guardian warning not visible from any tested angle: '+JSON.stringify(await status()));};
 await until(()=>get('v.session&&s.snapshot&&v.renderer.metrics.chunks>=4'),'actual cave loaded',350);assert.ok(await evaluate('Boolean(window.__qaWardenWorker)'));await get('(v.session.setPaused(false),true)');
 const first=await observe('resonance-inner');assert.equal(first.health,100);assert.equal(first.band.min,0);assert.ok(first.warning?.includes('внутренняя'));await shot('01-inner-warning');
 await get('(v.session.setPaused(false),true)');const second=await observe('resonance-outer');assert.equal(second.health,100);assert.ok(second.band.min>0);assert.ok(second.warning?.includes('внешняя'));await shot('02-outer-warning');
 await get('(v.session.setPaused(false),true)');const recovered=await until(async()=>{const s=await status();return s.phase==='recover'&&s.type==='resonance-outer'&&s.exposed>s.time&&s;},'actual second band and recovery',400);
 console.log('WARDEN_RESULT',JSON.stringify({first,second,recovered}));assert.ok((recovered.snapshotHealth??recovered.health)<100&&(recovered.snapshotHealth??recovered.health)>65);assert.ok(recovered.gl===0);assert.equal(errors.length,0);await shot('03-exposed-guardian');console.log('WARDEN_ENCOUNTER_BROWSER_PASS',JSON.stringify({first,second,recovered,errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
