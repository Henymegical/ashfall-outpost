import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-starter-journal-'+label),chrome=process.env.CHROME_PATH;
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
 let port;for(let i=0;i<200;i++){try{const r=await fetch('http://127.0.0.1:'+debugPort+'/json/version');if(r.ok){port=debugPort;break;}}catch{}await wait(250);}
 assert.ok(port);if(process.env.VOLUME_GPU_QA==='1')await volumeBrowserGpu(port);const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});let id=0;const pending=new Map(),errors=[];
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);console.log('JSERROR',errors.at(-1));}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},60000).unref();});
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return "+expression+"})()");
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 const state=()=>get("({position:v.actor.position,frame:v.actor.frame,depth:v.world.radius-Math.hypot(...v.actor.position),yaw:v.yaw,camera:v.camera,travel:v.actor.travel,edits:v.world.edits.size,phase:s.snapshot?.phase,core:s.snapshot?.coreHealth,health:v.actor.health,units:s.units.map(p=>({kind:p.kind,x:p.x,y:p.y,powered:p.powered})),metrics:v.renderer.metrics,mode:s.volumeMode,status:document.querySelector('#game-status').textContent})");
 const until=async(fn,label,max=400)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const press=async(code,down=true)=>call('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code:code.length===1?'Key'+code:code,key:code.length===1?code.toLowerCase():code,windowsVirtualKeyCode:code.length===1?code.charCodeAt(0):code==='Escape'?27:0});
 const tap=async(code)=>{await press(code);await press(code,false);await wait(130);};
 const pointer=async(p,type='mouseMoved',extra={})=>call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...extra});


 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 const seed=process.env.VOLUME_STARTER_SEED;assert.ok(!seed||/^\d+$/.test(seed));await call('Page.navigate',{url:base+'/'+(seed?'?seed='+seed:'')});
 const start=await until(()=>get("v.session&&s.snapshot?.worldMode==='volume'&&v.renderer.metrics.chunks>=8&&({seed:v.world.seed,mode:s.volumeMode,health:s.snapshot.players.local.health,core:s.snapshot.coreHealth,gl:v.renderer.metrics.gl})"),'ordinary root spherical session',700);
 assert.equal(await evaluate('location.search'),seed?'?seed='+seed:'');assert.equal(await evaluate('document.title'),'Exostratum');assert.ok(await evaluate("document.querySelector('.hud-terminal-header').textContent.includes('EXOSTRATUM')"));assert.equal(start.gl,0);await shot('00-fresh-world');console.log('EXOSTRATUM_ROOT_FRESH',JSON.stringify(start));

 const click=async selector=>{const p=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,visible:r.width>0&&r.height>0}})()`);assert.ok(p.visible,selector);await pointer(p,'mousePressed',{button:'left',clickCount:1});await pointer(p,'mouseReleased',{button:'left',clickCount:1});};
 const quick=await until(()=>evaluate(`(()=>{const e=document.querySelector('#journal-quick');return !e.hidden&&e.textContent})()`),'visible optional journal shortcut');assert.match(quick,/Журнал 0\/18/);await click('#journal-quick');const first=await until(()=>evaluate(`(()=>{const p=document.querySelector('.journal-next');return !document.querySelector('#shade').hidden&&!document.querySelector('#journal-page').hidden&&p?.textContent})()`),'journal directly opened');assert.match(first,/Добыто вручную/);assert.match(first,/0 \/ 8/);await shot('01-open-first-task');await tap('Escape');
 const progress=()=>get('s.snapshot.research.volume.handMined??0');let mined=await progress();
 for(let attempt=0;attempt<14&&mined<8;attempt++){
   const pose=await state(),at=projectPlanetPoint(pose.camera,pose.position);assert.ok(at);let hit=null;
   for(const [dx,dy] of [[85,0],[-85,0],[0,85],[0,-85],[60,45],[-60,45],[60,-45],[-60,-45],[110,0],[-110,0],[0,110],[0,-110]]){const target={x:at.x+dx,y:at.y+dy};if(target.x<385&&target.y<210||target.y>570)continue;await pointer(target);await wait(140);const a=await get('v.aim?.fromPointer&&v.aim.reachable!==false&&v.previewFootprint?.length===4&&({material:v.aim.material,point:v.aim.point})');if(a){hit={target,a};break;}}
   assert.ok(hit,'actual reachable surface cursor hit');await tap('F');const old=mined;await until(async()=>{mined=await progress();return mined>old},'manual mining evidence',240);console.log('STARTER_MINED',JSON.stringify({mined,material:hit.a.material}));
 }
 assert.ok(mined>=8);await click('#journal-quick');const next=await until(()=>evaluate(`(()=>{const p=document.querySelector('.journal-next');return p?.querySelector('[data-journal-next-lead="entrance"]')&&p.textContent})()`),'real mining unlocks entrance suggestion');assert.match(next,/120 м/);await shot('02-real-mining-next-step');await click('[data-journal-next-lead="entrance"]');
 const lead=await until(()=>evaluate(`(()=>{const p=document.querySelector('#volume-water-guide');return !p.hidden&&p.dataset.lead==='entrance'&&p.querySelector('small').textContent?.includes('м')&&p.textContent})()`),'actual physical direction');assert.match(lead,/Первая естественная шахта/);assert.match(lead,/направление, не маршрут/);await shot('03-entrance-bearing');await click('#volume-water-guide button');assert.equal(await evaluate('document.querySelector("#volume-water-guide").hidden'),true);await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await wait(550);const mobile=await evaluate(`(()=>{const a=document.querySelector('#journal-quick').getBoundingClientRect(),b=document.querySelector('#right').getBoundingClientRect();return {width:a.width,right:a.right,viewport:innerWidth,overlap:a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top}})()`);assert.ok(mobile.width>80&&mobile.right<=mobile.viewport&&!mobile.overlap,'mobile journal shortcut does not overlap main buttons');await shot('04-mobile-journal-shortcut');assert.deepEqual(errors,[]);console.log('STARTER_JOURNAL_BROWSER_PASS',JSON.stringify({mined,first,next,lead,mobile,gl:(await state()).metrics.gl,errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
