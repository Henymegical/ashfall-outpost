import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {createMatch,addPlayer,stepMatch} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {startVolumeRaid,volumeHaulIndustrialActive} from '../shared/simulation/volume-combat.js';
import {baseThreat} from '../shared/simulation/surface-ecology.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'ore',out=resolve('.dot-reports/volume-raid-return-'+label),chrome=process.env.CHROME_PATH;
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


 const raw=JSON.parse(await readFile(process.argv[4],'utf8')),mode=process.argv[5]||'surface',match=createMatch(0,raw.seed,{volume:true,raw});addPlayer(match,'local');
 if(mode==='surface-warning'){
  stepMatch(match,50);const threat=baseThreat(match.units,match.volumeCombat.noise,{volume:true,haulActive:volumeHaulIndustrialActive(match)}),rate=Math.max(.4,Math.min(2,(threat.activity+Math.min(match.volumeCombat.noise,15)*.12)/1.5));
  assert.ok(threat.activity>=.6,'real active industrial pressure');
  // Isolated UI test fixture only: place authority's existing exposure clock
  // 20 seconds before a raid. No change to campaign progression or resources.
  match.volumeCombat.raidClock=threat.interval-rate*20000;
 }else assert.ok(startVolumeRaid(match),'actual authoritative raid');
 const fixture=serializeVolumeMatch(match),trail=mode==='cave-known'?{known:true,surface:raw.haul.points[0],points:raw.haul.points}:null;
 if(trail)assert.ok(trail.points.length>=3&&trail.points.every(p=>Array.isArray(p)&&p.length===3),'existing physically laid route as isolated notebook fixture');
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('returnFixture')){localStorage.setItem('ashfall.volume.v2.${raw.seed}',${JSON.stringify(JSON.stringify(fixture))});${trail?'localStorage.setItem("ashfall.cave-trail.v1.'+raw.seed+'",'+JSON.stringify(JSON.stringify(trail))+');':''}sessionStorage.setItem('returnFixture','1');}
 const qaPost=Worker.prototype.postMessage;Worker.prototype.postMessage=function(message,...args){const result=qaPost.call(this,message,...args);if(message?.kind==='init'&&message.raw?.combat&&!window.__qaReturnWorker){window.__qaReturnWorker=this;qaPost.call(this,{kind:'pause',value:true});}return result;};`});await call('Page.navigate',{url:base+'/?seed='+raw.seed});
 const capture=()=>evaluate(`(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet,n=document.querySelector('#volume-raid-status');if(!s?.snapshot||!v||!n||n.hidden||!(n.textContent.includes('Атака')||n.textContent.includes('Фауна приближается')))return null;return {text:n.textContent,depth:v.frameDepth,phase:s.snapshot.phase,mapVisible:!document.querySelector('#volume-cave-map')?.hidden,trail:v.caveReturnTrail?.(),focus:s.snapshot.raidFocus};})()`);
 let observed;
 if(mode==='surface-warning'){
  await until(()=>evaluate('Boolean(window.__qaReturnWorker)'),'worker ready',350);
  await evaluate('window.__qaReturnWorker.postMessage({kind:"pause",value:false})');
  observed=await until(capture,'actual distant surface warning before 12 s',350);await evaluate('window.__qaReturnWorker.postMessage({kind:"pause",value:true})');
  assert.equal(observed.phase,'prepare');const seconds=Number(observed.text.match(/приближается · (\d+) с/)?.[1]);assert.ok(seconds>12&&seconds<=24,'the actual notice precedes previous fixed 12 seconds');
 }else {observed=await until(capture,'actual raid notice',350);assert.equal(observed.phase,'wave');}
 if(mode==='surface'||mode==='surface-warning'){assert.ok(observed.depth<22);assert.match(observed.text,/ядро [↑↗→↘↓↙←↖] [0-9]+ м/);}
 else if(mode==='cave-known'){assert.ok(observed.depth>=22);assert.match(observed.text,/До цели по журналу ≈ [0-9]+ м/);assert.ok(observed.trail.known);const button=await until(()=>evaluate(`(()=>{const b=document.querySelector('.volume-cave-map-toggle');return b&&b.getAttribute('aria-expanded')==='true'&&!b.closest('section').hidden})()`),'visible cave notebook',350);assert.ok(button);await evaluate('document.querySelector(".volume-cave-map-toggle").click()');await wait(300);observed=await capture();assert.match(observed.text,/До цели по журналу/);assert.equal(await evaluate('document.querySelector(".volume-cave-map-toggle").getAttribute("aria-expanded")'),'false');}
 else {assert.ok(observed.depth>=22);assert.match(observed.text,/обратный путь не записан/);}
 assert.equal(errors.length,0);await shot('01-raid-return');console.log('RAID_RETURN_BROWSER_PASS',JSON.stringify({mode,...observed}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
