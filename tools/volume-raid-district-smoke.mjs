import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {startVolumeRaid,lineClearVolume} from '../shared/simulation/volume-combat.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'ore',out=resolve('.dot-reports/volume-raid-district-'+label),chrome=process.env.CHROME_PATH;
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


 const raw=JSON.parse(await readFile(process.argv[4],'utf8')),match=createMatch(0,raw.seed,{volume:true,raw});addPlayer(match,'local');assert.ok(startVolumeRaid(match),'actual authoritative raid');
 const fixture=serializeVolumeMatch(match);
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('districtFixture')){localStorage.setItem('ashfall.volume.v2.${raw.seed}',${JSON.stringify(JSON.stringify(fixture))});sessionStorage.setItem('districtFixture','1');}
 const qaPost=Worker.prototype.postMessage;Worker.prototype.postMessage=function(message,...args){const result=qaPost.call(this,message,...args);if(message?.kind==='init'&&message.raw?.combat?.raidFocus&&!window.__qaDistrictWorker){window.__qaDistrictWorker=this;qaPost.call(this,{kind:'pause',value:true});}return result;};`});await call('Page.navigate',{url:base+'/?seed='+raw.seed});
 const capture=()=>evaluate(`(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet,n=document.querySelector('#volume-raid-status');if(!s?.snapshot||!v||!n||n.hidden||!n.textContent.includes('Промоборудование'))return null;return {text:n.textContent,severity:n.dataset.defence,focus:s.snapshot.raidFocus,core:s.snapshot.coreHealth,gl:v.renderer.metrics.glErrors,phase:s.snapshot.phase};})()`);
 await until(capture,'real district raid notice',350);await evaluate('window.__qaDistrictWorker?.postMessage({kind:"pause",value:false})');const observed=await until(async()=>{const r=await capture();return r&&/угроз [1-9]/.test(r.text)?r:null;},'restored actual raid creatures',350);await evaluate('window.__qaDistrictWorker?.postMessage({kind:"pause",value:true})');assert.equal(observed.phase,'wave');assert.equal(observed.core,150);assert.ok(observed.text.includes('Минимум турелей рядом'));assert.equal(errors.length,0);await shot('01-raid-district');console.log('DISTRICT_BROWSER_PASS',JSON.stringify(observed));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
