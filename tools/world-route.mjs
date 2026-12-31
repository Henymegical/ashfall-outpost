import {createServer as createGameServer} from '../server/server.js';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
const mode=process.argv[4]??'solo';
if(!['solo','local','online'].includes(mode))throw Error('Use solo, local or online');
const root=resolve(process.argv[2]||'dist'), label=process.argv[3]||'current';
if(!/^[a-zA-Z0-9_-]+$/.test(label))throw Error('Use an alphanumeric benchmark label');
const out=resolve('.dot-reports/render-profile-'+label);
const candidates=[process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome','/usr/bin/chromium'];
const chrome=candidates.find(p=>p&&existsSync(p));
if(!chrome)throw Error('Set CHROME_PATH to a Chromium browser executable');
if(!existsSync(join(root,'index.html')))throw Error('Build the game first or pass a build folder');

await mkdir(out,{recursive:true});
const profile=await mkdtemp(join(tmpdir(),'ashfall-dot-smoke-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.json':'application/json'};
const {server:gameServer,transport}=createGameServer({gracefullyShutdown:false,devCaveSpawn:false});
await gameServer.listen(0,'127.0.0.1');
const gamePort=transport.server.address().port;
const server=createServer(async(req,res)=>{
  try{console.log(req.url);const u=new URL(req.url,'http://127.0.0.1');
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
const pageUrl=base+'/?seed=7'+(mode==='solo'?'':'&coop='+mode);
const browser=spawn(chrome,['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--no-first-run','--disable-sync','--no-default-browser-check','--disable-extensions','--inprivate','--enable-unsafe-swiftshader','--user-data-dir='+profile,'--window-size=960,600','about:blank'],{windowsHide:true,stdio:['ignore','ignore','inherit']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let socket, result=[];
try{
  let port;
  for(let i=0;i<80;i++){try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];if(port)break}catch{} await wait(250);}
  if(!port)throw new Error('Chrome debug port unavailable');
  const tab=(await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(x=>x.type==='page');
  socket=new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});
  let id=0; const pending=new Map(), errors=[];
  socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);}else if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error'){errors.push(m.params.args.map(a=>a.value??a.description).join(' '));}});
  const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(new Error('CDP timeout '+method));},20000).unref();});
  const evaluate=async(expression)=>(await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})).result.value;
  await call('Page.enable');await call('Runtime.enable');
  await call('Emulation.setDeviceMetricsOverride',{width:960,height:600,deviceScaleFactor:1,mobile:false});
  await call('Page.navigate',{url:pageUrl});
  const waitFor=async(fn,label,max=300)=>{for(let i=0;i<max;i++){const value=await fn();if(value)return value;await wait(150);}throw new Error('Timed out: '+label);};
  const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0];if(!s?.position)return null;return "+expression+"})()");
  const shot=async(name)=>{const data=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(join(out,name+'.png'),Buffer.from(data.data,'base64'));};
  const {route}=await import('./world-route-path.mjs');
  const r=route(7);
  if(!r.surface||!r.cave)throw Error('No keyboard route for this generator');
  const rootExpr="s.journey?.view??s";
  const state=()=>get("(()=>{const v="+rootExpr+",p=v.motion?.position??v.position;return {x:p.x,y:p.y,z:v.zone??'surface',n:v.layout?.sector??0,h:v.health,yaw:v.viewAngle??-30,scene:s.sys.settings.key,frame:s.game.loop.frame}})()");
  const held=new Set();
  async function keys(target){
    for(const key of [...held])if(!target.includes(key)){
      await call('Input.dispatchKeyEvent',{type:'keyUp',key,code:'Key'+key.toUpperCase(),windowsVirtualKeyCode:key.toUpperCase().charCodeAt(0)});held.delete(key);
    }
    for(const key of target)if(!held.has(key)){
      await call('Input.dispatchKeyEvent',{type:'keyDown',key,code:'Key'+key.toUpperCase(),windowsVirtualKeyCode:key.toUpperCase().charCodeAt(0)});held.add(key);
    }
  }
  let phase=0;
  async function checkpoint(tag){
    await keys('');await wait(160);const p=await state();
    if(!p)throw Error('No player at '+tag);
    console.log(tag,p,errors.slice(0,2));await shot(++phase+'-'+tag);
    const heap=await call('Runtime.getHeapUsage'),stream=await get("(()=>{const v=s.journey?.view??s,g=v.caveGardenStream;return {mount:s.journey?.lastMount??s.lastStreamMetrics??null,material:v.lastRegionPreparation??null,garden:g?{attempted:g.attempted,created:g.created,active:g.active.size,retired:g.retired}:null,apron:v.apron?.length??0,lowerApron:v.lowerApron?.length??0,plants:v.surfaceApronProps?.length??0,gl:s.game.renderer.gl?.getError()??0}})()");result.push({tag,p,heap,stream,errors:[...errors]});if(stream?.gl)throw Error('WebGL error '+stream.gl);
    if(errors.length)throw Error(errors[0]);
    const expected={start:['surface',0],first:['passage',1],one:['cave',1],second:['passage',2],two:['cave',2],upOne:['cave',1],home:['surface',0]}[tag];
    if(expected&&(p.z!==expected[0]||p.n!==expected[1]))throw Error('wrong destination '+tag);
  }
  async function walk(goal,zone,tol=10,cross=false){
   let last=0;
   for(let i=0;i<320;i++){
    const p=await state();if(!p||errors.length)throw Error(errors[0]??'missing player');
    if(p.z!==zone){if(cross){await keys('');return;}throw Error('wrong zone '+JSON.stringify(p))}
    const dx=goal.x-p.x,dy=goal.y-p.y;
    if(cross&&zone==='passage'&&(goal.y<100?p.y<103:p.y>729)){
      await keys('');
      await wait(60);
      last=0;
      continue;
    }
    if(Math.hypot(dx,dy)<tol&&!cross)return;
    const a=p.yaw*Math.PI/180,u=dx*Math.cos(a)-dy*Math.sin(a),v=(dx*Math.sin(a)+dy*Math.cos(a))*.7071;
    const key=(Math.abs(u)>.42*Math.abs(v)?(u<0?'a':'d'):'')+(Math.abs(v)>.42*Math.abs(u)?(v<0?'w':'s'):'');
    if(last!==key){await keys(key);last=key}
    await wait(13);
   }
   throw Error('stuck '+JSON.stringify([goal,await state()]));
  }
  const follow=async(list,z)=>{for(const p of list)await walk(p,z,12)};
  const ramp=async down=>{
    const p=await state();
    for(let i=0;i<15;i++){
      const y=down?690-i*36:142+i*36;
      if(down?y<p.y:y>p.y)await walk({x:288,y},'passage',13);
    }
    await walk({x:288,y:down?65:765},'passage',5,true);
  };
  try{
   console.log('load',base,tab.url);
   await waitFor(async()=>errors.length||await get('!!(s.cameraAnchor&&s.game.loop.frame>35)'),'load');
   await checkpoint('start');
   await get("(()=>{let prev=performance.now();s.timings=[];s.events.on('preupdate',()=>s.startTime=performance.now());s.events.on('postupdate',()=>s.cost=performance.now()-s.startTime);s.game.events.on('postrender',()=>{let t=performance.now();s.timings.push([t-prev,s.cost,s.journey?.view?.zone??s.zone??'surface']);prev=t});return true})()");
   await follow(r.surface,'surface');await checkpoint('lip');
   await walk({x:r.a.x,y:r.a.y-75},'surface',5,true);await checkpoint('first');
   await walk({x:288,y:485},'passage');await checkpoint('stop');
   if(process.env.WORLD_RELOAD==='1'&&mode==='solo'){const before=await state();await get('(s.saveProgress(),true)');await call('Page.reload');await waitFor(async()=>{const p=await state();return p?.z==='passage'&&p.n===before.n;},'restored physical slope',300);const restored=await state();if(Math.hypot(restored.x-before.x,restored.y-before.y)>1.5)throw Error('Save changed physical location '+JSON.stringify([before,restored]));await checkpoint('restoredSlope');await get("(()=>{let prev=performance.now();s.timings=[];s.events.on('preupdate',()=>s.startTime=performance.now());s.events.on('postupdate',()=>s.cost=performance.now()-s.startTime);s.game.events.on('postrender',()=>{let t=performance.now();s.timings.push([t-prev,s.cost,s.journey?.view?.zone??s.zone??'surface']);prev=t});return true})()");}
   await walk({x:303,y:550},'passage');await checkpoint('reverse');
   await walk({x:288,y:686},'passage');
   await ramp(true);await checkpoint('one');
   for(let i=0;i<4;i++){await keys('e');await wait(50);await keys('');await wait(480);await checkpoint('angle'+i)}
   const start={x:r.exit.x,y:r.exit.y-64};
   await walk(start,'cave');await follow(r.cave,'cave');await checkpoint('shaft');
   await walk({x:r.shaft.x,y:r.shaft.y-35},'cave',3,true);
   await checkpoint('second');await ramp(true);await checkpoint('two');
   await walk({x:r.second.x,y:r.second.y-64},'cave');
   await walk({x:r.second.x,y:r.second.y+44},'cave',4,true);
   await ramp(false);await checkpoint('upOne');
   await follow([...r.cave].reverse(),'cave');await walk(start,'cave');await walk({x:r.exit.x,y:r.exit.y+15},'cave',3,true);
   await ramp(false);await checkpoint('home');
  }catch(e){console.error(e.message,errors.slice(0,2));if(errors.length)await shot('failed').catch(()=>{});process.exitCode=1}
  result.push({timings:await get('s.timings')});
}finally{socket?.close();browser.kill();server.close();await writeFile(join(out,'report.json'),JSON.stringify(result,null,2));await gameServer.gracefullyShutdown(false);
 // Only remove this run's dedicated, newly-created temporary profile.
 if(profile.startsWith(join(tmpdir(),'ashfall-dot-smoke-')))await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:200}).catch(()=>{});
}
