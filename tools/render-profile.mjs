import {createServer as createGameServer} from '../server/server.js';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
const root=resolve(process.argv[2]||'dist'), label=process.argv[3]||'current';
if(!/^[a-zA-Z0-9_-]+$/.test(label))throw Error('Use an alphanumeric benchmark label');
const out=resolve('.dot-reports/render-profile-'+label);
const candidates=[process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome','/usr/bin/chromium'];
const chrome=candidates.find(p=>p&&existsSync(p));
if(!chrome)throw Error('Set CHROME_PATH to a Chromium browser executable');
if(!existsSync(join(root,'index.html')))throw Error('Build the game first or pass a build folder');
const cpuProfile=process.env.RENDER_CPU_PROFILE==='1';
await mkdir(out,{recursive:true});
const profile=await mkdtemp(join(tmpdir(),'ashfall-dot-smoke-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.json':'application/json'};
const {server:gameServer,transport}=createGameServer({gracefullyShutdown:false,devCaveSpawn:true});
await gameServer.listen(0,'127.0.0.1');
const gamePort=transport.server.address().port,endpoint='http://127.0.0.1:'+gamePort;
const server=createServer(async(req,res)=>{
  try{const u=new URL(req.url,'http://127.0.0.1');
    const f=resolve(root,'.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));
    if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return}
    let data=await readFile(f);
    // Test-only instrumentation in HTTP response; no change to project or built file.
    if(/[/\\]assets[/\\]index-[^/\\]+\.js$/.test(f)){
      data=Buffer.from(data.toString('utf8').replaceAll(':2567',':'+gamePort).replace(/new ([\w$]+)\.Game\(\{type:\1\.AUTO,parent:"game"/,'window.__ashTestGame=new $1.Game({type:$1.AUTO,parent:"game"'));
    }
    res.setHeader('content-type',mime[extname(f)]||'application/octet-stream');res.end(data);
  }catch{res.writeHead(404);res.end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const browser=spawn(chrome,['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--no-first-run','--no-default-browser-check','--disable-extensions','--disable-background-networking','--enable-unsafe-swiftshader','--user-data-dir='+profile,'--window-size=960,600','about:blank'],{windowsHide:true,stdio:'ignore'});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let socket, result=[];
try{
  let port;
  for(let i=0;i<80;i++){try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];if(port)break}catch{} await wait(250);}
  if(!port)throw new Error('Chrome debug port unavailable');
  const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);
  await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});
  let id=0; const pending=new Map(), errors=[], log=[];
  socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);}else if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error'){errors.push(m.params.args.map(a=>a.value??a.description).join(' '));}});
  const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(new Error('CDP timeout '+method));},60000).unref();});
  const evaluate=async(expression)=>(await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})).result.value;
  await call('Page.enable');await call('Runtime.enable');
  await call('Emulation.setDeviceMetricsOverride',{width:960,height:600,deviceScaleFactor:1,mobile:false});
  const waitFor=async(fn,label,max=120)=>{for(let i=0;i<max;i++){const value=await fn();if(value)return value;await wait(150);}throw new Error('Timed out: '+label);};
  const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0];if(!s?.position)return null;return "+expression+"})()");
  const shot=async(name)=>{const data=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(join(out,name+'.png'),Buffer.from(data.data,'base64'));};
  const scenarios=[['solo-surface','/?seed=8237'],['local-surface','/?coop=local&seed=8237'],['online-surface','/?coop=online&seed=8237'],['solo-cave','/?seed=123&spawn=cave'],['local-cave','/?coop=local&seed=123&spawn=cave'],['online-cave','/?coop=online&seed=123&spawn=cave']];
  const press=async(key,code,num)=>{await call('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode:num});await call('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:num});};
  const summary=values=>{const a=values.slice().sort((x,y)=>x-y);return {n:a.length,median:a[Math.floor(a.length*.5)],p95:a[Math.floor(a.length*.95)],p99:a[Math.floor(a.length*.99)],max:a.at(-1),over25:a.filter(x=>x>25).length,over33:a.filter(x=>x>33.3).length};};
  if(cpuProfile){await call('Profiler.enable');await call('Profiler.setSamplingInterval',{interval:500});}
  for(const [name,url] of scenarios){
    errors.length=0;await call('Page.navigate',{url:'about:blank'});await call('Storage.clearDataForOrigin',{origin:base,storageTypes:'local_storage'});await call('Page.navigate',{url:base+url});
    await waitFor(()=>get('!!((s.journey?.view??s).fogState?.updates>5&&s.position&&s.cameraAnchor)'),name+' ready');
    await wait(500);
    await get("(()=>{const g=s.game;let prev=performance.now();s.bench={phase:'idle',frames:[],update:[],render:[],start:0,rstart:0};s.events.on('preupdate',()=>s.bench.start=performance.now());s.events.on('postupdate',()=>s.bench.update.push({phase:s.bench.phase,ms:performance.now()-s.bench.start}));g.events.on('prerender',()=>s.bench.rstart=performance.now());g.events.on('postrender',()=>{const t=performance.now();s.bench.frames.push({phase:s.bench.phase,ms:t-prev,yaw:(s.journey?.view??s).viewAngle});s.bench.render.push({phase:s.bench.phase,ms:t-s.bench.rstart});prev=t;});return true})()");
    const phase=async p=>get("s.bench.phase='"+p+"'");
    await phase('idle');await wait(1000);
    if(cpuProfile)await call('Profiler.start');await phase('cold');
    for(let i=0;i<4;i++){await press('e','KeyE',69);await wait(540);}
    await phase('warm');
    for(let i=0;i<4;i++){await press('e','KeyE',69);await wait(540);}
    const prof=cpuProfile?await call('Profiler.stop'):null;if(prof)await writeFile(join(out,name+'.cpuprofile'),JSON.stringify(prof.profile));
    await phase('walk');await call('Input.dispatchKeyEvent',{type:'keyDown',key:'d',code:'KeyD',windowsVirtualKeyCode:68});await wait(900);await call('Input.dispatchKeyEvent',{type:'keyUp',key:'d',code:'KeyD',windowsVirtualKeyCode:68});await wait(150);
    const data=await get("({frames:s.bench.frames,update:s.bench.update,render:s.bench.render,scene:s.sys.settings.key,zone:s.journey?.view?.zone??s.zone,position:(s.journey?.view??s).position,props:s.props?.length,caveDecor:s.caveDecor?.length,angle:s.viewAngle,gl:s.game.renderer.gl?.getError(),gpu:(()=>{const gl=s.game.renderer.gl,ext=gl?.getExtension('WEBGL_debug_renderer_info');return ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unavailable'})()})");
    const phases={};for(const p of ['idle','cold','warm','walk']){phases[p]={frame:summary(data.frames.filter(f=>f.phase===p).map(f=>f.ms)),update:summary(data.update.filter(f=>f.phase===p).map(f=>f.ms)),render:summary(data.render.filter(f=>f.phase===p).map(f=>f.ms))};}
    const nodes=new Map((prof?.profile.nodes??[]).map(n=>[n.id,n.callFrame])),sampleCounts=new Map();for(const id of prof?.profile.samples??[])sampleCounts.set(id,(sampleCounts.get(id)||0)+1);
    const top=[...sampleCounts].sort((a,b)=>b[1]-a[1]).slice(0,20).map(([id,count])=>({count,...nodes.get(id)}));
    result.push({name,phases,top,errors:[...errors],meta:{scene:data.scene,zone:data.zone,position:data.position,props:data.props,caveDecor:data.caveDecor,gl:data.gl,gpu:data.gpu}});console.log(JSON.stringify({name,phases,errors:[...errors]}));
    await shot(name+'-after');
    if(name.startsWith('online')||name.startsWith('local'))await get("(async()=>{await s.session.close();return true})()");
  }
}finally{socket?.close();browser.kill();server.close();await writeFile(join(out,'report.json'),JSON.stringify(result,null,2));await gameServer.gracefullyShutdown(false);
 // Only remove this run's dedicated, newly-created temporary profile.
 if(profile.startsWith(join(tmpdir(),'ashfall-dot-smoke-')))await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:200}).catch(()=>{});
}
if(result.length!==6||result.some(r=>r.errors.length||r.meta.gl))process.exitCode=1;
