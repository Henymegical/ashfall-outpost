import {unit,supply} from '../shared/simulation/factory.js';
import {matchMaker} from '@colyseus/core';
import {Client} from '@colyseus/sdk';
import {PROTOCOL_VERSION,COMMAND_MESSAGE} from '../shared/protocol/index.js';
import {createServer as createGameServer} from '../server/server.js';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
const root=resolve(process.argv[2]||'dist'), label=process.argv[3]||'current';
if(!/^[a-zA-Z0-9_-]+$/.test(label))throw Error('Use an alphanumeric benchmark label');
const out=resolve('.dot-reports/render-soak-'+label);
const candidates=[process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome','/usr/bin/chromium'];
const chrome=candidates.find(p=>p&&existsSync(p));
if(!chrome)throw Error('Set CHROME_PATH to a Chromium browser executable');
if(!existsSync(join(root,'index.html')))throw Error('Build the game first or pass a build folder');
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
      let served=(data.toString('utf8').replaceAll(':2567',':'+gamePort).replace(/new ([\w$]+)\.Game\(\{type:\1\.AUTO,parent:"game"/,'window.__ashTestGame=new $1.Game({type:new URLSearchParams(location.search).has("qaCanvas")?$1.CANVAS:$1.AUTO,parent:"game"'));
      if(process.env.SOAK_MASK_VERIFY==='1'){
        const alpha=served.match(/function ([\w$]+)\(([\w$]+)\)\{const ([\w$]+)=new Uint8Array\(\2.length\/4\);for\(let ([\w$]+)=0;\4<\3.length;\4\+\+\)\3\[\4\]=\+\(\2\[\4\*4\+3\]>175\);return \3\}/);
        if(!alpha)throw Error('Coverage alpha hook missing');
        const m=[...served.matchAll(/function ([\w$]+)\(([\w$]+),([\w$]+)\)\{const ([\w$]+)=([\w$]+)\(\3\);/g)].find(m=>m[5]===alpha[1]);
        if(!m)throw Error('Coverage cache hook missing');
        const [source,mask]=[m[2],m[4]];
        const check=`const qa=window.__ashMaskVerification??={count:0,pixels:0,mismatches:0,maxAlphaDelta:0,examples:[]};qa.count++;qa.pixels+=${mask}.length;const real=${source}.getContext('2d').getImageData(0,0,${source}.width,${source}.height).data;let diffs=0;for(let i=0;i<${mask}.length;i++){const cpu=${m[3]}[i*4+3],gpu=real[i*4+3];qa.maxAlphaDelta=Math.max(qa.maxAlphaDelta,Math.abs(cpu-gpu));if(${mask}[i]!==Number(gpu>175)){diffs++;qa.examples.push({width:${source}.width,height:${source}.height,cpu,gpu});}}qa.mismatches+=diffs;`;
        served=served.replace(m[0],m[0]+check);
      }
      // The previous page can save on pagehide, after CDP storage clearing. Clear again synchronously when the fresh game module starts.
      data=Buffer.from('try{localStorage.clear()}catch{};'+served);
    }
    if(/[/\\]assets[/\\]local-session-[^/\\]+\.js$/.test(f)){
      const source=data.toString('utf8');
      const match=source.match(/const ([\w$]+)=[\w$]+\(0,[\w$]+\),([\w$]+)="local",([\w$]+)=[\w$]+\(\1,\2\);/);
      if(!match)throw Error('Local fixture hook not found in served bundle');
      data=Buffer.from(source.replace(match[0],match[0]+'window.__ashTestLocalMatch='+match[1]+';'));
    }
    res.setHeader('content-type',mime[extname(f)]||'application/octet-stream');res.end(data);
  }catch(error){if(error.code!=='ENOENT')console.error('QA response',error.message);res.writeHead(404);res.end()}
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
  const evaluate=async(expression)=>{const a=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(a.exceptionDetails)throw Error(a.exceptionDetails.exception?.description??a.exceptionDetails.text);return a.result.value;};
  await call('Page.enable');await call('Runtime.enable');
  await call('Emulation.setDeviceMetricsOverride',{width:960,height:600,deviceScaleFactor:1,mobile:false});
  const waitFor=async(fn,label,max=120)=>{for(let i=0;i<max;i++){const value=await fn();if(value)return value;await wait(150);}throw new Error('Timed out: '+label);};
  const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true).at(-1);if(!s?.position)return null;return "+expression+"})()");
  const shot=async(name)=>{const data=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(join(out,name+'.png'),Buffer.from(data.data,'base64'));};
  // The old baseline and the integrated services fixture have identical footprints/counts.
  // The fixture only bypasses building placement, not production, render/update or net snapshots.
  const legacyKinds=['machine','furnace','drill','lamp','crate','turret','belt'];
  const serviceKinds=['machine','furnace','drill','lamp','crate','turret','belt','synth','medbay','repairbay'];
  const fixture=(services)=>{
    const kinds=services?serviceKinds:legacyKinds, result=[];
    for(let row=0;row<8&&result.length<50;row++)for(let col=0;col<9&&result.length<50;col++){
      const x=704+col*96,y=608+row*96,k=kinds[result.length%kinds.length],p=unit(k,x,y);
      if(x<1216&&x+p.w>1088&&y<960&&y+p.h>832)continue;
      if(x<1088&&x+p.w>1024&&y<1120&&y+p.h>1088)continue;
      if(y>=960&&y<=1056)continue;
      if(k==='furnace')p.ore=8;
      if(k==='synth'){p.metal=20;p.crystal=10;}
      if(k==='medbay')p.fiber=8;
      if(k==='repairbay'){p.metal=8;p.hp=85;}
      result.push(p);
    }
    if(result.length!==50)throw Error('Fixture must contain 50 new units');
    return result;
  };
  const modes=['solo','local','online'];
  const scenarios=[...modes.flatMap(mode=>['legacy','services'].map(layout=>({mode,layout,zone:'surface',renderer:'auto',width:1920,height:1080}))),
    ...modes.flatMap(mode=>['surface','cave'].flatMap(zone=>['sprite','canvas'].map(renderer=>({mode,zone,renderer,layout:zone==='surface'?'services':'none',width:1280,height:800}))))];
  const selected=scenarios.map(s=>({...s,name:[s.mode,s.zone,s.renderer,s.layout].join('-')})).filter(s=>!process.env.SOAK_FILTER||new RegExp(process.env.SOAK_FILTER).test(s.name));
  if(!selected.length)throw Error('SOAK_FILTER selected no scenarios');
  const rounds=Number(process.env.SOAK_ROUNDS??24);
  if(!Number.isInteger(rounds)||rounds<4||rounds%4||rounds>120)throw Error('SOAK_ROUNDS must be a multiple of four from 4 to 120');
  const press=async(key,code,num)=>{await call('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode:num});await call('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:num});};
  const turn=async()=>{const before=await get('s.viewAngle');await press('e','KeyE',69);await waitFor(()=>get(`Math.abs(s.viewAngle-(${before}))>1`),'camera rotation');await wait(550);return await get('s.viewAngle');};
  const summary=values=>{const a=values.slice().sort((x,y)=>x-y);if(!a.length)return {n:0};return {n:a.length,median:a[Math.floor(a.length*.5)],p95:a[Math.floor(a.length*.95)],p99:a[Math.floor(a.length*.99)],max:a.at(-1),over25:a.filter(x=>x>25).length,over33:a.filter(x=>x>33.3).length};};
  const norm=a=>Math.round((a%360+360)%360);
  const resource=()=>get(`(()=>{const u=s.units??[],g=s.game,tex=Object.values(g.textures.list),gl=g.renderer.gl;
    let pixels=0,large=0;for(const t of tex)for(const source of t.source??[]){const n=(source.width??0)*(source.height??0);pixels+=n;if(n>large)large=n;}
    return {yaw:s.viewAngle,zone:s.zone??s.sys.settings.key,units:u.length,views:u.filter(p=>p.view).length,uniqueViews:new Set(u.filter(p=>p.view).map(p=>p.view)).size,
      powered:u.filter(p=>p.powered).length,kinds:Object.fromEntries([...new Set(u.map(p=>p.kind))].map(k=>[k,u.filter(p=>p.kind===k).length])),
      meshes:u.filter(p=>p.view?.gpuMesh).length,lights:s.children.list.filter(p=>p.name?.startsWith('equipment-light-')).length,
      children:s.children.list.length,textures:tex.length,texturePixels:pixels,largestTexturePixels:large,particles:s.worldVfx?.slots.length??0,
      particlePeak:s.worldVfx?.peak??0,gl:gl?.getError()??0,renderer:g.renderer.type,gpu:gl?(gl.getExtension('WEBGL_debug_renderer_info')?gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL):'WebGL'):'Canvas2D',canvas:[g.canvas.width,g.canvas.height]};})()`);
  const toggles=()=>evaluate(`Object.fromEntries([...document.querySelectorAll('[data-effect],#fog-toggle')].map(e=>[e.id==='fog-toggle'?'fog':e.dataset.effect,{on:e.getAttribute('aria-pressed')==='true',disabled:e.disabled}]))`);
  const setToggles=async(on)=>{for(const [k,v] of Object.entries(await toggles())){if(k==='cameraLock'||v.disabled||v.on===on)continue;await evaluate(`document.querySelector(${JSON.stringify(k==='fog'?'#fog-toggle':'[data-effect='+k+']')}).click()`);}await wait(200);const status=await toggles();for(const [k,v] of Object.entries(status))if(k!=='cameraLock'&&!v.disabled&&v.on!==on)throw Error('Toggle did not change: '+k);return status;};
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const profiling=process.env.SOAK_CPU_PROFILE==='1';
  if(profiling){await call('Profiler.enable');await call('Profiler.setSamplingInterval',{interval:250});}
  for(const scenario of selected){
    const {name,mode,layout,zone,renderer,width,height}=scenario;
    errors.length=0;let peer=null;
    const report={...scenario,fixture:layout==='none'?'Direct cave spawn; no construction fixture.':'50 directly inserted units + original relay/crate; production, authoritative simulation and UI remain live.',samples:[],errors:[]};result.push(report);
    try{
      await call('Page.navigate',{url:'about:blank'});await waitFor(()=>evaluate("location.href==='about:blank'"),'blank document');await call('Storage.clearDataForOrigin',{origin:base,storageTypes:'local_storage'});
      await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      const query=new URLSearchParams({seed:zone==='surface'?'8237':'123'});
      if(mode!=='solo')query.set('coop',mode);if(zone==='cave')query.set('spawn','cave');
      if(renderer!=='auto')query.set('render','2d');if(renderer==='canvas')query.set('qaCanvas','1');
      await call('Page.navigate',{url:base+'/?'+query});
      await waitFor(()=>get('!!(s.cameraAnchor&&s.worldVfx&&s.game.renderer)'),name+' ready');
      if(layout!=='none'&&mode==='solo')check(await get('s.units?.length')===2,'Persisted save leaked into fresh solo fixture');
      if(mode!=='solo')await waitFor(()=>get("s.connectionStatus==='connected'&&s.session.playerId"),name+' connected');
      if(mode==='online'){
        const conn=await get('({room:s.session.roomId,id:s.session.playerId})');
        const room=matchMaker.getLocalRoomById(conn.room);check(room,'No authoritative online room');
        if(layout!=='none'){
          const m=room.match;for(const p of fixture(layout==='services')){m.units.push(p);m.props.push(p);m.unitsById.set('unit:'+m.epoch+':'+(++m.nextId),p);}m.online=supply(m.units);
        }
        peer=await new Client(endpoint).joinById(conn.room,{version:PROTOCOL_VERSION});peer.onMessage('command-result',()=>{});
        await waitFor(()=>get('Object.keys(s.snapshot.players).length===2'),name+' real remote peer');
      }else if(layout!=='none'){
        if(mode==='solo')await get(`(()=>{for(const p of ${JSON.stringify(fixture(layout==='services'))}){s.units.push(p);s.props.push(p);s.drawProp(p);}s.refreshPower();return true})()`);
        else await evaluate(`(()=>{const m=window.__ashTestLocalMatch;if(!m)throw Error('Missing local fixture hook');for(const p of ${JSON.stringify(fixture(layout==='services'))}){m.units.push(p);m.props.push(p);m.unitsById.set('unit:'+m.epoch+':'+(++m.nextId),p);}m.online=true;for(const p of m.units)p.powered=p.enabled;return true})()`);
      }
      if(layout!=='none')await waitFor(()=>get('s.units?.length===52&&s.units.every(p=>p.view)'),name+' exact 52 objects');
      await wait(850);
      report.initial=await resource();
      const available=await toggles();
      for(const key of ['bloom','grade','grain'])check(available[key]?.disabled===(renderer==='canvas'),'Shader option availability mismatch '+key);
      for(const key of ['lights','particles','vignette','fog'])check(available[key]?.disabled===false,'Missing fallback control '+key);
      check(renderer==='canvas'?report.initial.gpu==='Canvas2D':report.initial.gpu!=='Canvas2D','Unexpected renderer '+report.initial.gpu);
      check(renderer==='auto'||report.initial.meshes===0,'Fallback still uses GPU meshes');
      check(zone==='cave'?['cave','Cave'].includes(report.initial.zone):['surface','Planet'].includes(report.initial.zone),'Unexpected zone '+report.initial.zone);
      if(layout==='services')for(const k of ['synth','medbay','repairbay'])check(report.initial.kinds[k]===5,'Missing services '+k);
      await get(`(()=>{let prev=performance.now(),start=0,rs=0;s.bench={phase:'idle',frames:[],update:[],render:[]};s.events.on('preupdate',()=>start=performance.now());s.events.on('postupdate',()=>s.bench.update.push({phase:s.bench.phase,ms:performance.now()-start,yaw:s.viewAngle}));s.game.events.on('prerender',()=>rs=performance.now());s.game.events.on('postrender',()=>{const now=performance.now();s.bench.frames.push({phase:s.bench.phase,ms:now-prev,yaw:s.viewAngle});s.bench.render.push({phase:s.bench.phase,ms:now-rs});prev=now;});return true})()`);
      const phase=p=>get(`s.bench.phase=${JSON.stringify(p)}`);
      await wait(1000);
      report.beforeCold=await resource();
      if(peer)peer.send(COMMAND_MESSAGE,{type:'move',x:1,y:0});
      if(profiling)await call('Profiler.start');
      await phase('cold');for(let i=0;i<4;i++){await turn();report.samples.push(await resource());}
      if(profiling){const {profile}=await call('Profiler.stop');await writeFile(join(out,name+'.cpuprofile'),JSON.stringify(profile));}
      await phase('warm');for(let i=0;i<4;i++){await turn();report.samples.push(await resource());}
      if(peer)peer.send(COMMAND_MESSAGE,{type:'move',x:0,y:0});
      // Each supported graphics switch is exercised both off and on at each yaw.
      report.graphics=[];
      for(let i=0;i<4;i++){
        await phase('effects-off');const off=await setToggles(false);const nofx=await resource();await wait(280);
        await phase('effects-on');const on=await setToggles(true);const fx=await resource();await wait(280);
        report.graphics.push({yaw:norm(fx.yaw),off,on,nofx,fx});report.samples.push(nofx,fx);
        await turn();
      }
      check(new Set(report.graphics.map(x=>x.yaw)).size===4,'Not all four graphics yaws visited');
      await phase('reset');await evaluate("document.querySelector('.graphics-reset').click()");await wait(300);
      const warmed=await resource();report.warmed=warmed;
      await phase('soak');for(let i=0;i<rounds;i++){await turn();report.samples.push(await resource());}
      report.final=await resource();report.samples.push(report.final);
      await phase('walk');await call('Input.dispatchKeyEvent',{type:'keyDown',key:'d',code:'KeyD',windowsVirtualKeyCode:68});await wait(900);await call('Input.dispatchKeyEvent',{type:'keyUp',key:'d',code:'KeyD',windowsVirtualKeyCode:68});await wait(250);
      const data=await get('s.bench');report.phases={};for(const p of [...new Set(data.frames.map(f=>f.phase))])report.phases[p]=Object.fromEntries(['frames','update','render'].map(k=>[k,summary(data[k].filter(f=>f.phase===p).map(f=>f.ms))]));
      report.coldTurns=Array.from({length:4},(_,i)=>{const a=report.beforeCold.yaw+i*90,b=a+90,selected=f=>f.phase==='cold'&&(i===0?f.yaw>=a-1e-6:f.yaw>a+1e-6)&&f.yaw<=b+1e-6;return {yawStart:a,yawEnd:b,frames:summary(data.frames.filter(selected).map(f=>f.ms)),update:summary(data.update.filter(selected).map(f=>f.ms)),newTexturesAfterSettle:report.samples[i].textures-(i?report.samples[i-1].textures:report.beforeCold.textures)};});
      report.worstUpdates=data.update.filter(f=>f.phase==='cold').sort((a,b)=>b.ms-a.ms).slice(0,12);
      report.maxResources=Object.fromEntries(['textures','texturePixels','largestTexturePixels','children','particles','particlePeak','lights'].map(k=>[k,Math.max(...report.samples.map(v=>v[k]))]));
      // Compare after the same orbit cycles have already warmed all four yaws and both effects states.
      check(!report.samples.some(v=>v.gl),'WebGL errors: '+JSON.stringify(report.samples.filter(v=>v.gl)));
      check(report.maxResources.particles<=128,'Particle pool exceeded cap');
      check(report.final.textures<=warmed.textures+10,'Texture count grew after warm-up');
      check(report.final.texturePixels<=warmed.texturePixels*1.10+65536,'Texture pixels grew after warm-up');
      check(report.final.children<=warmed.children+(report.final.particles-warmed.particles)+20,'Scene children grew after warm-up');
      if(layout!=='none'){
        check(report.samples.every(v=>v.units===52&&v.views===52&&v.uniqueViews===52),'Building views or count changed during soak');
        check(report.final.lights===warmed.lights,'Equipment light allocation grew');
      }
      check(report.phases.soak.frames.n>=rounds*5,'Insufficient frame samples');
      if(process.env.SOAK_SPRITE_HASH==='1'){
        report.spriteHashes=await get(`(async()=>{const result={};for(const [key,t] of Object.entries(s.textures.list)){
          if(!/^(relay-v3|machine|furnace|drill|lamp|crate|turret|belt|synth|medbay|repairbay|tree-contact-v2|rock-contact-v2|crystal-contact-v2)-/.test(key))continue;
          const c=t.getSourceImage();if(!c?.getContext)continue;
          const bytes=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
          const hash=await crypto.subtle.digest('SHA-256',bytes);
          result[key]={width:c.width,height:c.height,sha256:[...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('')};
        }return result})()`);
      }
      if(process.env.SOAK_MASK_VERIFY==='1'){
        report.maskVerification=await evaluate('window.__ashMaskVerification');
        check(report.maskVerification?.count>0,'Missing mask equivalence instrumentation');
        check(!report.maskVerification.mismatches,'Occlusion masks differ: '+JSON.stringify(report.maskVerification));
      }
      await shot(name);
      if(mode!=='solo')await get('(async()=>{await s.session.close();return true})()');
      report.passed=true;
    }catch(error){report.passed=false;report.failure=error.stack??String(error);try{await shot(name+'-failure');}catch{}}
    finally{if(peer)await peer.leave().catch(()=>{});report.errors=[...errors];if(errors.length)report.passed=false;}
    console.log(JSON.stringify({name,passed:report.passed,gpu:report.initial?.gpu,counts:report.final&&{textures:report.final.textures,pixels:report.final.texturePixels,children:report.final.children,particles:report.final.particles},phases:report.phases&&Object.fromEntries(Object.entries(report.phases).map(([k,v])=>[k,{frame:v.frames.p95,update:v.update.p95,render:v.render.p95,slow:v.frames.over25}])) ,failure:report.failure,errors:report.errors}));
  }
}finally{socket?.close();browser.kill();server.close();await writeFile(join(out,'report.json'),JSON.stringify(result,null,2));await gameServer.gracefullyShutdown(false);
 if(profile.startsWith(join(tmpdir(),'ashfall-dot-smoke-')))await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:200}).catch(()=>{});
}
if(!result.length||result.some(r=>!r.passed))process.exitCode=1;

