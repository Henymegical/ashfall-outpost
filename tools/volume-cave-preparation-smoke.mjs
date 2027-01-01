import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'ore',out=resolve('.dot-reports/volume-cave-preparation-'+label),chrome=process.env.CHROME_PATH;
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


 const raw=JSON.parse(await readFile(process.argv[4],'utf8'));
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('readyFixture')){localStorage.setItem('ashfall.volume.v2.${raw.seed}',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('readyFixture','1');}
 const send=Worker.prototype.postMessage;let delayed=false;Worker.prototype.postMessage=function(message,...args){if(!delayed&&Number.isFinite(message?.height)&&Array.isArray(message?.position)&&message?.token){delayed=true;window.__sectionDelayed=true;setTimeout(()=>send.call(this,message,...args),5000);return;}return send.call(this,message,...args);};`});await call('Page.navigate',{url:base+'/?seed='+raw.seed+'&caveCamera=cut'});
 const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return "+expression+"})()");
 const read=()=>get('({depth:v.frameDepth,cut:v.camera?.cutaway,position:[...v.actor.position],ready:!!v.renderer.aperture?.mask,pending:v.renderer.metrics.sectionVisualPending,billboards:v.renderer.metrics.depthBillboards.drawn,ore:v.renderer.metrics.ore.drawCalls,particles:v.renderer.metrics.particles.drawn,local:v.renderer.isSectionVisible(v.actor.position,v.camera),haul:v.haulRenderMetrics,gl:v.renderer.metrics.gl,player:s.player.visible,trail:v.caveMapMetrics})');
 const loading=await until(async()=>{const r=await read();return r&&r.depth>100&&r.cut>.9&&r.pending&&r;},'deliberately delayed actual connected section',400);
 assert.ok(await evaluate('window.__sectionDelayed'));assert.equal(loading.billboards,0);assert.equal(loading.ore,0);assert.equal(loading.particles,0);assert.equal(loading.player,true);assert.equal(loading.gl,0);await shot('01-preparing-no-floating-art');
 const ready=await until(async()=>{const r=await read();return r?.ready&&!r.pending&&r.billboards>3&&r.haul?.segments>0&&r;},'real section complete, actual flora and physical cable return',500);
 assert.ok(ready.billboards>3&&ready.ore>0);assert.equal(ready.gl,0);assert.ok(Math.hypot(...ready.position.map((v,i)=>v-loading.position[i]))<5);assert.equal(errors.length,0);await shot('02-actual-section-ready');
 console.log('CAVE_SECTION_READINESS_BROWSER_PASS',JSON.stringify({pending:loading,ready,errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
