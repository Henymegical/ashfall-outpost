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
const out=resolve('.dot-reports/medgel-smoke-'+label);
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
      const clean='if(new URLSearchParams(location.search).has("qaFresh")){localStorage.clear();const u=new URL(location.href);u.searchParams.delete("qaFresh");history.replaceState(null,"",u)}\n';
      data=Buffer.from(clean+data.toString('utf8').replaceAll(':2567',':'+gamePort).replace(/new ([\w$]+)\.Game\(\{type:\1\.AUTO,parent:"game"/,'window.__ashTestGame=new $1.Game({type:$1.AUTO,parent:"game"'));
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
    await call('Input.dispatchKeyEvent',{type:'keyDown',...fields}); if(key.toLowerCase()!=='k')await wait(100);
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
        return point;
      }
    }
    throw Error('Could not point at '+kind);
  };
  const check=(condition,message)=>{if(!condition)throw Error(message);};
  const bagNumber=key=>evaluate(`Number(document.querySelector('[data-bag="${key}"]').textContent)`);
  const unitRead=(kind,property)=>get(`s.units.find(p=>p.kind===${JSON.stringify(kind)})?.[${JSON.stringify(property)}]`);
  const exactProgress=()=>evaluate("(()=>{const fill=document.getElementById('machine-progress'),label=parseFloat(document.getElementById('machine-progress-value').textContent);return Math.abs(100*fill.getBoundingClientRect().width/fill.parentElement.clientWidth-label)<2})()");
  const status=()=>get("({health:s.health,modules:s.expedition?.rocketModules??s.snapshot?.cave?.rocketModules,stage:s.expedition?.sample?.stage??s.snapshot?.cave?.expedition?.stage})");
  const fixtureBag={ore:4,metal:40,stone:20,fiber:8,crystal:14,alloy:2,medgel:0};
  const terrain=createTerrain(8237);
  const placeAt=async(kind,key,x,y)=>{
    await press(String(key),'Digit'+key,48+key);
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
    await call('Page.navigate',{url:'about:blank'});await waitFor(()=>evaluate("location.href==='about:blank'"),'blank document');
    await call('Storage.clearDataForOrigin',{origin:base,storageTypes:'local_storage'});
    await call('Page.navigate',{url:base+url+'&qaFresh=1'});
    await waitFor(()=>get('!!s.position&&!!s.cameraAnchor&&!!s.stock&&!!s.refreshUI'),name+' ready');
    if(name==='solo'){
      const saved=await get("(()=>{s.saveProgress();const key=Object.keys(localStorage).find(k=>k.startsWith('ashfall.world.'));return {key,data:JSON.parse(localStorage.getItem(key))}})()");
      check(saved?.data?.seed===8237,'failed to read actual save structure');
      const data={...saved.data,bag:{...saved.data.bag,...fixtureBag},health:40,sample:{stage:'delivered',carrier:null},rocketModules:0};
      const script=await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(location.origin===${JSON.stringify(base)})localStorage.setItem(${JSON.stringify(saved.key)},${JSON.stringify(JSON.stringify(data))});`});
      await call('Page.reload');
      await waitFor(async()=>await get('!!s.cameraAnchor&&s.health===40&&s.expedition?.sample?.stage==="delivered"')&&await bagNumber('metal')===fixtureBag.metal,'solo fixture loaded');
      await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:script.identifier});
    }else if(name==='online'){
      const connected=await waitFor(()=>get("s.connectionStatus==='connected'&&s.session.roomId&&{room:s.session.roomId,id:s.session.playerId}"),'online room');
      room=matchMaker.getLocalRoomById(connected.room);playerId=connected.id;
      const player=room.match.players.get(playerId);
      Object.assign(player.bag,fixtureBag);player.health=40;room.match.expedition={stage:'delivered',carrier:null};room.match.rocketModules=0;
    }else{
      await evaluate(`(()=>{const m=window.__ashTestLocalMatch;if(!m)throw Error('Local fixture instrumentation missing');const p=m.players.get('local');Object.assign(p.bag,${JSON.stringify(fixtureBag)});p.health=40;m.expedition={stage:'delivered',carrier:null};m.rocketModules=0;return true})()`);
    }
    await waitFor(async()=>{const s=await status();return s.health===40&&s.stage==='delivered'&&await bagNumber('metal')===fixtureBag.metal;},name+' fixture applied');
    check(await bagNumber('alloy')===2&&await stock('medbay')===0,'fixture preloaded production');
    await wait(450);
  };

  const scenarios=[['solo','/?seed=8237'],['online','/?coop=online&seed=8237']].filter(([n])=>!process.env.UI_MODE||process.env.UI_MODE===n);
  const isCave=name=>get(name==='solo'?"s.scene.key==='Cave'":"s.zone==='cave'");
  const caveState=name=>get(name==='solo'?"({health:s.health,kitText:s.prompt?.text})":"({health:s.health,medgel:s.bag.medgel,kitText:s.caveText?.text})");
  for(const [name,url] of scenarios){
    errors.length=0;const steps=['Fixture raw resources incl 2 alloy and 40 HP, delivered sample unrelated; no medgel or new buildings. Displacement near cave mouth/exit used only for transition.'],feedback={};
    try{
      await prepare(name,url);
      await openCraft('medbay');await click('#craft');await waitFor(async()=>await stock('medbay')===1&&await bagNumber('alloy')===0,'real medbay recipe');
      check(await bagNumber('metal')===38&&await bagNumber('fiber')===6,'medbay cost');
      await press('Escape','Escape',27);await placeAt('medbay',0,1184,960);
      await openTarget('medbay');await click('[data-count=all]');await click('[data-resource=fiber] [data-put]');await waitFor(()=>get('s.openUnit.fiber===6'),'load real fiber');
      check(await evaluate("document.querySelector('#machine-pack').disabled"),'pack available without generator');
      await press('Escape','Escape',27);await placeAt('machine',5,1280,960);await openTarget('medbay');
      check(await evaluate("document.querySelector('#machine-pack').disabled"),'pack available before charge');
      await waitFor(()=>evaluate("!document.querySelector('#machine-pack').disabled"),'first charged');
      await click('#machine-pack');await waitFor(async()=>await bagNumber('medgel')===1&&await unitRead('medbay','fiber')===5,'pack one');
      feedback.pack=await label('#modal-feedback');check(/K/.test(feedback.pack),'pack feedback missing K');check((await status()).health===40,'packing healed carrier');
      check(await evaluate("document.querySelector('#machine-pack').disabled&&document.querySelector('#machine-heal').disabled"),'charge shared between pack and heal');
      await shot(name+'-first-pack');
      for(let i=2;i<=3;i++){await waitFor(()=>evaluate("!document.querySelector('#machine-pack').disabled"),'recharge '+i);await click('#machine-pack');await waitFor(async()=>await bagNumber('medgel')===i&&await unitRead('medbay','fiber')===6-i,'pack '+i);}
      await waitFor(()=>get('s.openUnit.elapsed>=4500'),'charge while full');
      check(await evaluate("document.querySelector('#machine-pack').disabled"),'packing above cap enabled');check(await unitRead('medbay','fiber')===3,'full carry spent fiber');
      await shot(name+'-full-pack');
      if(name==='solo'){const r=await get("s.packFieldMedgel(s.openUnit)");check(r.error==='medgel-full','simulation cap rejected incorrectly');}
      else {await get("(()=>{s.sendAction('medgel-pack',{unitId:s.openUnit.id});return true})()");await waitFor(()=>get('s.pending.size===0'),'cap reject');}
      check(await bagNumber('medgel')===3&&await unitRead('medbay','fiber')===3,'cap modified inventory');
      await press('Escape','Escape',27);await openTarget('crate');await click('[data-count="1"]');await click('[data-resource=medgel] [data-put]');await waitFor(async()=>await bagNumber('medgel')===2&&await unitRead('crate','medgel')===1,'store physical medgel');
      await press('Escape','Escape',27);await openTarget('medbay');await click('#machine-pack');await waitFor(async()=>await bagNumber('medgel')===3&&await unitRead('medbay','fiber')===2,'fourth produced after storage');
      await press('Escape','Escape',27);const cappedCratePointer=await openTarget('crate');
      check(await evaluate("document.querySelector('[data-resource=medgel] [data-take]').disabled"),'take beyond cap enabled');
      check(await evaluate("document.querySelector('#take-all').disabled"),'take-all enabled with only capped medgel');check(await bagNumber('medgel')===3&&await unitRead('crate','medgel')===1,'take-all cap changed cargo');
      await shot(name+'-crate-cap');await press('Escape','Escape',27);
      const crateStock=await stock('crate');await mouse('mouseMoved',cappedCratePointer.x,cappedCratePointer.y);await waitFor(()=>get('s.targetUnit()?.kind==="crate"'),'crate target for manual dismantle');await press('x','KeyX',88);
      await waitFor(()=>get('s.notice?.includes("биогеля")'), 'specific capped dismantle warning');
      check(await unitRead('crate','medgel')===1&&await bagNumber('medgel')===3&&await stock('crate')===crateStock,'manual dismantle discarded cargo or returned stock');await shot(name+'-crate-dismantle-protected');
      steps.push('Medbay craft/place, manual fiber and generator, shared charge; 3 kits pack cap enforced by real UI and simulation; crate storage physical, take-all respects carry cap, and actual X cannot discard capped cargo.');
      await press('k','KeyK',75);await waitFor(async()=>(await status()).health===65&&await bagNumber('medgel')===2,'surface +25');
      await press('k','KeyK',75);await wait(250);check((await status()).health===65&&await bagNumber('medgel')===2,'surface cooldown bypassed');
      await openTarget('crate');await click('[data-resource=medgel] [data-take]');await waitFor(async()=>await bagNumber('medgel')===3&&await unitRead('crate','medgel')===0,'withdraw after capacity freed');
      await press('Escape','Escape',27);
      const mouth=terrain.mouth;await setPosition(mouth.x+mouth.w/2,mouth.y+mouth.h+10);await press('t','KeyT',84);await waitFor(()=>isCave(name),'real cave transition');
      await waitFor(async()=>{const v=await caveState(name);return v?.health===65&&(name==='solo'?v.kitText?.includes('Биогель K: 3'):v.medgel===3);},'cave inherited health and kits');
      await wait(2600);await press('k','KeyK',75);await waitFor(async()=>{const v=await caveState(name);return v?.health===90&&v.kitText?.includes('Биогель K: 2')&&(name==='solo'||v.medgel===2);},'cave +25 consumes 1');
      await waitFor(async()=>/Биогель: \+25/.test((await caveState(name))?.kitText??''),'visible cave healing confirmation');await shot(name+'-cave-heal');await press('k','KeyK',75);await waitFor(async()=>/перезаряжается/.test((await caveState(name))?.kitText??''),'visible cave cooldown feedback');check((await caveState(name)).health===90,'cave cooldown bypassed');
      const exit=await get(name==='solo'?'s.layout.exit':'s.caveLayout.exit');
      if(name==='online'){const p=room.match.players.get(playerId);Object.assign(p,{x:exit.x,y:exit.y});p.input={x:0,y:0};p.moveQueue.length=0;await wait(500);}
      else{await get('(()=>{Object.assign(s.position,'+JSON.stringify(exit)+');return true})()');await wait(100);}
      await press('t','KeyT',84);await waitFor(async()=>!(await isCave(name))&&await get('!!s.refreshUI'),'real surface return');
      await waitFor(async()=>(await status()).health===100&&await bagNumber('medgel')===2,'return health capped, kits persisted');
      await press('k','KeyK',75);await wait(250);check((await status()).health===100&&await bagNumber('medgel')===2,'full HP consumed kit');
      if(name==='solo'){await get("(()=>{s.saveProgress();return true})()");await call('Page.reload');await waitFor(async()=>{const v=await status();return v?.health===100&&await bagNumber('medgel')===2;},'real save reload preserves kits and health');}
      steps.push('Actual K surface +25, immediate cooldown rejected, crate withdrawal capped, actual T cave entry/exit from labeled position fixture, cave +25, cooldown and full health no use. '+(name==='solo'?' Solo save/reload preserved health and kit inventory.':'')+'');
      const gl=await get('s.game.renderer.gl?.getError()??0');result.push({name,steps,feedback,errors:[...errors],gl});console.log(JSON.stringify(result.at(-1)));
      if(name!=='solo')await get("(async()=>{await s.session.close();return true})()");
    }catch(error){console.error(name,error.message,errors);await shot(name+'-failed').catch(()=>{});result.push({name,steps,feedback,errors:[...errors,error.message]});throw error;}
  }
}finally{socket?.close();browser.kill();server.close();await writeFile(join(out,'report.json'),JSON.stringify(result,null,2));await gameServer.gracefullyShutdown(false);
 if(resolve(profile).startsWith(resolve(tmpdir())+sep+'ashfall-dot-smoke-'))await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:200}).catch(()=>{});
}
if(result.length!==(process.env.UI_MODE?1:2)||result.some(r=>r.errors.length||r.gl))process.exitCode=1;
