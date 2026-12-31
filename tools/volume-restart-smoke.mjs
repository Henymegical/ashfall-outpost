import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'restart',out=resolve('.dot-reports/volume-restart-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'ashfall-volume-restart-'));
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
 const state=()=>evaluate(`(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v?.session||!s.snapshot)return null;return {phase:s.snapshot.phase,core:s.snapshot.coreHealth,wave:s.snapshot.wave,seed:v.world.seed,edits:v.world.edits.size,stock:s.snapshot.stock,units:Object.keys(s.snapshot.units).length,resultHidden:document.querySelector('#game-result').hidden,saved:JSON.parse(localStorage.getItem('ashfall.volume.v2.7')),other:localStorage.getItem('ashfall.volume.v2.8'),trail:localStorage.getItem('ashfall.cave-trail.v1.7')}})()`);
 const until=async(fn,label,max=200)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 // This is a genuine serialized lost match, and a different seed's save must
 // survive restarting. No live user storage, no injected game-state mutation.
 const match=createMatch(0,7,{volume:true}),player=addPlayer(match,'local');match.coreHealth=0;match.phase='lost';match.wave=4;player.bag.stone=27;const raw=serializeVolumeMatch(match);
 const other=JSON.stringify(serializeVolumeMatch(createMatch(0,8,{volume:true}))),trail=JSON.stringify({surface:[0,0,3072],points:[[0,0,3030]],known:true});
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('restartFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(raw))});localStorage.setItem('ashfall.volume.v2.8',${JSON.stringify(other)});localStorage.setItem('ashfall.cave-trail.v1.7',${JSON.stringify(trail)});sessionStorage.setItem('restartFixture','1');}`});
 await call('Page.navigate',{url:base+'/?world=volume&seed=7'});
 const lost=await until(async()=>{const s=await state();return s?.phase==='lost'&&s.core===0&&!s.resultHidden&&s;},'saved defeated game');await shot('01-defeat');console.log('VOLUME_RESTART_BEFORE',JSON.stringify({phase:lost.phase,core:lost.core,wave:lost.wave,seed:lost.seed}));
 const button=await evaluate(`(()=>{const r=document.querySelector('#restart').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...button});await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...button});
 const fresh=await until(async()=>{const s=await state().catch(()=>null);return s&&s.phase==='prepare'&&s.core===150&&s.resultHidden&&s;},'fresh game after actual restart button',140);assert.equal(fresh.seed,7);assert.equal(fresh.wave,0);assert.equal(fresh.edits,0);assert.equal(fresh.other,other);assert.notEqual(fresh.saved?.phase,'lost');await shot('02-restarted');
 await evaluate('window.__ashTestGame.scene.getScenes(true)[0].saveProgress()');await wait(500);await call('Page.reload');const again=await until(async()=>{const s=await state().catch(()=>null);return s&&s.phase==='prepare'&&s.core===150&&s.resultHidden&&s;},'persistently healthy seed after reload');assert.equal(again.seed,7);assert.equal(again.other,other);assert.equal(again.saved?.coreHealth,150);assert.equal(again.saved?.phase,'prepare');assert.deepEqual(errors,[]);await shot('03-reloaded');console.log('VOLUME_RESTART_PASS',JSON.stringify({seed:again.seed,core:again.core,wave:again.wave,phase:again.phase,otherSeedUnchanged:again.other===other,errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
