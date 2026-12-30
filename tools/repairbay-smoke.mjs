import {matchMaker} from '@colyseus/core';
import {createTerrain,withTerrain,projectSurface} from '../shared/simulation/terrain.js';
import {withYaw} from '../shared/simulation/projection.js';
import {createServer as createGameServer} from '../server/server.js';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
const root=resolve(process.argv[2]||'dist'), label=process.argv[3]||'current';
if(!/^[a-zA-Z0-9_-]+$/.test(label))throw Error('Use an alphanumeric benchmark label');
const out=resolve('.dot-reports/repairbay-smoke-'+label);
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
      data=Buffer.from(data.toString('utf8').replaceAll(':2567',':'+gamePort).replace(/new ([\w$]+)\.Game\(\{type:\1\.AUTO,parent:"game"/,'window.__ashTestGame=new $1.Game({type:$1.AUTO,parent:"game"'));
    }
    if(/[/\\]assets[/\\]local-session-[^/\\]+\.js$/.test(f)){
      const source=data.toString('utf8');
      const match=source.match(/const ([\w$]+)=[\w$]+\(0,[\w$]+\),([\w$]+)="local",([\w$]+)=[\w$]+\(\1,\2\);/);
      if(!match)throw Error('Local fixture hook not found in served bundle');
      data=Buffer.from(source.replace(match[0],match[0]+'window.__ashTestLocalMatch='+match[1]+';'));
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
  const evaluate=async(expression)=>{const a=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(a.exceptionDetails)throw Error(a.exceptionDetails.exception?.description??a.exceptionDetails.text);return a.result.value;};
  await call('Page.enable');await call('Runtime.enable');
  await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
  const waitFor=async(fn,label,max=120)=>{for(let i=0;i<max;i++){const value=await fn();if(value)return value;await wait(150);}throw new Error('Timed out: '+label);};
  const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0];if(!s?.position)return null;return "+expression+"})()");
  const shot=async(name)=>{const data=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(join(out,name+'.png'),Buffer.from(data.data,'base64'));};
  const press=async(key,code=key,number)=>{
    const fields={key,code,windowsVirtualKeyCode:number??key.toUpperCase().charCodeAt(0)};
    await call('Input.dispatchKeyEvent',{type:'keyDown',...fields});
    await call('Input.dispatchKeyEvent',{type:'keyUp',...fields});
    await wait(120);
  };
  const mouse=async(type,x,y,extra={})=>call('Input.dispatchMouseEvent',{type,x,y,...extra});
  const click=async selector=>{
    const point=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e||e.disabled||e.hidden)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return r.width&&r.height?{x:r.x+r.width/2,y:r.y+r.height/2}:null})()`);
    if(!point)throw Error('Missing/disabled: '+selector);
    await mouse('mouseMoved',point.x,point.y);
    await mouse('mousePressed',point.x,point.y,{button:'left',clickCount:1});
    await mouse('mouseReleased',point.x,point.y,{button:'left',clickCount:1});
  };
  const modal=()=>evaluate("!document.querySelector('#shade').hidden");
  const vital=key=>evaluate(`Number(document.querySelector('[data-vital="${key}"]').textContent)`);
  const stock=kind=>get(`s.stock['${kind}']`);
  const openKind=()=>get('s.openUnit?.kind??null');
  const label=selector=>evaluate(`document.querySelector(${JSON.stringify(selector)})?.textContent??''`);
  const openTarget=async(kind)=>{
    // Read scene geometry to point at the actual visible object. No position,
    // cargo, scene state or server commands are modified by test code.
    const candidates=await get(`(()=>{let u=s.units.find(p=>p.kind===${JSON.stringify(kind)});if(!u)return [];
       const cam=s.cameras.main,a=cam.getWorldPoint(0,0),b=cam.getWorldPoint(1,1);
       const points=[];
       for(const y of [0,-5,-9,-18,-28,-36,-46])for(const x of [0,-4,4,-10,10]){
         points.push({x:(u.view.x+x-a.x)/(b.x-a.x),y:(u.view.y+y-a.y)/(b.y-a.y)});
       }return points;})()`);
    for(const point of candidates){
      if(point.x<0||point.x>1280||point.y<0||point.y>800)continue;
      await mouse('mouseMoved',point.x,point.y);
      if(await get(`s.targetUnit()?.kind===${JSON.stringify(kind)}`)){
        await mouse('mousePressed',point.x,point.y,{button:'right',clickCount:1});
        await mouse('mouseReleased',point.x,point.y,{button:'right',clickCount:1});
        await waitFor(async()=>await openKind()===kind,kind+' open');
        return;
      }
    }
    throw Error('Could not point at '+kind);
  };
  const check=(condition,message)=>{if(!condition)throw Error(message);};
  const bagNumber=key=>evaluate(`Number(document.querySelector('[data-bag="${key}"]').textContent)`);
  const unitRead=(kind,property)=>get(`s.units.find(p=>p.kind===${JSON.stringify(kind)})?.[${JSON.stringify(property)}]`);
  const exactProgress=()=>evaluate("(()=>{const fill=document.getElementById('machine-progress'),label=parseFloat(document.getElementById('machine-progress-value').textContent);return Math.abs(100*fill.getBoundingClientRect().width/fill.parentElement.clientWidth-label)<2})()");
  const status=()=>get("({health:s.health,modules:s.expedition?.rocketModules??s.snapshot?.cave?.rocketModules,stage:s.expedition?.sample?.stage??s.snapshot?.cave?.expedition?.stage})");
  const fixtureBag={ore:4,metal:40,stone:20,fiber:8,crystal:14,alloy:1};
  const terrain=createTerrain(8237);
  const placeAt=async(kind,key,x,y)=>{
    if(key===null){await click('#build-kit summary');await click('#slots [data-item='+kind+']');if(await evaluate('document.querySelector("#build-kit").open'))await click('#build-kit summary');}else await press(String(key),'Digit'+key,48+key);
    await waitFor(()=>get(`s.building===${JSON.stringify(kind)}`),kind+' ghost');
    const before=await get(`s.units.filter(p=>p.kind===${JSON.stringify(kind)}).length`);
    const yaw=await get('s.viewAngle'),p=withTerrain(terrain,()=>withYaw(yaw,()=>projectSurface(x+16,y+16)));
    const point=await get(`(()=>{const cam=s.cameras.main,a=cam.getWorldPoint(0,0),b=cam.getWorldPoint(1,1);
      const q={x:(${p.x}-a.x)/(b.x-a.x),y:(${p.y}-a.y)/(b.y-a.y)};
      // Height lens and camera smoothing can offset a theoretical projection;
      // use the actual in-game picker to find the intended valid tile.
      let nearest=null,best=Infinity;
      for(let dy=-150;dy<=150;dy+=6)for(let dx=-150;dx<=150;dx+=6){
        const point={x:q.x+dx,y:q.y+dy},cell=s.getCell(point);
        if(cell?.x!==${x}||cell?.y!==${y}||s.placementError(cell))continue;
        const d=Math.hypot(dx,dy);if(d<best){nearest={...point,cell,reason:''};best=d;}
      }
      return nearest??{...q,cell:s.getCell(q),reason:s.placementError(s.getCell(q))};
    })()`);
    check(point?.cell?.x===x&&point?.cell?.y===y&&!point.reason,'bad placement '+kind+' '+JSON.stringify(point));
    await mouse('mouseMoved',point.x,point.y);
    await mouse('mousePressed',point.x,point.y,{button:'left',clickCount:1});
    await mouse('mouseReleased',point.x,point.y,{button:'left',clickCount:1});
    await waitFor(()=>get(`s.units.filter(p=>p.kind===${JSON.stringify(kind)}).length===${before+1}`),kind+' build');
    if(kind==='belt')await press('Escape','Escape',27);
  };
  const openCraft=async(kind)=>{
    await press('i','KeyI',73);await waitFor(modal,'inventory');
    await click('[data-tab=craft]');await click('[data-recipe='+kind+']');
    await waitFor(()=>evaluate("!document.querySelector('#craft').disabled"),kind+' recipe enabled');
  };
  let room,playerId,mode;
  const setPosition=async(x,y)=>{
    // Fixture-only displacement to exercise rejection paths without depending
    // on route timing. Ordinary production, crafting and positive actions below
    // all pass through actual mouse/key events.
    if(mode==='online'){
      const player=room.match.players.get(playerId);Object.assign(player,{x,y});player.input={x:0,y:0};player.moveQueue.length=0;
    }else if(mode==='local'){
      await evaluate(`(()=>{const p=window.__ashTestLocalMatch.players.get('local');Object.assign(p,{x:${x},y:${y}});p.input={x:0,y:0};p.moveQueue.length=0;return true})()`);
    }else{
      await get(`(()=>{s.position={x:${x},y:${y}};s.drawPlayer();return true})()`);
    }
    await waitFor(()=>get(`Math.hypot(s.position.x-${x},s.position.y-${y})<1`),'fixture position');
    await wait(240);
  };
  const prepare=async(name,url)=>{
    room=null;playerId=null;mode=name;
    await call('Page.navigate',{url:'about:blank'});
    await call('Storage.clearDataForOrigin',{origin:base,storageTypes:'local_storage'});
    await call('Page.navigate',{url:base+url});
    await waitFor(()=>get('!!s.position&&!!s.cameraAnchor&&!!s.stock&&!!s.refreshUI'),name+' ready');
    if(name==='solo'){
      const saved=await get("(()=>{s.saveProgress();const key=Object.keys(localStorage).find(k=>k.startsWith('ashfall.world.'));return {key,data:JSON.parse(localStorage.getItem(key))}})()");
      check(saved?.data?.seed===8237,'failed to read actual save structure');
      const data={...saved.data,bag:{...saved.data.bag,...fixtureBag,coreHealth:120},units:saved.data.units.map(u=>u.kind==="crate"?{...u,hp:70}:u),health:40,sample:{stage:'delivered',carrier:null},rocketModules:0};
      const script=await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(location.origin===${JSON.stringify(base)})localStorage.setItem(${JSON.stringify(saved.key)},${JSON.stringify(JSON.stringify(data))});`});
      await call('Page.reload');
      await waitFor(async()=>await get('!!s.cameraAnchor&&s.health===40&&s.expedition?.sample?.stage==="delivered"')&&await bagNumber('metal')===fixtureBag.metal,'solo fixture loaded');
      await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:script.identifier});
    }else if(name==='online'){
      const connected=await waitFor(()=>get("s.connectionStatus==='connected'&&s.session.roomId&&{room:s.session.roomId,id:s.session.playerId}"),'online room');
      room=matchMaker.getLocalRoomById(connected.room);playerId=connected.id;
      const player=room.match.players.get(playerId);
      Object.assign(player.bag,fixtureBag);player.health=40;room.match.coreHealth=120;room.match.units.find(u=>u.kind==="crate").hp=70;room.match.expedition={stage:'delivered',carrier:null};room.match.rocketModules=0;
    }else{
      await evaluate(`(()=>{const m=window.__ashTestLocalMatch;if(!m)throw Error('Local fixture instrumentation missing');const p=m.players.get('local');Object.assign(p.bag,${JSON.stringify(fixtureBag)});p.health=40;m.expedition={stage:'delivered',carrier:null};m.rocketModules=0;return true})()`);
    }
    await waitFor(async()=>{const s=await status();return s.health===40&&s.stage==='delivered'&&await bagNumber('metal')===fixtureBag.metal;},name+' fixture applied');
    check(await bagNumber('alloy')===1&&await stock('repairbay')===0,'fixture preloaded production');
    await wait(450);
  };

  const scenarios=[['solo','/?seed=8237'],['online','/?coop=online&seed=8237']].filter(([n])=>!process.env.UI_MODE||process.env.UI_MODE===n);
  for(const [name,url] of scenarios){
    errors.length=0;const steps=['Fixture raw materials, 1 alloy, core 120/150, crate 70/100; inherited 40 HP and delivered sample are unrelated to repair.'],angles=[];
    try{
      await prepare(name,url);
      check(await vital('coreHealth')===120&&await unitRead('crate','hp')===70,'fixture damage missing');
      await openCraft('repairbay');await shot(name+'-recipe');await click('#craft');
      await waitFor(async()=>await stock('repairbay')===1&&await bagNumber('alloy')===0,'real repair station craft');
      check(await bagNumber('metal')===37&&await bagNumber('stone')===18,'craft costs');
      await press('Escape','Escape',27);await placeAt('repairbay',null,1184,960);
      await openTarget('repairbay');check(!await get('s.openUnit.powered'),'powered without generator');
      await click('[data-resource=ore] [data-put]');await waitFor(()=>get('s.openUnit.ore===1'),'put ore');
      await click('[data-resource=ore] [data-put]');await waitFor(()=>get('s.openUnit.ore===2'),'second ore');
      await wait(5300);check(await vital('coreHealth')===120&&await get('s.openUnit.ore===2&&s.openUnit.elapsed===0'),'repaired without power');
      await shot(name+'-off');await press('Escape','Escape',27);
      await placeAt('machine',5,1280,960);await openTarget('repairbay');
      await waitFor(()=>get('s.openUnit.powered&&s.openUnit.elapsed>250'),'powered charge');await shot(name+'-working');
      await click('#machine-power');await waitFor(()=>get('!s.openUnit.powered'),'manual off');const elapsed=await get('s.openUnit.elapsed');
      await wait(600);check(await get('s.openUnit.elapsed==='+elapsed),'paused station progressed');
      await click('#machine-power');await waitFor(()=>get('s.openUnit.powered'),'manual resume');
      await waitFor(async()=>await vital('coreHealth')===135,'first core repair');check(await unitRead('crate','hp')===70&&await unitRead('repairbay','ore')===1,'core priority / ore conservation');
      await waitFor(async()=>await vital('coreHealth')===150,'second core repair');check(await unitRead('crate','hp')===70&&await unitRead('repairbay','ore')===0,'second cycle mismatch');
      await click('[data-resource=ore] [data-put]');await waitFor(()=>get('s.openUnit.ore===1'),'third ore');
      await waitFor(async()=>await unitRead('crate','hp')===85,'nearby crate repair');check(await unitRead('repairbay','ore')===0,'crate repair did not consume ore');
      await press('Escape','Escape',27);await placeAt('belt',2,1248,960);
      // Fixture ore in actual built belt only: transfer and repair are live.
      if(name==='online'){room.match.units.find(u=>u.kind==='belt'&&u.x===1248&&u.y===960).ore=1;}
      else await get("(()=>{s.units.find(u=>u.kind==='belt'&&u.x===1248&&u.y===960).ore=1;return true})()");
      await waitFor(async()=>await unitRead('repairbay','ore')===1&&await unitRead('belt','ore')===0,'real belt transfer');
      await waitFor(async()=>await unitRead('crate','hp')===100,'belt-fed repair');check(await unitRead('repairbay','ore')===0,'belt ore not consumed');
      await openTarget('repairbay');await click('[data-resource=ore] [data-put]');await waitFor(()=>get('s.openUnit.ore===1'),'idle spare ore');
      await wait(5300);check(await get('s.openUnit.ore===1&&s.openUnit.elapsed===0'),'wasted stock despite no damaged targets');await shot(name+'-idle');await press('Escape','Escape',27);
      steps.push('Actual craft/place/manual deposit, power loss/resume, priority core repair 120→135→150, crate repair 70→85→100, actual belt-fed transfer from labeled ore fixture, idle ore conserved.');
      for(let i=0;i<4;i++){const yaw=await get('s.viewAngle'),art=await get("(()=>{const u=s.units.find(u=>u.kind==='repairbay');return {yaw:u.viewYaw,key:u.view.texture.key,visible:u.view.visible,marker:u.marker?.visible,lights:u.lightRig?.parts?.length}})()");check(art.visible&&art.key&&art.lights===1,'repair station art');angles.push({yaw,art});await shot(name+'-orbit-'+i);await press('e','KeyE',69);await waitFor(()=>get('Math.abs(s.viewAngle-('+yaw+'+90))<.2'),'rotation');}
      check(new Set(angles.map(a=>a.art.key)).size===4,'repair art did not orbit');
      await call('Emulation.setDeviceMetricsOverride',{width:640,height:540,deviceScaleFactor:1,mobile:false});await wait(700);
      await click('#build-kit summary');const dock=await evaluate("(()=>{const items=[...document.querySelectorAll('#slots [data-item]')];return {count:items.length,visible:items.every(e=>{const b=e.getBoundingClientRect();return b.x>=0&&b.y>=0&&b.right<=innerWidth&&b.bottom<=innerHeight})}})()");
      await shot(name+'-narrow-kit');check(dock.count===11&&dock.visible,'narrow building dock clipped '+JSON.stringify(dock));
      await click('#build-kit summary');await click('#surface-survey-toggle');await waitFor(()=>evaluate("!document.querySelector('#surface-survey').hidden"),'narrow map');await shot(name+'-narrow-map');check(await evaluate("(()=>{const r=document.querySelector('#surface-survey').getBoundingClientRect();return r.x>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})()"),'map clipped');await click('#surface-survey header button');await waitFor(()=>evaluate("document.querySelector('#surface-survey').hidden"),'map close');await press('i','KeyI',73);await waitFor(modal,'narrow inventory');await click('[data-tab=craft]');await click('[data-recipe=repairbay]');await shot(name+'-narrow-recipe');
      await press('Escape','Escape',27);await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
      steps.push('Four art frames; all 11 dock slots, map open/close and repair recipe accessible at 640×540.');
      const gl=await get('s.game.renderer.gl?.getError()??0');result.push({name,steps,angles,errors:[...errors],gl});console.log(JSON.stringify(result.at(-1)));
      if(name!=='solo')await get("(async()=>{await s.session.close();return true})()");
    }catch(error){console.error(name,error.message,errors);await shot(name+'-failed').catch(()=>{});result.push({name,steps,angles,errors:[...errors,error.message]});throw error;}
  }
}finally{socket?.close();browser.kill();server.close();await writeFile(join(out,'report.json'),JSON.stringify(result,null,2));await gameServer.gracefullyShutdown(false);
 if(resolve(profile).startsWith(resolve(tmpdir())+sep+'ashfall-dot-smoke-'))await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:200}).catch(()=>{});
}
if(result.length!==(process.env.UI_MODE?1:2)||result.some(r=>r.errors.length||r.gl))process.exitCode=1;
