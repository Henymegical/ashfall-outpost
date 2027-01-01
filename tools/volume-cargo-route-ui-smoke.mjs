import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {unit} from '../shared/simulation/factory.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-cargo-route-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'exostratum-volume-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png'};
const server=createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://localhost').pathname,f=resolve(root,'.'+decodeURIComponent(path==='/'?'/index.html':path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}let data=await readFile(f);
 if(/[/\\]assets[/\\]index-[^/\\]+\.js$/.test(f))data=Buffer.from(data.toString('utf8').replace(/new ([\w$]+)\.Game\(\{type:\1\.AUTO,parent:"game"/,'window.__ashTestGame=new $1.Game({type:$1.AUTO,parent:"game"'));
 res.setHeader('content-type',mime[extname(f)]||'application/octet-stream');res.end(data);
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const reserve=createServer();await new Promise(r=>reserve.listen(0,'127.0.0.1',r));const debugPort=reserve.address().port;await new Promise(r=>reserve.close(r));
const browser=spawn(chrome,['--headless=new',...(process.env.VOLUME_GPU_QA==='1'&&process.platform==='win32'?['--enable-gpu','--use-angle=d3d11']:[]),'--remote-debugging-port='+debugPort,'--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{stdio:'ignore',windowsHide:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let socket;
try{
 console.log('browser launched');let port;for(let i=0;i<200;i++){try{const r=await fetch('http://127.0.0.1:'+debugPort+'/json/version');if(r.ok){port=debugPort;break;}}catch{}await wait(250);}assert.ok(port);if(process.env.VOLUME_GPU_QA==='1')await volumeBrowserGpu(port);console.log('CDP ready');const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});let id=0;const pending=new Map(),errors=[];
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.consoleAPICalled'&&['warning','error'].includes(m.params.type)){console.log('CONSOLE',m.params.args.map(a=>a.value??a.description).join(' '));}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);console.log('JSERROR',errors.at(-1));}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},60000).unref();});
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return "+expression+"})()");
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 const until=async(fn,label,max=400)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const pointer=async(p,type='mouseMoved',extra={})=>call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...extra});
 const units=[unit('relay',2880,3040),unit('crate',3136,3072),unit('machine',3008,2944),unit('belt',3104,3008,0),unit('belt',3136,3008,1),unit('belt',3136,3040,1)];
 units[1].ore=120;units[3].metal=1;units[3].elapsed=0;
 const fixture={version:2,seed:7,units:units.map(p=>({...p,volumeGrid:true})),powerOverride:true};
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('cargoRouteFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(fixture))});sessionStorage.setItem('cargoRouteFixture','1');}`});
 await call('Page.navigate',{url:base+'/?seed=7'});
 await until(()=>get("s.units.length===6&&s.units.every(p=>p.view?.gpuMesh&&p.powered)"),'factory ready');
 const find=(kind,x,y)=>get(`s.units.find(p=>p.kind===${JSON.stringify(kind)}&&p.x===${x}&&p.y===${y})?.id`);
 const source=await find('belt',3104,3008),last=await find('belt',3136,3040),crate=await find('crate',3136,3072);assert.ok(source&&last&&crate);
 const open=async id=>{if(await get('s.inBag'))await evaluate('document.querySelector("#close").click()');const p=await get(`(()=>{const p=s.units.find(p=>p.id===${JSON.stringify(id)});return {x:p.view.x,y:p.view.y};})()`);let target=null;
  for(const [dx,dy] of [[0,0],[0,-4],[0,-8],[0,-14],[0,-22],[-10,0],[10,0],[-8,-12],[8,-12]]){const pos={x:p.x+dx,y:p.y+dy};await pointer(pos);await wait(150);if(await get(`s.targetUnit()?.id===${JSON.stringify(id)}`)){target=pos;break;}}
  assert.ok(target,'actual physical unit is picked '+id);await pointer(target,'mousePressed',{button:'right',buttons:2,clickCount:1});await pointer(target,'mouseReleased',{button:'right',buttons:0,clickCount:1});await until(()=>get(`s.inBag&&s.openUnit?.id===${JSON.stringify(id)}`),'actual inspection opens '+id);};
 const route=()=>evaluate(`(()=>{const n=document.querySelector('#machine-route');return n&&!n.hidden?{status:n.dataset.status,tone:n.dataset.tone,title:n.querySelector('strong').textContent,detail:n.querySelector('small').textContent}:null})()`);
 const expect=async status=>until(async()=>{const r=await route();return r?.status===status&&r},'route '+status);
 await open(source);const full=await expect('full');assert.match(full.title,/заполнен/);assert.match(full.detail,/нет места/);await shot('01-full-receiver');
 // Actual player transfer, via the storage UI; the client may not write cargo.
 await open(crate);await evaluate("document.querySelector('[data-count=all]').click();document.querySelector('[data-resource=ore] [data-take]').click()");await until(()=>get(`s.units.find(p=>p.id===${JSON.stringify(crate)}).ore===0`),'authoritative warehouse emptied');
 await open(source);const healthy=await until(async()=>{const r=await route();return ['connected','empty'].includes(r?.status)&&r;},'line recovers after freeing warehouse');await until(()=>get(`s.units.find(p=>p.id===${JSON.stringify(crate)}).metal===1`),'real metal arrives through 3 belts');await expect('empty');await shot('02-restored-line');
 // Stop the actual end belt while the upstream panel remains open, with an
 // ordinary authoritative power command. Its state updates from snapshots.
 await get(`v.dispatch('power',{unitId:${JSON.stringify(last)}})`);const off=await expect('unpowered');assert.match(off.title,/нет питания/);await shot('03-power-fault');await get(`v.dispatch('power',{unitId:${JSON.stringify(last)}})`);await expect('empty');
 // A real rotate-body command reconnects a different face; the diagnosis must
 // follow the authority rather than a stale graph. Restore the direction.
 await get(`v.dispatch('rotate',{unitId:${JSON.stringify(last)},body:true})`);await expect('gap');await shot('04-gap');for(let i=0;i<3;i++){await get(`v.dispatch('rotate',{unitId:${JSON.stringify(last)},body:true})`);await wait(300);}await expect('empty');
 // At landscape phone size the route fits into the same scrollable panel.
 await call('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});await wait(500);await expect('empty');await evaluate(`document.querySelector('#machine-route').scrollIntoView({block:'center',inline:'nearest'})`);await wait(250);assert.ok(await evaluate(`(()=>{const n=document.querySelector('#machine-route'),r=n.getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&n.scrollWidth<=n.clientWidth+1;})()`));await shot('05-phone-route');
 assert.deepEqual(errors,[]);assert.equal(await get('v.renderer.metrics.gl'),0);console.log('VOLUME_CARGO_ROUTE_UI_PASS',JSON.stringify({full,healthy,off,delivered:true,restored:true,errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
