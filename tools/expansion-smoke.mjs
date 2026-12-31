import {isExcavatable} from '../shared/simulation/cave-excavation.js';
import {surveyCave} from '../shared/simulation/cave-layout.js';
import {roomEventSites} from '../shared/simulation/cave-events.js';
import {shaftSite,shaftDiscovered} from '../shared/simulation/cave-sector.js';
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
const root=resolve(process.argv[2]||'dist'), label=process.argv[3]||'current',seed=Number(process.env.EXPANSION_SEED??8237)>>>0;
if(!/^[a-zA-Z0-9_-]+$/.test(label))throw Error('Use an alphanumeric benchmark label');
const out=resolve('.dot-reports/expansion-smoke-'+label);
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
  const waitFor=async(fn,label,max=300)=>{for(let i=0;i<max;i++){const value=await fn();if(value)return value;await wait(150);}throw new Error('Timed out: '+label);};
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
  const openTarget=async(kind,x=null,y=null)=>{
    const select="p.kind==="+JSON.stringify(kind)+(x===null?"":"&&p.x==="+x+"&&p.y==="+y);
    // Read scene geometry to point at the actual visible object. No position,
    // cargo, scene state or server commands are modified by test code.
    const candidates=await get(`(()=>{let u=s.units.find(p=>${select});if(!u)return [];
       const cam=s.cameras.main,a=cam.getWorldPoint(0,0),b=cam.getWorldPoint(1,1);
       const points=[];
       for(const y of [0,-5,-9,-18,-28,-36,-46])for(const x of [0,-4,4,-10,10]){
         points.push({x:(u.view.x+x-a.x)/(b.x-a.x),y:(u.view.y+y-a.y)/(b.y-a.y)});
       }return points;})()`);
    for(const point of candidates){
      if(point.x<0||point.x>1280||point.y<0||point.y>800)continue;
      await mouse('mouseMoved',point.x,point.y);
      if(await get(`((p)=>p&&${select})(s.targetUnit())`)){
        await mouse('mousePressed',point.x,point.y,{button:'right',clickCount:1});
        await mouse('mouseReleased',point.x,point.y,{button:'right',clickCount:1});
        await waitFor(async()=>await get("((p)=>p&&"+select+")(s.openUnit)"),kind+' open');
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
  const fixtureBag=process.env.DOCK_ONLY?{ore:0,metal:45,stone:25,fiber:15,crystal:30,alloy:25,hematite:8}:process.env.FOLLOW_ONLY?{ore:0,metal:0,stone:0,fiber:0,crystal:0,alloy:0,hematite:0,mechanism:3,circuit:1,cell:2,wire:10}:(process.env.FREIGHT_ONLY||process.env.INDUSTRY_ONLY)?{ore:0,metal:0,stone:0,fiber:0,crystal:0,alloy:0,hematite:0,mechanism:2,wire:4,cell:1}:process.env.ASSEMBLY_ONLY?{ore:0,metal:0,stone:3,fiber:0,crystal:2,alloy:3,hematite:4,cuprite:6,cassiterite:2,resonite:7,sulfur:2}:process.env.GEOLOGY_ONLY?{ore:4,metal:0,stone:0,fiber:0,crystal:0,alloy:0}:{ore:8,metal:45,stone:25,fiber:15,crystal:30,alloy:25};
  const terrain=createTerrain(seed);
  const oldTunnel=process.env.MIGRATION_ONLY?(()=>{
    const l=surveyCave(1,seed),pad=l.padding,cols=l.grid[0].length;
    for(let y=pad+1;y<pad+27;y++)for(let x=pad+2;x<pad+12;x++){
      if(l.grid[y][x]!=='.'||!Array.from({length:x-pad},(_,i)=>l.grid[y][pad+i]).every(c=>c==='#'||c==='d'))continue;
      const depleted=Array.from({length:x-pad-1},(_,i)=>(y-pad)*36+i+1);
      return {y,pad,cols,depleted,oldRim:y*cols+pad,beyond:y*cols+pad-1};
    }
    throw Error('No old boundary tunnel fixture');
  })():null;

  const placeAt=async(kind,key,x,y)=>{
    if(key!==null)await press(String(key),'Digit'+key,48+key);else{await press('i','KeyI',73);await waitFor(modal,kind+' inventory');await click('[data-tab=bag]');await click('#cards [data-item='+kind+']');await click('#place');}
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
      await get(`(()=>{s.position={x:${x},y:${y}};s.drawPlayer?.();return true})()`);
    }
    await waitFor(()=>get(`Math.hypot(s.position.x-${x},s.position.y-${y})<1`),'fixture position');
    await wait(350);
  };
  const prepare=async(name,url)=>{
    room=null;playerId=null;mode=name;
    await call('Page.navigate',{url:'about:blank'});await waitFor(()=>evaluate("location.href==='about:blank'"),'blank document');
    await call('Storage.clearDataForOrigin',{origin:base,storageTypes:'local_storage'});
    await call('Page.navigate',{url:base+url+'&qaFresh=1&legacyPassage=1'});
    await waitFor(()=>get('!!s.position&&!!s.cameraAnchor&&!!s.stock&&!!s.refreshUI'),name+' ready');
    if(name==='solo'){
      const saved=await get("(()=>{s.saveProgress();const key=Object.keys(localStorage).find(k=>k.startsWith('ashfall.world.'));return {key,data:JSON.parse(localStorage.getItem(key))}})()");
      check(saved?.data?.seed===seed,'failed to read actual save structure');
      const data={...saved.data,bag:{...saved.data.bag,...fixtureBag},health:70,sample:{stage:(process.env.GEOLOGY_ONLY||process.env.DEPTH_ONLY||process.env.ASSEMBLY_ONLY||process.env.FAR_ONLY||process.env.FREIGHT_ONLY||process.env.INDUSTRY_ONLY||process.env.FOLLOW_ONLY||process.env.DEEP_FAUNA_ONLY||process.env.MAP_ONLY||process.env.ANNEX_ONLY||process.env.REMOTE_ONLY||process.env.DOCK_ONLY||process.env.MINERAL_ONLY||process.env.RESEARCH_ONLY||process.env.SURFACE_ART_ONLY||process.env.PASSAGE_ONLY)?'open':'delivered',carrier:null},rocketModules:0};
      if(oldTunnel){data.depleted=oldTunnel.depleted;data.caveLevels={1:{geometryVersion:1,kills:[],visited:oldTunnel.depleted,depleted:oldTunnel.depleted,roomEvents:[],trialReady:[]}};}
      const script=await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(location.origin===${JSON.stringify(base)})localStorage.setItem(${JSON.stringify(saved.key)},${JSON.stringify(JSON.stringify(data))});`});
      await call('Page.reload');
      await waitFor(async()=>await get('!!s.cameraAnchor&&s.health===70&&s.expedition?.sample?.stage==="open"')&&await bagNumber('metal')===fixtureBag.metal,'solo fixture loaded');
      await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:script.identifier});
      if(!process.env.GEOLOGY_ONLY&&!process.env.DEPTH_ONLY&&!process.env.ASSEMBLY_ONLY&&!process.env.FAR_ONLY&&!process.env.FREIGHT_ONLY&&!process.env.INDUSTRY_ONLY&&!process.env.FOLLOW_ONLY&&!process.env.DEEP_FAUNA_ONLY&&!process.env.MAP_ONLY&&!process.env.ANNEX_ONLY&&!process.env.REMOTE_ONLY&&!process.env.DOCK_ONLY&&!process.env.MINERAL_ONLY&&!process.env.RESEARCH_ONLY&&!process.env.SURFACE_ART_ONLY&&!process.env.PASSAGE_ONLY)await get("(s.expedition.sample={stage:'delivered',carrier:null},true)");
    }else if(name==='online'){
      const connected=await waitFor(()=>get("s.connectionStatus==='connected'&&s.session.roomId&&{room:s.session.roomId,id:s.session.playerId}"),'online room');
      room=matchMaker.getLocalRoomById(connected.room);playerId=connected.id;
      const player=room.match.players.get(playerId);
      Object.assign(player.bag,fixtureBag);player.health=70;room.match.expedition={stage:(process.env.GEOLOGY_ONLY||process.env.DEPTH_ONLY||process.env.ASSEMBLY_ONLY||process.env.FAR_ONLY||process.env.FREIGHT_ONLY||process.env.INDUSTRY_ONLY||process.env.FOLLOW_ONLY||process.env.DEEP_FAUNA_ONLY||process.env.MAP_ONLY||process.env.ANNEX_ONLY||process.env.REMOTE_ONLY||process.env.DOCK_ONLY||process.env.MINERAL_ONLY||process.env.RESEARCH_ONLY||process.env.SURFACE_ART_ONLY||process.env.PASSAGE_ONLY)?'open':'delivered',carrier:null};room.match.rocketModules=0;
    }else{
      await evaluate(`(()=>{const m=window.__ashTestLocalMatch;if(!m)throw Error('Local fixture instrumentation missing');const p=m.players.get('local');Object.assign(p.bag,${JSON.stringify(fixtureBag)});p.health=70;m.expedition={stage:${JSON.stringify((process.env.GEOLOGY_ONLY||process.env.DEPTH_ONLY||process.env.ASSEMBLY_ONLY||process.env.FAR_ONLY||process.env.FREIGHT_ONLY||process.env.INDUSTRY_ONLY||process.env.FOLLOW_ONLY||process.env.DEEP_FAUNA_ONLY||process.env.MAP_ONLY||process.env.ANNEX_ONLY||process.env.REMOTE_ONLY||process.env.DOCK_ONLY||process.env.MINERAL_ONLY||process.env.RESEARCH_ONLY||process.env.SURFACE_ART_ONLY||process.env.PASSAGE_ONLY)?'open':'delivered')},carrier:null};m.rocketModules=0;return true})()`);
    }
    await waitFor(async()=>{const s=await status();return s.health===70&&s.stage===((process.env.GEOLOGY_ONLY||process.env.DEPTH_ONLY||process.env.ASSEMBLY_ONLY||process.env.FAR_ONLY||process.env.FREIGHT_ONLY||process.env.INDUSTRY_ONLY||process.env.FOLLOW_ONLY||process.env.DEEP_FAUNA_ONLY||process.env.MAP_ONLY||process.env.ANNEX_ONLY||process.env.REMOTE_ONLY||process.env.DOCK_ONLY||process.env.MINERAL_ONLY||process.env.RESEARCH_ONLY||process.env.SURFACE_ART_ONLY||process.env.PASSAGE_ONLY)?'open':'delivered')&&await bagNumber('metal')===fixtureBag.metal;},name+' fixture applied');
    check(await bagNumber('alloy')===fixtureBag.alloy&&await stock('workbench')===5&&await stock('battery')===5,'fixture preloaded new buildings');
    await wait(450);
  };
  const craftOne=async kind=>{const before=await stock(kind);await openCraft(kind);await click('#craft');await waitFor(async()=>await stock(kind)===before+1,kind+' actual craft');await press('Escape','Escape',27);};
  const inspectT=async(kind,x,y)=>{await setPosition(x,y);await openTarget(kind);};
  const close=()=>press('Escape','Escape',27);
  const floor=()=>get('s.layout?.sector??s.caveSector??0');
  const activeCave=()=>get('s.sys.settings.key==="Cave"||s.zone==="cave"');
  const claims=()=>get("s.snapshot?.cave?.roomEventClaims??[...(s.expedition?.roomEvents??[])]");
  const setHealth=async hp=>{
    if(mode==='online')room.match.players.get(playerId).health=hp;
    else if(mode==='local')await evaluate(`window.__ashTestLocalMatch.players.get('local').health=${hp}`);
    else await get(`(()=>{s.health=${hp};if(s.base)s.base.health=${hp};return true})()`);
    await waitFor(()=>get(`s.health===${hp}`),'fixture health');
  };
  const clearRoomDanger=async sector=>{
    // Hazard isolation fixture only, not a played clear. All claims, tools,
    // damage, trial and passage commands still use the real browser input.
    if(mode==='online'){const c=room.match.caves.get(sector);c.enemies=[];c.vents=[];}
    else if(mode==='local')await evaluate(`(()=>{const c=window.__ashTestLocalMatch.caves.get(${sector});c.enemies=[];c.vents=[];return true})()`);
    else await get("(()=>{for(const e of s.enemies)e.view?.destroy();s.enemies=[];s.vents=[];return true})()");
    await wait(250);
  };
  const scenarios=[['solo','/?seed='+seed],['local','/?coop=local&seed='+seed],['online','/?coop=online&seed='+seed]].filter(([name])=>!process.env.UI_MODE||process.env.UI_MODE===name);
  for(const [name,url] of scenarios){errors.length=0;const steps=[],screens=[];
    try{
      await prepare(name,url);console.log(name,'ready');
      if(!process.env.WALL_ONLY&&!process.env.GEOLOGY_ONLY&&!process.env.DEPTH_ONLY&&!process.env.ASSEMBLY_ONLY&&!process.env.FAR_ONLY&&!process.env.FREIGHT_ONLY&&!process.env.INDUSTRY_ONLY&&!process.env.FOLLOW_ONLY&&!process.env.DEEP_FAUNA_ONLY&&!process.env.MAP_ONLY&&!process.env.ANNEX_ONLY&&!process.env.REMOTE_ONLY&&!process.env.DOCK_ONLY&&!process.env.MINERAL_ONLY&&!process.env.RESEARCH_ONLY&&!process.env.SURFACE_ART_ONLY&&!process.env.PASSAGE_ONLY){
      await openTarget('relay');await click('#machine-scanner');await waitFor(async()=>(await status()).stage==='installed','actual analyzer installed');await close();
      await placeAt('machine',5,1344,960);await placeAt('turret',6,960,928);await placeAt('turret',6,1248,832);
      for(const [kind,x,y] of [['battery',1024,928],['dampener',1248,896],['workbench',1216,992],['feeder',1088,1088]]){
        await craftOne(kind);await setPosition(1120,1010);await placeAt(kind,null,x,y);console.log(name,'built',kind);
      }
      await setPosition(1120,1010);
      // Rotate the newly installed one-cell loader twice so its input faces west.
      await inspectT('feeder',1088,1053);let dir=await unitRead('feeder','dir');for(let i=0;dir!==0&&i<4;i++){await click('#machine-output');await wait(150);dir=await unitRead('feeder','dir');}check(dir===0,'feeder direction');
      check(await evaluate("Boolean(document.querySelector('#machine-filter'))"),'filter control missing');await click('#machine-filter');await press('ArrowDown','ArrowDown',40);await press('ArrowDown','ArrowDown',40);await press('Enter','Enter',13);await waitFor(async()=>await unitRead('feeder','filter')==='crystal','actual filter selection');await close();
      await setPosition(1120,1010);await placeAt('belt',2,1120,1088);await inspectT('belt',1120,1051);dir=await unitRead('belt','dir');for(let i=0;dir!==0&&i<4;i++){await click('#machine-output');await wait(150);dir=await unitRead('belt','dir');}check(dir===0,'belt direction');await close();
      await setPosition(1120,1010);await placeAt('crate',4,1152,1088);await inspectT('crate',1056,1055);await click('[data-resource=crystal] [data-put]');await click('[data-resource=crystal] [data-put]');await close();
      await waitFor(()=>get("s.units.find(p=>p.kind==='crate'&&p.x===1152)?.crystal===2"),'actual warehouse → filtered loader → belt → warehouse',250);steps.push('craft, build and route two physically loaded crystals through the filtered warehouse feeder');
      await inspectT('machine',1310,992);await waitFor(()=>get("s.units.find(p=>p.kind==='battery')?.elapsed>1000"),'reserve charged');await click('#machine-power');await waitFor(()=>get("s.units.find(p=>p.kind==='machine')?.enabled===false&&s.units.find(p=>p.kind==='battery')?.powered&&s.units.find(p=>p.kind==='turret')?.powered"),'battery preserves actual powered machinery');await click('#machine-power');await close();steps.push('generator off retains real powered network via reserve; generator restores recharge');
      await inspectT('dampener',1320,905);await click('[data-resource=crystal] [data-put]');await waitFor(()=>get("s.units.find(p=>p.kind==='dampener')?.crystal===1"),'dampener fuel');await close();
      await inspectT('workbench',1300,1010);await click('[data-gear=suit]');await waitFor(()=>get('s.gear?.suit===1'),'actual suit upgrade');await click('[data-gear=cutter]');await waitFor(()=>get('s.gear?.cutter===1'),'actual cutter upgrade');await shot(name+'-workbench');await close();steps.push('powered workbench actually spends resources and installs both personal gear upgrades');
      await press('i','KeyI',73);await waitFor(modal,'journal inventory');await click('[data-tab=journal]');check(await evaluate("document.querySelector('#journal-goals').textContent.includes('Надёжная энергосеть')&&document.querySelector('#journal-summary').textContent.includes('Костюм 1/3')"),'actual journal progress');await shot(name+'-journal');await close();
      await setPosition(1120,1010);await shot(name+'-base');for(let i=0;i<4;i++){const yaw=await get('s.viewAngle');await press('e','KeyE',69);await waitFor(()=>get(`Math.abs(s.viewAngle-(${yaw+90}))<.2`),'base camera turn');await shot(name+'-base-'+i);}steps.push('journal and new building art visible in four camera angles');
      }
      if(process.env.PASSAGE_ONLY){
        const {surveyPassage,PASSAGE_UPPER,PASSAGE_LOWER}=await import('../shared/simulation/passage.js');const preparations=[];
        if(mode==='online'){room.match.ecology.groups=[];room.match.enemies=[];room.match.surfaceHazards=[];}
        else if(mode==='local')await evaluate("(()=>{const m=window.__ashTestLocalMatch;m.ecology.groups=[];m.enemies=[];m.surfaceHazards=[];return true})()");
        else await get("(()=>{s.ecology.groups=[];s.enemies=[];s.surfaceHazards=[];return true})()");
        const zone=()=>get("s.zone??(s.sys.settings.key==='Passage'?'passage':s.sys.settings.key==='Cave'?'cave':'surface')");
        const hold=async(keys,ms=280)=>{
          const fields=keys.split('').map(key=>({key,code:'Key'+key.toUpperCase(),windowsVirtualKeyCode:key.toUpperCase().charCodeAt(0)}));
          for(const field of fields)await call('Input.dispatchKeyEvent',{type:'keyDown',...field});
          await wait(ms);for(const field of fields)await call('Input.dispatchKeyEvent',{type:'keyUp',...field});await wait(100);
        };
        // Closed-loop ordinary keyboard control. Coordinates guide the test
        // only; inside the passage no fixture movement or server commands.
        const walk=async(target,done,max=80)=>{
          for(let n=0;n<max;n++){
            if(await done())return;
            const current=await get("({position:s.motion?.position??s.position,yaw:s.viewAngle,sector:s.layout?.sector??0,zone:s.zone??(s.sys.settings.key==='Passage'?'passage':s.sys.settings.key==='Cave'?'cave':'surface')})");if(!current){await wait(150);continue;}
            let delta;
            if(current.zone==='surface'){delta=withTerrain(terrain,()=>withYaw(current.yaw,()=>{const p=projectSurface(current.position.x,current.position.y),q=projectSurface(target.x,target.y);return {x:q.x-p.x,y:q.y-p.y};}));}
            else delta=await get(`(()=>{const p=s.layout.relief.project(s.position.x,s.position.y),q=s.layout.relief.project(${target.x},${target.y});return {x:q.x-p.x,y:q.y-p.y};})()`);
            const scale=Math.max(Math.abs(delta.x),Math.abs(delta.y)),keys=(Math.abs(delta.x)/scale>.35?(delta.x>0?'d':'a'):'')+(Math.abs(delta.y)/scale>.35?(delta.y>0?'s':'w'):'');
            if(keys)await hold(keys,Math.max(100,Math.min(320,scale*4)));else await wait(150);
          }
          throw Error('Ordinary passage walking timed out '+JSON.stringify(target));
        };
        const mouth=terrain.mouth,approach={x:mouth.x+mouth.w/2,y:mouth.y+mouth.h+36};
        await setPosition(approach.x,approach.y);await walk({x:mouth.x+mouth.w/2,y:mouth.y+mouth.h/2},async()=>await zone()==='passage');
        const corridor=surveyPassage(seed,1);await waitFor(()=>get('!!s.passageText&&!!s.cameraAnchor'),'actual ramp scene');preparations.push({region:'passage1',...await get('s.lastRegionPreparation??{}')});let seamPeer;
        if(process.env.SEAM_PEER&&mode==='online'){
          const {Client}=await import('@colyseus/sdk'),{PROTOCOL_VERSION,COMMAND_MESSAGE,RESULT_MESSAGE}=await import('../shared/protocol/index.js');
          seamPeer=await new Client(endpoint).joinById(room.roomId,{version:PROTOCOL_VERSION});seamPeer.onMessage(RESULT_MESSAGE,()=>{});
          const peerPlayer=room.match.players.get(seamPeer.sessionId);Object.assign(peerPlayer,{x:approach.x+8,y:approach.y+28});
          await waitFor(()=>get(`s.undergroundSeamsVisual?.entries.get('upper')?.cells>0&&s.undergroundSeamsVisual.entries.get('upper').peers.get(${JSON.stringify(seamPeer.sessionId)})?.visible`),'real adjacent surface peer visible from ramp');
          await shot(name+'-across-upper-seam');
        }
        await shot(name+'-ramp-entry');
        await walk({x:corridor.upper.x,y:416},async()=>await get('s.position.y<455'));
        await shot(name+'-ramp-midway');await walk(corridor.upper,async()=>await zone()==='surface');await waitFor(()=>get('!!s.cameraAnchor'),'return surface end');check(await get('s.health')===70,'U-turn did not grant free cave heal');
        await wait(1500);await setPosition(approach.x,approach.y);await walk({x:mouth.x+mouth.w/2,y:mouth.y+mouth.h/2},async()=>await zone()==='passage');
        if(seamPeer){
          const {COMMAND_MESSAGE}=await import('../shared/protocol/index.js');const p=room.match.players.get(seamPeer.sessionId);Object.assign(p,approach);seamPeer.send(COMMAND_MESSAGE,{type:'cave-door',id:1});
          await waitFor(()=>p.zone==='cave','second real peer entered grotto');const cave=room.match.caves.get(1);cave.enemies=[];cave.vents=[];Object.assign(p,{x:cave.layout.exit.x+24,y:cave.layout.exit.y-68});
          await walk({x:corridor.lower.x,y:corridor.lower.y+140},async()=>await get(`s.position.y<${corridor.lower.y+160}`));
          await waitFor(()=>get(`s.undergroundSeamsVisual?.entries.get('lower')?.cells>0&&s.undergroundSeamsVisual.entries.get('lower').peers.get(${JSON.stringify(seamPeer.sessionId)})?.visible`),'real adjacent cave peer visible from ramp');
          await shot(name+'-across-lower-seam');steps.push('real second SDK peer visible through both adjoining physical regions while in a different simulation region');
        }
        await walk(corridor.lower,async()=>await zone()==='cave');await waitFor(async()=>await floor()===1,'entered first grotto via ramp');preparations.push({region:'cave1',...await get('s.lastRegionPreparation??{}')});await clearRoomDanger(1);await shot(name+'-ramp-underground');
        const l1=surveyCave(1,seed),shaft=shaftSite(l1);await wait(1500);
        const p=[[1,0],[-1,0],[0,1],[0,-1]].map(([dx,dy])=>({x:shaft.x+dx*42,y:shaft.y+dy*42})).find(p=>l1.open(p.x,p.y,12));check(Boolean(p),'shaft approach');
        await setPosition(p.x,p.y);await walk(shaft,async()=>await zone()==='passage');const second=surveyPassage(seed,2);
        await walk(second.lower,async()=>await zone()==='cave');await waitFor(async()=>await floor()===2,'second grotto via actual ramp');preparations.push({region:'cave2',...await get('s.lastRegionPreparation??{}')});await clearRoomDanger(2);await shot(name+'-second-grotto');
        if(seamPeer)await seamPeer.leave();
        if(process.env.PREWARM_ONLY)check(preparations.some(p=>p.usedPrepared),'actual region handoff consumed a completed worker bake '+JSON.stringify(preparations));
        steps.push('ordinary keyboard movement into natural aperture, walked halfway down and reversed, walked full surface-to-cave descent and another physical descent to level 2; no teleport within either connector');
        const gl=await get('s.game.renderer.gl?.getError()??0');result.push({name,steps,errors:[...errors],gl,preparations});console.log(JSON.stringify(result.at(-1)));
        if(name!=='solo')await get("(async()=>{await s.session.close();return true})()");continue;
      }
      if(process.env.ANNEX_ONLY){
        const {caveOreAt}=await import('../shared/simulation/ore-geology.js'),{annexProfile}=await import('../shared/simulation/cave-annexes.js'),{caveRoute}=await import('../shared/simulation/cave-nav.js');
        await setPosition(terrain.entry.x,terrain.entry.y);await press('t','KeyT',84);await waitFor(activeCave,'cave entrance');
        for(let n=1;n<4;n++){await clearRoomDanger(n);const l=surveyCave(n,seed),shaft=shaftSite(l);await setPosition(shaft.x,shaft.y);await press('t','KeyT',84);await waitFor(async()=>await floor()===n+1,'depth '+(n+1));}
        await clearRoomDanger(4);const l=surveyCave(4,seed),a=l.annexes[0],cols=l.grid[0].length,material=annexProfile(a.kind).family;
        check(a&&a.mineralIds.length>=4,'generated physical annex');
        const approach={x:a.gate.x+(a.anchor.x-a.gate.x)*.75,y:a.gate.y+(a.anchor.y-a.gate.y)*.75};
        await setPosition(approach.x,approach.y);check(await get(`!s.layout.open(${a.gate.x},${a.gate.y})&&s.caveWallMap[${Math.floor(a.center.y/64)}][${Math.floor(a.center.x/64)}]==='#'`),'intact gate blocks physical movement and sealed chamber is not rendered as open');
        const aim=async(id,prompt)=>{
          const gx=(id%cols+.5)*64,gy=(Math.floor(id/cols)+.5)*64;let aimed=false;
          for(let angle=0;angle<4&&!aimed;angle++){
            const points=await get(`(()=>{const q=s.position,dx=${gx}-q.x,dy=${gy}-q.y,ax=Math.abs(dx)>=Math.abs(dy)?Math.sign(dx):0,ay=ax?0:Math.sign(dy),cam=s.cameras.main,p=cam.getWorldPoint(0,0),b=cam.getWorldPoint(1,1),points=[];for(const z of [20,30,12,38])for(const offset of [0,10,-10,20,-20]){const a=s.layout.relief.project(${gx}-ax*29-ay*offset,${gy}-ay*29+ax*offset,z);points.push({x:(a.x-p.x)/(b.x-p.x),y:(a.y-p.y)/(b.y-p.y)});}return points;})()`);
            for(const q of points){await mouse('mouseMoved',q.x,q.y);await wait(100);if(await get(`(s.caveText?.text??s.prompt?.text??'').includes(${JSON.stringify(prompt)})`)){aimed=true;break;}}
            if(!aimed){const angle=await get('s.viewAngle');await press('e','KeyE',69);await waitFor(()=>get(`Math.abs(s.viewAngle-(${angle}+90))<.2`),'rotate for wall aim');}
          }check(aimed,'actual face '+prompt);
        };
        await aim(a.gateId,'F — вскрыть боковую полость');await shot(name+'-sealed-annex');await press('f','KeyF',70);await waitFor(()=>get(`s.layout.dug.has(${a.gateId})&&s.caveWallMap[${Math.floor(a.center.y/64)}][${Math.floor(a.center.x/64)}]!== '#'`),'real gate excavation and visible chamber reveal');await shot(name+'-annex-open');
        l.dug.add(a.gateId);const realVeins=l.grid.flatMap((row,y)=>row.flatMap((ch,x)=>ch==='c'?[{x:(x+.5)*64,y:(y+.5)*64,id:y*cols+x}]:[]));
        const walk=async(target)=>{
          for(let i=0;i<80;i++){
            const p=await get('s.position');if(Math.hypot(p.x-target.x,p.y-target.y)<19)return;
            const delta=await get(`(()=>{const p=s.layout.relief.project(s.position.x,s.position.y),q=s.layout.relief.project(${target.x},${target.y});return {x:q.x-p.x,y:q.y-p.y};})()`);
            const scale=Math.max(Math.abs(delta.x),Math.abs(delta.y)),keys=(Math.abs(delta.x)/scale>.35?(delta.x>0?'d':'a'):'')+(Math.abs(delta.y)/scale>.35?(delta.y>0?'s':'w'):'');
            const fields=keys.split('').map(key=>({key,code:'Key'+key.toUpperCase(),windowsVirtualKeyCode:key.toUpperCase().charCodeAt(0)}));
            for(const f of fields)await call('Input.dispatchKeyEvent',{type:'keyDown',...f});await wait(Math.max(80,Math.min(280,scale*4)));for(const f of fields)await call('Input.dispatchKeyEvent',{type:'keyUp',...f});await wait(80);
          }throw Error('annex physical route blocked');
        };
        const path=caveRoute(l,realVeins,approach,a.center);check(path&&!path.blocked,'real route opens');
        for(const q of path.points.slice(1))await walk(q);await shot(name+'-inside-annex');
        let ore;
        for(const id of a.mineralIds){const gx=(id%cols+.5)*64,gy=(Math.floor(id/cols)+.5)*64;for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
          const p={x:gx+dx*48,y:gy+dy*48},route=caveRoute(l,realVeins,a.center,p);if(route&&!route.blocked){ore={id,p,route};break;}
        }if(ore)break;}
        check(ore,'physical annex mineral approach');for(const q of ore.route.points.slice(1))await walk(q);await aim(ore.id,'F — '+caveOreAt(l,ore.id).name+' · месторождение');const before=mode==='online'?room.match.players.get(playerId).bag[material]:await get('s.base?Number(s.prompt.text.match(/Гематит\s+(\d+)/u)?.[1]??0):0');
        await press('f','KeyF',70);await waitFor(()=>get(`s.layout.dug.has(${ore.id})`),'actual rich annex mineral mined');
        if(mode==='online')check(room.match.players.get(playerId).bag[material]>=before+caveOreAt(l,ore.id).grade,'exact rich mineral awarded');
        await shot(name+'-annex-mined');await press('m','KeyM',77);await waitFor(()=>evaluate("!document.querySelector('#cave-survey').hidden"),'annex on map');await shot(name+'-annex-map');await press('m','KeyM',77);
        steps.push('real descents to level4, physical wall gate removed using F, ordinary keyboard exploration of previously sealed chamber, actual rich mineral mined, opened chamber visible on map');
        const gl=await get('s.game.renderer.gl?.getError()??0');result.push({name,steps,errors:[...errors],gl,annex:a.id,gateId:a.gateId,oreId:ore.id,grade:caveOreAt(l,ore.id).grade,patch:await get('s.lastExcavationMaterialProfile')});console.log(JSON.stringify(result.at(-1)));
        if(name!=='solo')await get("(async()=>{await s.session.close();return true})()");continue;
      }
      if(process.env.MAP_ONLY){
        await setPosition(terrain.entry.x,terrain.entry.y);await press('t','KeyT',84);await waitFor(activeCave,'cave entrance');await clearRoomDanger(1);
        await press('m','KeyM',77);await waitFor(()=>evaluate("!document.querySelector('#cave-survey').hidden"),'large cave map');await waitFor(()=>get('!!s.caveSurvey.route'),'actual path to ascending mouth');
        await shot(name+'-cave-map-up');
        await click('[data-cave-route=down]');await waitFor(()=>get("s.caveSurvey.target==='down'&&s.caveSurvey.route?.points.length>=2"),'real path to descending shaft');await click('#cave-survey .survey-geology');await waitFor(()=>get('s.caveSurvey.geology'),'geological layer');
        const route=await get('s.caveSurvey.route'),l1=surveyCave(1,seed),shaft=shaftSite(l1);check(route.points.length>=2&&route.length>30,'path not empty');await shot(name+'-cave-geology-route');
        await click('[data-depth="4"]');await waitFor(()=>evaluate("document.querySelector('#cave-survey .survey-title').textContent.includes('04')"),'preview fourth band');check((await get('s.position'))&&await floor()===1,'map never relocated actual player');await shot(name+'-deep-preview');
        await click('[data-depth="1"]');await waitFor(()=>evaluate("document.querySelector('#cave-survey .survey-title').textContent.includes('01')"),'return current map');
        await press('m','KeyM',77);await waitFor(()=>evaluate("document.querySelector('#cave-survey').hidden"),'close map');
        await setPosition(shaft.x,shaft.y);await press('t','KeyT',84);await waitFor(async()=>await floor()===2,'second floor');await clearRoomDanger(2);
        await press('m','KeyM',77);await waitFor(()=>evaluate("!document.querySelector('#cave-survey').hidden&&document.querySelector('#cave-survey .survey-title').textContent.includes('02')"),'current level map after descent');
        await shot(name+'-cave-map-second');await press('Escape','Escape',27);await waitFor(()=>evaluate("document.querySelector('#cave-survey').hidden"),'escape closes');
        steps.push('real M toggles cave cartography, exact collision-aware route to descent, geology layer, read-only depth4 preview without moving, real descent to2 updates map; Escape closes');
        const gl=await get('s.game.renderer.gl?.getError()??0');result.push({name,steps,errors:[...errors],gl,routeLength:route.length,blocked:route.blocked});console.log(JSON.stringify(result.at(-1)));
        if(name!=='solo')await get("(async()=>{await s.session.close();return true})()");continue;
      }
      if(process.env.DEEP_FAUNA_ONLY){
        // Component browser validation: position the player at legitimate
        // portal approaches and isolate a native encounter, but trigger each
        // passage and combat action through ordinary controls.
        check(mode==='online','deep fauna fixture uses actual authoritative room');
        const {caveCanStand}=await import('../shared/simulation/cave.js'),{caveCreatureProfile}=await import('../shared/simulation/cave-creatures.js');
        await setPosition(terrain.entry.x,terrain.entry.y);await press('t','KeyT',84);await waitFor(activeCave,'cave entrance');
        for(let n=1;n<4;n++){
          await clearRoomDanger(n);const c=room.match.caves.get(n),site=shaftSite(c.layout);check(site&&!site.gateId,'ordinary descent');
          await setPosition(site.x,site.y);await press('t','KeyT',84);await waitFor(async()=>await floor()===n+1,'depth '+(n+1));await waitFor(()=>get('!!s.cameraAnchor'),'depth rendered');
        }
        const c=room.match.caves.get(4),prism=c.enemies.find(e=>e.species==='prism'),burrower=c.enemies.find(e=>e.species==='burrower'),player=room.match.players.get(playerId);
        check(prism&&burrower,'native deep species');c.vents=[];c.enemies=[prism];
        const locate=(e,min,max)=>{const a=[];for(let r=min;r<=max;r+=8)for(let k=0;k<32;k++){
          const dx=Math.cos(k*Math.PI/16),dy=Math.sin(k*Math.PI/16),p={x:e.homeX+r*dx,y:e.homeY+r*dy};
          if(!caveCanStand(c.layout,c.veins,p.x,p.y,12))continue;
          if(!Array.from({length:20},(_,i)=>(i+1)/20).every(t=>caveCanStand(c.layout,c.veins,e.homeX+(p.x-e.homeX)*t,e.homeY+(p.y-e.homeY)*t,caveCreatureProfile(e).radius)))continue;
          const clearance=Array.from({length:8},(_,i)=>[Math.cos(i*Math.PI/4),Math.sin(i*Math.PI/4)]).filter(([dx,dy])=>c.layout.open(e.homeX+dx*90,e.homeY+dy*90,3)).length;
          a.push({...p,r,clearance});}a.sort((a,b)=>b.clearance-a.clearance||Math.abs(a.r-128)-Math.abs(b.r-128));return a[0];};
        const reset=e=>Object.assign(e,{x:e.homeX,y:e.homeY,charge:0,pulseAt:0,windup:0,exposedUntil:0,chargeImpactAt:0,recover:room.match.time+1800,patrolWait:room.match.time+1800,patrolGoal:null,attackCount:0});
        const point=locate(prism,108,170);check(point,'legal initial prism approach');reset(prism);await setPosition(point.x,point.y);player.health=100;player.flashUntil=room.match.time+30000;
        const pr=()=>get("s.snapshot.cave.enemies.find(e=>e.species==='prism')");
        await waitFor(async()=>{const p=await pr();return p?.windup>room.match.time&&p.fanCount===8;},'native prism locked eight-ray warning');
        const ringSeen=new Set(),ringCapture=setInterval(()=>{for(const p of c.spores)if(p.kind==='prism')ringSeen.add(Math.atan2(p.dy,p.dx).toFixed(3));},10);
        try{await shot(name+'-prism-warning');await waitFor(async()=>prism.exposedUntil>room.match.time||prism.recover>room.match.time&&prism.attackCount>0,'prism radial release');check(ringSeen.size>0||prism.exposedUntil>0,'actual radial spores or exposure');await shot(name+'-prism-release');}finally{clearInterval(ringCapture);}
        // One genuine click at the exposed actor. Wait for a fresh repeat of
        // the native opening; software renderer may miss the first short one.
        let hit=false,weak=false;
        for(let i=0;i<5&&!weak;i++){
          reset(prism);c.spores=[];await setPosition(point.x,point.y);player.flashUntil=room.match.time+30000;
          const cursor=await get("(()=>{const e=s.snapshot.cave.enemies.find(e=>e.species==='prism'),p=s.layout.relief.project(e.x,e.y,9),cam=s.cameras.main,a=cam.getWorldPoint(0,0),b=cam.getWorldPoint(1,1);return {x:(p.x-a.x)/(b.x-a.x),y:(p.y-a.y)/(b.y-a.y)}})()");
          await waitFor(()=>prism.windup>room.match.time,'repeat native windup');
          await waitFor(()=>prism.exposedUntil>room.match.time+200,'core exposure');
          const before=prism.hp;
          await mouse('mousePressed',cursor.x,cursor.y,{button:'left',clickCount:1});await mouse('mouseReleased',cursor.x,cursor.y,{button:'left',clickCount:1});await wait(300);
          const damage=before-prism.hp;hit ||= damage>0;weak ||= damage===2;
        }
        check(hit&&weak,'real pointer shot hit exposed core for two damage');
        const burrowPoint=locate(burrower,90,145);check(burrowPoint,'legal burrower approach');c.enemies=[burrower];c.spores=[];reset(burrower);
        await setPosition(burrowPoint.x,burrowPoint.y);player.flashUntil=room.match.time+30000;
        await waitFor(()=>burrower.charge>room.match.time&&burrower.chargeLength>30,'locked real emergence warning');const origin={x:burrower.x,y:burrower.y},target={x:burrower.pulseX,y:burrower.pulseY};
        // Observe the precise first authoritative emergence during screenshots;
        // the software GPU can take long enough to show a subsequent attack.
        let landing;const capture=setInterval(()=>{if(!landing&&burrower.charge===0&&burrower.pulseFlashAt>room.match.time)landing={x:burrower.x,y:burrower.y,travel:burrower.chargeTravelled,clock:room.match.time};},10);
        try{await shot(name+'-burrower-warning');await waitFor(()=>landing,'native physical burrowing movement');}finally{clearInterval(capture);}
        check(Math.hypot(landing.x-origin.x,landing.y-origin.y)>30&&Math.hypot(landing.x-target.x,landing.y-target.y)<10,'emerged at locked point '+JSON.stringify({origin,target,landing}));await shot(name+'-burrower-emerged');
        steps.push('real browser descents to level4; native prism warning and release, genuine mouse hit exposed core for two damage; native burrower locked an emergence point and physically travelled to it');
        const gl=await get('s.game.renderer.gl?.getError()??0');result.push({name,steps,errors:[...errors],gl,ringSeen:[...ringSeen]});console.log(JSON.stringify(result.at(-1)));
        await get("(async()=>{await s.session.close();return true})()");continue;
      }
      if(process.env.FREIGHT_ONLY||process.env.INDUSTRY_ONLY||process.env.FOLLOW_ONLY){
        const {unit}=await import('../shared/simulation/factory.js'),{createProps}=await import('../shared/simulation/world.js'),{placementError}=await import('../shared/simulation/actions.js'),{caveFreightSite}=await import('../shared/simulation/freight.js'),{caveOreAt}=await import('../shared/simulation/ore-geology.js');
        const anchor=terrain.entry;let pad;
        withTerrain(terrain,()=>{const props=[...createProps(),terrain.mouth],ore=props.filter(p=>p.kind==='deposit'),candidates=[];
          for(let x=Math.floor((anchor.x-256)/32)*32;x<=anchor.x+256;x+=32)for(let y=Math.floor((anchor.y-256)/32)*32;y<=anchor.y+256;y+=32){if(!placementError({x,y},unit('freight',x,y),anchor,props,ore))candidates.push({x,y,d:Math.hypot(anchor.x-x-32,anchor.y-y-32)});}
          candidates.sort((a,b)=>a.d-b.d);pad=candidates[0];});
        check(Boolean(pad),'valid physical lift foundation');
        await setPosition(1120,1010);await placeAt('machine',5,1344,960);await placeAt('turret',6,960,928);
        await setPosition(anchor.x,anchor.y);await placeAt('freight',null,pad.x,pad.y);await waitFor(async()=>await unitRead('freight','powered')===true,'lift powered');await shot(name+'-surface-lift');
        await setPosition(anchor.x,anchor.y);await press('t','KeyT',84);await waitFor(activeCave,'cave entrance');await clearRoomDanger(1);
        if(process.env.FOLLOW_ONLY){
          const {earlyGeologyLeads}=await import('../shared/simulation/ore-geology.js'),layout=surveyCave(1,seed),cols=layout.grid[0].length;
          const [id,lead]=[...earlyGeologyLeads(layout)].find(([,v])=>v.key==='hematite'&&v.approach),gx=(id%cols+.5)*64,gy=(Math.floor(id/cols)+.5)*64,dx=Math.sign(gx-lead.approach.x),dy=Math.sign(gy-lead.approach.y),grade=caveOreAt(layout,id).grade;
          check(seed===10000,'follow path fixture seed');const state=()=>get('s.industry??s.snapshot.cave.industry'),probe=async()=>(await state()).probes[0];
          await setPosition(gx-dx*48,gy-dy*48);await waitFor(()=>evaluate("!document.querySelector('#cave-industry').hidden"),'field industry displayed');await click('#cave-industry summary');
          let aimed=false;for(let angle=0;angle<4&&!aimed;angle++){
            const points=await get(`(()=>{const cam=s.cameras.main,a=cam.getWorldPoint(0,0),b=cam.getWorldPoint(1,1),points=[];for(const z of [20,30,12,38])for(const offset of [0,10,-10,20,-20]){const p=s.layout.relief.project(${gx}-(${dx})*29-(${dy})*offset,${gy}-(${dy})*29+(${dx})*offset,z);points.push({x:(p.x-a.x)/(b.x-a.x),y:(p.y-a.y)/(b.y-a.y)});}return points;})()`);
            for(const q of points){await mouse('mouseMoved',q.x,q.y);await wait(100);if(await get(`s.industryTarget==='wall:${id}'`)){aimed=true;break;}}
            if(!aimed){const angle=await get('s.viewAngle');await press('e','KeyE',69);await waitFor(()=>get(`Math.abs(s.viewAngle-(${angle}+90))<.2`),'rotate for hematite face');}
          }check(aimed,'actual targeted hematite wall');await click('[data-industry-action=cave-probe-deploy]');await waitFor(async()=> (await state()).probes.length===1,'actual deployed extractor');
          check((await probe()).targetId===id,'selected face preserved');await waitFor(()=>evaluate("document.querySelector('[data-industry-action=cave-probe-follow]').disabled&&document.querySelector('[data-industry-action=cave-probe-follow]').textContent.includes('ступень 4')"),'advanced module locked by real ground qualification');await shot(name+'-guide-locked');
          // Qualification is an explicit test fixture; the purchase, cutting,
          // local movement, cargo and cable actions below are genuine UI actions.
          if(mode==='online')room.match.rocketModules=4;else if(mode==='local')await evaluate("(()=>{window.__ashTestLocalMatch.rocketModules=4;return true})()");else await get("(s.base.expedition.rocketModules=4,true)");
          await waitFor(()=>evaluate("!document.querySelector('[data-industry-action=cave-probe-follow]').disabled"),'certified guide unlocked');await click('[data-industry-action=cave-probe-follow]');
          await waitFor(async()=> (await probe()).followEnabled,'paid guide installed');
          // The solo surface inventory DOM is intentionally hidden/frozen in a
          // cave. The action saved the true personal bag to disk; verify that,
          // or the actual co-op private snapshot, not an old hidden label.
          const paid=mode==='solo'?await evaluate("JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('ashfall.world.')))).bag"):await get('s.snapshot.bag');
          check(paid.mechanism===1&&paid.circuit===0&&paid.cell===1,'manufactured upgrade paid '+JSON.stringify(paid));
          await waitFor(()=>get(`s.layout.dug.has(${id})`),'first physical ore wall cut');const first=await probe();
          await waitFor(async()=>{const p=await probe();return p.relocation||p.targetId!==id||p.status==='waiting-link';},'choose adjacent real vein face');
          if((await probe()).status==='waiting-link'&&!(await probe()).relocation){const p=await probe();await setPosition(p.x,p.y);await click('[data-industry-action=cave-cable-place]');await waitFor(async()=>(await state()).nodes.length>0,'extended cable by actual UI');}
          await waitFor(async()=>{const p=await probe();return p.relocation||p.targetId!==id;},'probe physical relocation begins');
          const start=await probe();await shot(name+'-guide-moving');await waitFor(async()=> (await probe()).targetId!==id,'probe reaches next physical face');const next=await probe(),second=next.targetId;
          check(caveOreAt(layout,second)?.key==='hematite'&&Math.hypot(next.x-first.x,next.y-first.y)>20,'same ore family and actual movement '+JSON.stringify({first,next}));
          await waitFor(()=>get(`s.layout.dug.has(${second})`),'second actual ore wall cut');const expected=grade+caveOreAt(layout,second).grade;await waitFor(async()=> (await probe()).cargo.hematite>=expected,'exact real mineral output in probe buffer');await shot(name+'-guide-second-cut');
          const now=await probe();await setPosition(now.x,now.y);await waitFor(()=>evaluate("!document.querySelector('[data-industry-action=cave-probe-auto]').disabled"),'carrier retrofit available');await click('[data-industry-action=cave-probe-auto]');await waitFor(async()=> (await probe()).autoEnabled,'physical capsule upgrade installed');
          await setPosition(layout.exit.x,layout.exit.y);await press('t','KeyT',84);await waitFor(async()=>!(await activeCave()),'return to surface');
          await setPosition(anchor.x,anchor.y);await waitFor(async()=>await unitRead('freight','hematite')>=expected,'multiple real cuts arrive by unattended capsule and lift',500);
          await waitFor(()=>get(`(s.snapshot?.research??s.research).autoFreight>=${expected}`),'ground qualification sees real automatic arrival');
          check(await bagNumber('hematite')===0,'cargo not duplicated into private bag');await openTarget('freight');await shot(name+'-guide-delivery');await close();
          steps.push('stage-four fixture after real UI lock, paid guide, actual contiguous ore walls cut without re-placement, physical relocation and cable, paid hover capsule, multiple cuts delivered while away');
          const gl=await get('s.game.renderer.gl?.getError()??0');result.push({name,steps,errors:[...errors],gl,first:id,second,expected,travel:Math.hypot(next.x-first.x,next.y-first.y)});console.log(JSON.stringify(result.at(-1)));
          if(name!=='solo')await get("(async()=>{await s.session.close();return true})()");continue;
        }
        if(process.env.INDUSTRY_ONLY){
          const {earlyGeologyLeads}=await import('../shared/simulation/ore-geology.js'),layout=surveyCave(1,seed),cols=layout.grid[0].length;
          const [id,lead]=[...earlyGeologyLeads(layout)].find(([,v])=>v.key==='resonite'&&v.approach),gx=(id%cols+.5)*64,gy=(Math.floor(id/cols)+.5)*64,dx=Math.sign(gx-lead.approach.x),dy=Math.sign(gy-lead.approach.y),grade=caveOreAt(layout,id).grade;
          check(seed===10000,'industry route fixture seed');
          const state=()=>get('s.industry??s.snapshot.cave.industry');
          await setPosition(640,1888);await waitFor(()=>evaluate("!document.querySelector('#cave-industry').hidden"),'field industry displayed');
          await click('#cave-industry summary');await waitFor(()=>evaluate("document.querySelector('#cave-industry').open"),'field industry expanded');
          await click('[data-industry-action=cave-cable-place]');await waitFor(async()=> (await state()).nodes.length===1,'real wire paid for cable');
          await shot(name+'-cable');
          await setPosition(gx-dx*48,gy-dy*48);let aimed=false;
          for(let angle=0;angle<4&&!aimed;angle++){
            const points=await get(`(()=>{const cam=s.cameras.main,a=cam.getWorldPoint(0,0),b=cam.getWorldPoint(1,1),points=[];for(const z of [20,30,12,38])for(const offset of [0,10,-10,20,-20]){const p=s.layout.relief.project(${gx}-(${dx})*29-(${dy})*offset,${gy}-(${dy})*29+(${dx})*offset,z);points.push({x:(p.x-a.x)/(b.x-a.x),y:(p.y-a.y)/(b.y-a.y)});}return points;})()`);
            for(const q of points){await mouse('mouseMoved',q.x,q.y);await wait(100);if(await get(`s.industryTarget==='wall:${id}'`)){aimed=true;break;}}
            if(!aimed){const angle=await get('s.viewAngle');await press('e','KeyE',69);await waitFor(()=>get(`Math.abs(s.viewAngle-(${angle}+90))<.2`),'rotate to graphite');}
          }
          check(aimed,'actual targeted graphite wall');await click('[data-industry-action=cave-probe-deploy]');await waitFor(async()=> (await state()).probes.length===1,'actual deployed extractor');
          check((await state()).probes[0].targetId===id,'selected graphite face stayed latched across UI click; '+JSON.stringify(await state()));
          await waitFor(()=>evaluate("!document.querySelector('[data-industry-action=cave-probe-auto]').disabled"),'auto cargo upgrade available');
          await click('[data-industry-action=cave-probe-auto]');await waitFor(async()=> (await state()).probes[0]?.autoEnabled,'physical capsule upgrade installed');
          await shot(name+'-extractor');await waitFor(async()=> (await state()).carriers.some(c=>c.resource==='resonite')||await get('s.layout.dug.has('+id+')'),'real excavation and carrier dispatch');await shot(name+'-hover-carrier');
          // Leave immediately after opening the rock; the remaining delivery
          // is processed on the empty floor, not by the visible scene.
          await setPosition(layout.exit.x,layout.exit.y);await press('t','KeyT',84);await waitFor(async()=>!(await activeCave()),'return to surface');
          await setPosition(anchor.x,anchor.y);await waitFor(async()=>await unitRead('freight','resonite')===grade,'unattended cargo physically arrived at surface',300);
          await openTarget('freight');await waitFor(async()=>await bagNumber('resonite')===0&&await unitRead('freight','resonite')===grade,'only surface buffer has ore');
          await shot(name+'-automated-delivery');for(let i=0;i<grade;i++){await click('[data-resource=resonite] [data-take]');await waitFor(async()=>await bagNumber('resonite')===i+1,'confirmed cargo pickup');}
          await close();steps.push('paid and built physical cable, real graphite face extractor, installed hover carrier, cargo dispatched along line and automatically lifted while player returned to surface; actual minerals withdrawn once');
          const gl=await get('s.game.renderer.gl?.getError()??0');result.push({name,steps,errors:[...errors],gl});console.log(JSON.stringify(result.at(-1)));
          if(name!=='solo')await get("(async()=>{await s.session.close();return true})()");continue;
        }
        const layout=surveyCave(1,seed),cols=layout.grid[0].length,site=layout.digSites.find(d=>caveOreAt(layout,d.ids[0])?.key==='hematite'),id=site.ids[0],gx=(id%cols+.5)*64,gy=(Math.floor(id/cols)+.5)*64,dx=Math.sign(gx-(site.x+.5)*64),dy=Math.sign(gy-(site.y+.5)*64),grade=caveOreAt(layout,id).grade;
        await setPosition(gx-dx*48,gy-dy*48);let aimed=false;
        for(let angle=0;angle<4&&!aimed;angle++){
          const points=await get(`(()=>{const cam=s.cameras.main,a=cam.getWorldPoint(0,0),b=cam.getWorldPoint(1,1),points=[];for(const z of [20,30,12,38])for(const offset of [0,10,-10,20,-20]){const p=s.layout.relief.project(${gx}-(${dx})*29-(${dy})*offset,${gy}-(${dy})*29+(${dx})*offset,z);points.push({x:(p.x-a.x)/(b.x-a.x),y:(p.y-a.y)/(b.y-a.y)});}return points;})()`);
          for(const point of points){await mouse('mouseMoved',point.x,point.y);await wait(100);if(await get("(s.caveText?.text??s.prompt?.text??'').includes('F — Гематит · месторождение')")){aimed=true;break;}}
          if(!aimed){const angle=await get('s.viewAngle');await press('e','KeyE',69);await waitFor(()=>get(`Math.abs(s.viewAngle-(${angle}+90))<.2`),'rotate to hematite');}
        }
        check(aimed,'actual ore face');await press('f','KeyF',70);await waitFor(()=>get(`s.layout.dug.has(${id})`),'real hematite mined');await shot(name+'-freight-mined');
        const landing=caveFreightSite(layout);await setPosition(landing.x,landing.y);await waitFor(()=>evaluate("!document.querySelector('#cave-freight').hidden"),'installed landing panel');
        await click('#cave-freight select');await press('Home','Home',36);await press('ArrowDown','ArrowDown',40);await press('Enter','Enter',13);await waitFor(()=>evaluate("document.querySelector('#cave-freight select').value==='hematite'"),'hematite selected');await shot(name+'-loading');
        await click('#cave-freight [data-load=batch]');const station=()=>get("Object.values(s.snapshot?.units??s.base?.units??[]).find(p=>p.kind==='freight')");
        await waitFor(async()=>{const p=await station();return p?.freightCount===grade||p?.hematite===grade;},'cargo left cave bag for actual transit');await shot(name+'-in-transit');
        await waitFor(async()=>{const p=await station();return p?.hematite===grade&&p?.freightCount===0;},'surface buffer received minerals during cave visit');await shot(name+'-arrived-underground');
        await setPosition(layout.exit.x,layout.exit.y);await press('t','KeyT',84);await waitFor(async()=>!(await activeCave()),'return to surface');
        await setPosition(anchor.x,anchor.y);await openTarget('freight');await waitFor(async()=>await bagNumber('hematite')===0&&await unitRead('freight','hematite')===grade,'only surface buffer has the cargo');
        for(let i=0;i<grade;i++){await click('[data-resource=hematite] [data-take]');await waitFor(async()=>await bagNumber('hematite')===i+1,'confirmed lift withdrawal');}
        await click('#freight-upgrade');await waitFor(async()=>await unitRead('freight','freightLevel')===1,'actual line upgrade');await shot(name+'-lift-upgraded');await close();
        steps.push('real freight lift built at natural mouth; actual F mined hematite, selected shipment in cave, real delayed surface delivery, withdrew once, manufactured-parts line upgrade');
        const gl=await get('s.game.renderer.gl?.getError()??0');result.push({name,steps,errors:[...errors],gl});console.log(JSON.stringify(result.at(-1)));
        if(name!=='solo')await get("(async()=>{await s.session.close();return true})()");continue;
      }
      if(process.env.DOCK_ONLY){
        if(mode==='online'){room.match.ecology.groups=[];room.match.enemies=[];room.match.surfaceHazards=[];room.match.rocketModules=4;}
        else if(mode==='local')await evaluate("(()=>{const m=window.__ashTestLocalMatch;m.ecology.groups=[];m.enemies=[];m.surfaceHazards=[];m.rocketModules=4;return true})()");
        else await get("(()=>{s.ecology.groups=[];s.enemies=[];s.surfaceHazards=[];s.expedition.rocketModules=4;return true})()");
        const {canStand,createProps}=await import('../shared/simulation/world.js'),{unit}=await import('../shared/simulation/factory.js'),{placementError}=await import('../shared/simulation/actions.js'),{dockKey,dockMaterials}=await import('../shared/simulation/surface-transport.js');
        await setPosition(1320,1020);await placeAt('machine',5,1344,960);
        const initial=await get("s.units.map(p=>({kind:p.kind,x:p.x,y:p.y,w:p.w,h:p.h,hp:p.hp}))"),candidates=[];
        withTerrain(terrain,()=>{const ps=[...createProps(),...initial],ore=ps.filter(p=>p.kind==='deposit');for(let y=192;y<1800;y+=32)for(let x=160;x<2048;x+=32){const d=unit('dock',x,y),p={x:x+110,y:y+32};if(canStand(p.x,p.y,ps,10)&&!placementError(d,d,p,ps,ore))candidates.push({d,p});}});
        let pair;for(const x of candidates){const y=candidates.find(v=>Math.hypot(v.d.x-x.d.x,v.d.y-x.d.y)>=1200&&Math.hypot(v.d.x-x.d.x,v.d.y-x.d.y)<1600);if(y){pair=[x,y];break;}}
        check(pair,'two legal cargo dock foundations');const [a,b]=pair;
        await setPosition(a.p.x,a.p.y);await placeAt('dock',null,a.d.x,a.d.y);
        await setPosition(b.p.x,b.p.y);await placeAt('dock',null,b.d.x,b.d.y);
        const props=(d,k)=>get("s.units.find(p=>p.kind==='dock'&&p.x==="+d.x+"&&p.y==="+d.y+")?.["+JSON.stringify(k)+"]");
        const cargo=()=>get("(s.snapshot?.surfaceTransport??s.surfaceTransport)?.carriers?.[0]??null");
        await setPosition(a.p.x,a.p.y);await openTarget('dock',a.d.x,a.d.y);
        for(let i=0;i<8;i++){await click('[data-resource=hematite] [data-put]');await waitFor(async()=>await props(a.d,'hematite')===i+1,'deposit real hematite');}
        await click('#machine-filter');await press('Home','Home',36);for(let n=0;n<dockMaterials.indexOf('hematite');n++)await press('ArrowDown','ArrowDown',40);await press('Enter','Enter',13);await waitFor(()=>props(a.d,'filter').then(v=>v==='hematite'),'actual cargo selection');
        await click('#dock-route');await press('End','End',35);await press('Enter','Enter',13);await waitFor(()=>props(a.d,'routeTo').then(v=>v===dockKey(b.d)),'real receiving terminal selected');
        const launched=await waitFor(async()=>{const c=await cargo();return c?.count===8&&c;},'real loaded carrier launches');await shot(name+'-dock-source');
        check(await bagNumber('hematite')===0&&await props(a.d,'hematite')===0,'cargo left player and source exactly once');
        await click('#close');await waitFor(async()=>!(await modal()),'source inspection closed');await click('#surface-survey-toggle');await waitFor(()=>evaluate("!document.querySelector('#surface-survey').hidden"),'route map');await click('[data-survey-mode=local]');await shot(name+'-cargo-route');await click('#surface-survey header button');
        await waitFor(async()=>{const c=await cargo();return c&&Math.hypot(c.x-launched.x,c.y-launched.y)>40||await props(b.d,'hematite')===8;},'physical flight across world');
        await setPosition(b.p.x,b.p.y);await waitFor(()=>props(b.d,'hematite').then(v=>v===8),'actual destination cargo');await shot(name+'-dock-arrival');await openTarget('dock',b.d.x,b.d.y);
        for(let i=0;i<8;i++){await click('[data-resource=hematite] [data-take]');await waitFor(async()=>await bagNumber('hematite')===i+1,'withdraw exact cargo');}
        check(await props(b.d,'hematite')===0&&await props(a.d,'hematite')===0,'no duplicate cargo');await close();
        await waitFor(async()=>!(await cargo()),'empty capsule physically returned');
        if(mode==='solo'){await get('(s.saveProgress(),true)');await call('Page.reload');await waitFor(()=>props(a.d,'routeTo').then(v=>v===dockKey(b.d)),'real saved route');check(await bagNumber('hematite')===8,'cargo bag survived actual reload');}
        const research=await get('(s.snapshot?.research??s.research)?.surfaceFreight');check(research===8,'actual distant arrival research');
        steps.push('two real dock builds; real terminal UI cargo/filter/route, motion and destination, exact withdrawal, empty return, map and persistence');
        const gl=await get('s.game.renderer.gl?.getError()??0');result.push({name,steps,errors:[...errors],gl,research,pair});console.log(JSON.stringify(result.at(-1)));
        if(name!=='solo')await get("(async()=>{await s.session.close();return true})()");continue;
      }
      if(process.env.MINERAL_ONLY){
        // Isolate actual mining, drill selection and material routing from combat.
        if(mode==='online'){room.match.ecology.groups=[];room.match.enemies=[];room.match.surfaceHazards=[];}
        else if(mode==='local')await evaluate("(()=>{const m=window.__ashTestLocalMatch;m.ecology.groups=[];m.enemies=[];m.surfaceHazards=[];return true})()");
        else await get("(()=>{s.ecology.groups=[];s.enemies=[];s.surfaceHazards=[];return true})()");
        const {remoteChunkProps}=await import('../shared/simulation/remote-world.js'),{canStand,propId}=await import('../shared/simulation/world.js'),{unit,drillOre}=await import('../shared/simulation/factory.js'),{placementError}=await import('../shared/simulation/actions.js');
        const props=field=>{const a=[];for(let j=Math.floor(field.y/1024)-1;j<=Math.floor(field.y/1024)+1;j++)for(let i=Math.floor(field.x/1024)-1;i<=Math.floor(field.x/1024)+1;i++)a.push(...remoteChunkProps(terrain,i,j));return a;};
        let ha;for(const f of terrain.remoteDeposits.filter(d=>d.mineral==='hematite'&&d.x>40000)){const p=props(f).find(p=>p.kind==='deposit'&&p.material==='hematite'&&p.x>=f.x&&p.x<f.x+f.w&&p.y>=f.y&&p.y<f.y+f.h);if(p){ha=p;break;}}
        check(ha,'actual distant hematite cell');await setPosition(ha.x+16,ha.y+16);
        await waitFor(()=>get(`s.props.some(p=>p.kind==='deposit'&&p.x===${ha.x}&&p.y===${ha.y}&&p.material==='hematite'&&p.view?.texture?.key.includes('deposit-hematite'))`),'distinct actual ore art and material');
        const angle=await get('s.viewAngle'),p=withTerrain(terrain,()=>withYaw(angle,()=>projectSurface(ha.x+16,ha.y+16)));
        let aimed=false;for(let attempt=0;attempt<12&&!aimed;attempt++){
          const point=await get(`(()=>{const cam=s.cameras.main,a=cam.getWorldPoint(0,0),b=cam.getWorldPoint(1,1),q={x:(${p.x}-a.x)/(b.x-a.x),y:(${p.y}-a.y)/(b.y-a.y)};let best=null,dist=Infinity;for(let dy=-40;dy<=40;dy+=2)for(let dx=-40;dx<=40;dx+=2){const v={x:q.x+dx,y:q.y+dy},t=s.surfaceMiningTarget(v),n=dx*dx+dy*dy;if(t?.x===${ha.x}&&t?.y===${ha.y}&&t.material==='hematite'&&n<dist){best=v;dist=n;}}return best;})()`);
          if(!point){await wait(150);continue;}await mouse('mouseMoved',point.x,point.y);await wait(160);
          aimed=await get(`(()=>{const t=s.surfaceMiningTarget();return t?.x===${ha.x}&&t?.y===${ha.y}&&t.material==='hematite'})()`)&&await evaluate("document.querySelector('#hint').textContent.includes('Гематит')");
        }
        check(aimed,'actual aimed mineral and hint '+JSON.stringify(await get("({position:s.position,pointer:{x:s.input.activePointer.x,y:s.input.activePointer.y},target:(()=>{const t=s.surfaceMiningTarget();return t&&{x:t.x,y:t.y,material:t.material,kind:t.kind}})(),hint:document.querySelector('#hint').textContent})")));await shot(name+'-surface-hematite');
        const hb=await bagNumber('hematite'),ob=await bagNumber('ore');await press('f','KeyF',70);await waitFor(async()=>await bagNumber('hematite')===hb+1,'actual targeted surface hematite');check(await bagNumber('ore')===ob,'did not grant generic ore');
        const reserve=await get(`s.oreCells.find(p=>p.x===${ha.x}&&p.y===${ha.y}).reserve`);check(reserve===47,'finite actual mineral reserve');
        await press('m','KeyM',77);await waitFor(()=>evaluate("!document.querySelector('#surface-survey').hidden"),'survey visible');await click('[data-survey-mode=local]');await waitFor(()=>get("s.surfaceSurvey.terrain?.key.startsWith('local:')"),'local geology survey');await shot(name+'-surface-mineral-map');await press('m','KeyM',77);
        let target;withTerrain(terrain,()=>{for(const f of terrain.remoteDeposits.filter(d=>d.mineral==='cuprite'&&d.x>40000)){const ps=props(f),ore=ps.filter(p=>p.kind==='deposit'),d=unit('drill',f.x+64,f.y,2),c=unit('crate',f.x,f.y,2),g=unit('machine',f.x,f.y+64,2),a={x:f.x+145,y:f.y+64};
          if(drillOre(d,ore)?.material==='cuprite'&&drillOre({...d,filter:'ore'},ore)&&canStand(a.x,a.y,ps,10)&&!placementError(g,g,a,ps,ore)&&!placementError(d,d,a,[...ps,g],ore)&&!placementError(c,c,a,[...ps,g,d],ore)){target={f,a,d,g,c};break;}}});
        check(target,'actual flat mixed cuprite/regolith industrial site');const {a,d,g,c}=target;await setPosition(a.x,a.y);
        await placeAt('machine',5,g.x,g.y);await placeAt('drill',1,d.x,d.y);await placeAt('crate',4,c.x,c.y);
        const remoteCargo=key=>get(`s.units.find(p=>p.kind==='crate'&&p.x===${c.x}&&p.y===${c.y})?.[${JSON.stringify(key)}]`);
        await waitFor(async()=>await remoteCargo('cuprite')>=1,'real powered copper ore reaches warehouse');
        const first=await remoteCargo('cuprite');await setPosition(d.x+d.w+14,d.y+d.h/2);await openTarget('drill');
        const choose=async(key,index)=>{await click('#machine-filter');await press('Home','Home',36);for(let n=0;n<index;n++)await press('ArrowDown','ArrowDown',40);await press('Enter','Enter',13);await waitFor(()=>get(`s.units.find(p=>p.kind==='drill').filter===${JSON.stringify(key)}`),'actual selected drill filter '+key);};
        await shot(name+'-mineral-drill-auto');await choose('ore',1);await waitFor(async()=>await remoteCargo('ore')>=1,'same rig separately mines actual regolith');await choose('hematite',2);
        await waitFor(()=>evaluate("document.querySelector('#machine-state').textContent==='Нет выбранного сырья'"),'cannot pretend unavailable geology');await shot(name+'-mineral-drill-blocked');
        const before=await remoteCargo('hematite');await wait(1400);check(await remoteCargo('hematite')===before,'no fabricated ore from filter');
        await choose('cuprite',3);await waitFor(async()=>await remoteCargo('cuprite')>first,'switch back to actual copper-bearing cells');await shot(name+'-mineral-drill-cuprite');await close();
        await setPosition(ha.x+16,ha.y+16);await waitFor(()=>get(`s.oreCells.find(p=>p.x===${ha.x}&&p.y===${ha.y})?.reserve===${reserve}`),'mineral reserve persisted when region retired and revisited');
        if(mode==='solo'){await get("(s.saveProgress(),true)");await call('Page.reload');await waitFor(()=>get(`s.oreCells.find(p=>p.x===${ha.x}&&p.y===${ha.y})?.reserve===${reserve}&&s.units.some(p=>p.kind==='drill'&&p.x===${d.x}&&p.y===${d.y})`),'actual solo reload preserves mineral depletion and distant working rig');}
        steps.push('weathered surface hematite targeted by actual pointer and F; physical copper-bearing outcrop with powered drill and storage, real ore filter, blocked nonexistent material, normal production and persistence after retirement');
        const gl=await get('s.game.renderer.gl?.getError()??0');result.push({name,steps,errors:[...errors],gl,hematite:propId(ha),reserve,cupriteSite:target.f});console.log(JSON.stringify(result.at(-1)));
        if(name!=='solo')await get("(async()=>{await s.session.close();return true})()");continue;
      }
      if(process.env.REMOTE_ONLY){
        const {canStand,createProps,propId}=await import('../shared/simulation/world.js'),{surfaceDirection}=await import('../shared/simulation/terrain.js'),{createRemoteWorld,reconcileRemoteWorld}=await import('../shared/simulation/remote-world.js');
        check(terrain.width===65536&&terrain.height===65536,'actual 65k contour');
        if(process.env.PREWARM_SURFACE)await get("(s.surfaceGroundStream.verifyNext=true,true)");
        if(mode==='online'){room.match.ecology.groups=[];room.match.enemies=[];room.match.surfaceHazards=[];}
        else if(mode==='local')await evaluate("(()=>{const m=window.__ashTestLocalMatch;m.ecology.groups=[];m.enemies=[];m.surfaceHazards=[];return true})()");
        else await get("(()=>{s.ecology.groups=[];s.enemies=[];s.surfaceHazards=[];return true})()");
        const props=withTerrain(terrain,createProps),yaw=await get('s.viewAngle'),direction=withTerrain(terrain,()=>withYaw(yaw,()=>surfaceDirection(16320,7000,1,0)));let start;
        withTerrain(terrain,()=>{for(let y=1500;y<14800&&!start;y+=128){const p={x:16320,y},chunk=reconcileRemoteWorld(createRemoteWorld(terrain),[p]).added,all=props.concat(chunk);if(Array.from({length:20},(_,i)=>i*12).every(d=>canStand(p.x+direction.x*d,p.y+direction.y*d,all,12)))start=p;}});
        check(start,'clear physical approach to previous world boundary');await setPosition(start.x,start.y);await shot(name+'-legacy-edge');
        const fields={key:'d',code:'KeyD',windowsVirtualKeyCode:68};await call('Input.dispatchKeyEvent',{type:'keyDown',...fields});
        await waitFor(()=>get('s.position.x>16460'),'ordinary walk crosses prior 16k boundary',220);await call('Input.dispatchKeyEvent',{type:'keyUp',...fields});
        await waitFor(()=>get('s.remoteWorld?.chunks.size>0'),'real neighbouring chunks populated');await shot(name+'-new-continent');
        const a=terrain.remoteDeposits.find(d=>d.x>40000&&d.y>30000),b=terrain.remoteDeposits.find(d=>d.x>27000&&d.y>16000&&Math.hypot(d.x-a.x,d.y-a.y)>8000);
        const first={x:a.x+16,y:a.y+16},second={x:b.x+48,y:b.y+48},oreId=propId({kind:'deposit',x:a.x,y:a.y});
        await setPosition(first.x,first.y);await waitFor(()=>get(`s.props.some(p=>p.remote&&p.kind==='deposit'&&p.x===${a.x}&&p.y===${a.y})&&s.farPropStream.loaded>0`),'far mineral and natural art actually loaded');
        const before=await bagNumber('ore');await press('f','KeyF',70);await waitFor(async()=>await bagNumber('ore')>before,'real mining beyond x40000');
        const reserve=await get(`s.oreCells.find(p=>p.x===${a.x}&&p.y===${a.y})?.reserve`);check(reserve<48,'real physical reserve depleted');await shot(name+'-remote-mined');
        await setPosition(second.x,second.y);await waitFor(()=>get(`!s.props.some(p=>p.remote&&p.kind==='deposit'&&p.x===${a.x}&&p.y===${a.y})&&s.remoteWorld.chunks.size>0`),'previous dynamic chunk retired');
        if(mode==='online')check(room.match.remoteWorld.reserves[oreId]===reserve,'server retained mined reserve after unloading');
        await placeAt('lamp',8,b.x,b.y);await waitFor(()=>get(`s.units.some(p=>p.kind==='lamp'&&p.x===${b.x}&&p.y===${b.y})`),'actual remote structure');await shot(name+'-remote-build');
        for(let i=0;i<4;i++){const angle=await get('s.viewAngle');await press('e','KeyE',69);await waitFor(()=>get(`Math.abs(s.viewAngle-(${angle}+90))<.2`),'remote actual four-angle orbit');await shot(name+'-remote-yaw-'+i);}
        await press('m','KeyM',77);await waitFor(()=>evaluate("!document.querySelector('#surface-survey').hidden"),'global survey');await waitFor(()=>get("s.surfaceSurvey.terrain?.key==='world'"),'actual 65k overview painted');await shot(name+'-remote-map');
        await click('[data-survey-mode=region]');await waitFor(()=>get("s.surfaceSurvey.terrain?.key.startsWith('region:')"),'local regional overview');await shot(name+'-remote-region-map');
        await click('[data-survey-mode=local]');await waitFor(()=>get("s.surfaceSurvey.terrain?.key.startsWith('local:')"),'detailed local survey');await click('#surface-survey canvas');await waitFor(()=>get('!!s.surfaceSurvey.waypoint'),'map waypoint');await shot(name+'-remote-waypoint-map');await press('m','KeyM',77);
        await setPosition(1120,1010);
        // Solo is also the authority: the far lamp's actual neighbourhood
        // remains simulated. Co-op rendering owns only the current player window.
        await waitFor(()=>get(mode==='solo'?`s.remoteWorld.chunks.size<=9&&!s.props.some(p=>p.remote&&p.kind==='deposit'&&p.x===${a.x}&&p.y===${a.y})&&s.farPropStream.loaded===0`:'s.remoteWorld.chunks.size===0'),'retired unattended distant geography, preserving remote settlement simulation');
        if(mode==='solo'){await get("(s.saveProgress(),true)");await call('Page.reload');await waitFor(()=>get('!!s.cameraAnchor&&!!s.refreshUI'),'real save reload');if(process.env.PREWARM_SURFACE)await get('(s.surfaceGroundStream.verifyNext=true,true)');}
        await setPosition(first.x,first.y);await waitFor(()=>get(`s.oreCells.find(p=>p.x===${a.x}&&p.y===${a.y})?.reserve===${reserve}`),'sparse reserve persists on regenerated chunk');
        await setPosition(second.x,second.y);await waitFor(()=>get(`s.units.some(p=>p.kind==='lamp'&&p.x===${b.x}&&p.y===${b.y})&&s.remoteWorld.chunks.size>0&&s.farPropStream.loaded>0`),'remote structure and natural chunk remain');await shot(name+'-remote-return');
        const metrics=await get('({chunks:s.remoteWorld.chunks.size,props:s.props.filter(p=>p.remote).length,loadedTerrain:s.surfaceGroundStream.loaded.size,loadedArt:s.farPropStream.loaded})');
        if(process.env.PREWARM_SURFACE){
          // A solo reload starts a fresh stream; collect its new proof too.
          if(mode==='solo'&&!await get('!!s.surfaceGroundStream.prep?.metrics.lastComparison'))await get("(s.surfaceGroundStream.verifyNext=true,true)");
          await waitFor(()=>get("s.surfaceGroundStream.prep?.metrics.used>0&&!!s.surfaceGroundStream.prep.metrics.lastComparison"),'actual worker material prepared and independently verified',400);
          metrics.prep=await get("({enabled:s.surfaceGroundStream.prep.enabled,readyBytes:s.surfaceGroundStream.prep.readyBytes,...s.surfaceGroundStream.prep.metrics})");
          check(metrics.prep.lastComparison.worker.equal&&metrics.prep.lastComparison.uploaded.equal,'worker and main raw upload differ '+JSON.stringify(metrics.prep.lastComparison));
          check(metrics.prep.maxReadyBytes<=24*1024*1024&&metrics.prep.completed>0&&metrics.prep.used>0,'bounded actual worker preparation');await shot(name+'-surface-prewarm');
        }
        steps.push('keyboard crossed old 16k boundary; actual remote mining beyond x40000, construction, four yaws, full and regional map, waypoint, local chunk unload and persistent return; solo reload if applicable');
        const gl=await get('s.game.renderer.gl?.getError()??0');result.push({name,steps,errors:[...errors],gl,metrics,reserve,oreId});console.log(JSON.stringify(result.at(-1)));
        if(name!=='solo')await get("(async()=>{await s.session.close();return true})()");continue;
      }
      if(process.env.FAR_ONLY){
        // Isolate streaming, construction and mining from combat in this
        // rendering fixture. Ordinary survival traversal is a separate test.
        if(mode==='online'){room.match.ecology.groups=[];room.match.enemies=[];room.match.surfaceHazards=[];}
        else if(mode==='local')await evaluate("(()=>{const m=window.__ashTestLocalMatch;m.ecology.groups=[];m.enemies=[];m.surfaceHazards=[];return true})()");
        else await get("(()=>{s.ecology.groups=[];s.enemies=[];s.surfaceHazards=[];return true})()");
        const {canStand,createProps,propId}=await import('../shared/simulation/world.js'),{surfaceDirection}=await import('../shared/simulation/terrain.js');
        const props=withTerrain(terrain,createProps);check(terrain.width>=16384&&terrain.height>=16384,'far continent dimensions');
        const yaw=await get('s.viewAngle'),direction=withTerrain(terrain,()=>withYaw(yaw,()=>surfaceDirection(5100,3300,1,0)));
        check(direction.x>.4,'initial angle points east');let start;
        withTerrain(terrain,()=>{for(let y=512;y<3950&&!start;y+=64)if(Array.from({length:25},(_,i)=>i*12).every(d=>canStand(5050+direction.x*d,y+direction.y*d,props,12)))start={x:5050,y};});
        check(Boolean(start),'clear seam approach');await setPosition(start.x,start.y);await shot(name+'-seam-before');
        const fields={key:'d',code:'KeyD',windowsVirtualKeyCode:68};await call('Input.dispatchKeyEvent',{type:'keyDown',...fields});
        await waitFor(()=>get('s.position.x>5180'),'actual keyboard walk crosses old map seam',160);await call('Input.dispatchKeyEvent',{type:'keyUp',...fields});await wait(250);await shot(name+'-seam-after');
        const deposit=terrain.farDeposits.find(d=>d.x>10000&&d.y>6000),at={x:deposit.x+48,y:deposit.y+48};check(Boolean(deposit),'distant real deposit');
        await setPosition(at.x,at.y);await waitFor(()=>get(`s.position.x>10000&&s.surfaceGroundStream?.loaded?.size>=5&&s.farPropStream?.loaded>0`),'distant ground and natural art streamed');await shot(name+'-far-ground');
        const before=await bagNumber('ore');await press('f','KeyF',70);await waitFor(async()=>await bagNumber('ore')>before,'real far mining');
        await placeAt('lamp',8,deposit.x,deposit.y);await waitFor(()=>get(`s.units.some(p=>p.kind==='lamp'&&p.x===${deposit.x}&&p.y===${deposit.y})`),'far-coordinate actual placement');
        for(let i=0;i<4;i++){const angle=await get('s.viewAngle');await press('e','KeyE',69);await waitFor(()=>get(`Math.abs(s.viewAngle-(${angle}+90))<.2`),'far camera orbit');await shot(name+'-far-yaw-'+i);}
        await press('m','KeyM',77);await waitFor(()=>evaluate("!document.querySelector('#surface-survey').hidden"),'complete continent map');await shot(name+'-far-map');await press('m','KeyM',77);
        const metrics=await get('({chunks:s.surfaceGroundStream.loaded.size,props:s.farPropStream.loaded,lens:s.cameras.main.heightLens?.field&&{w:s.cameras.main.heightLens.field.w,h:s.cameras.main.heightLens.field.h}})');
        await setPosition(1120,1010);await waitFor(()=>get('s.surfaceGroundStream.loaded.size<=6&&s.farPropStream.loaded===0'),'distant art and ground retired at base');
        await setPosition(at.x,at.y);await waitFor(()=>get(`s.units.some(p=>p.kind==='lamp'&&p.x===${deposit.x}&&p.y===${deposit.y})&&s.farPropStream.loaded>0`),'far building and terrain preserved after streaming out/back');await shot(name+'-far-return');
        steps.push('keyboard crosses old world boundary; distant fixture travel, real mining and lamp placement beyond x10000; four yaws, full map, far art retirement and persistent return');
        const gl=await get('s.game.renderer.gl?.getError()??0');result.push({name,steps,errors:[...errors],gl,metrics});console.log(JSON.stringify(result.at(-1)));
        if(name!=='solo')await get("(async()=>{await s.session.close();return true})()");continue;
      }
      if(process.env.SURFACE_ART_ONLY){
        const {remoteChunkProps}=await import('../shared/simulation/remote-world.js'),{canStand,createProps}=await import('../shared/simulation/world.js'),{frontierArtStyle}=await import('../src/frontier-art.js'),{terrainHeight}=await import('../shared/simulation/terrain.js');
        const art=p=>frontierArtStyle(terrain,p,Math.abs(Math.round(p.x*193+p.y*513)+Math.floor(p.x/32)*7+Math.floor(p.y/32)*13)%17),propsNear=(x,y)=>{const all=[];for(let j=y-1;j<=y+1;j++)for(let i=x-1;i<=x+1;i++)all.push(...remoteChunkProps(terrain,i,j));return all;};
        const safe=(p,props)=>withTerrain(terrain,()=>{for(let r=70;r<=240;r+=16)for(let k=0;k<16;k++){const a={x:p.x+p.w/2+Math.cos(k*Math.PI/8)*r,y:p.y+p.h/2+Math.sin(k*Math.PI/8)*r};if(canStand(a.x,a.y,props,28))return a;}return null;});
        const readArt=()=>get("s.props.filter(p=>p.remote&&p.view?.scene&&p.artHeight>60&&p.view.texture?.key?.includes('landmark-')).map(p=>({id:p.kind+':'+p.x+':'+p.y,key:p.view.texture.key,height:p.artHeight,x:p.x,y:p.y}))");
        const reports=[];
        // Same physical deposit used by the earlier continent playtest.
        const first=terrain.remoteDeposits.find(d=>d.x>40000&&d.y>30000);await setPosition(first.x+16,first.y+16);
        await waitFor(async()=>(await readArt()).length>=2,'tall natural billboard art actually present');await shot(name+'-same-deposit');
        for(const family of ['landmark-basalt','landmark-quartz','landmark-canopy']){
          let selected;for(let y=26;y<36&&!selected;y++)for(let x=39;x<50&&!selected;x++){const props=propsNear(x,y),p=props.find(p=>art(p)===family&&Math.floor(p.x/1024)===x&&Math.floor(p.y/1024)===y);if(p){const at=safe(p,props);if(at)selected={p,at};}}
          check(selected,'actual remote '+family+' footprint');await setPosition(selected.at.x,selected.at.y);
          await waitFor(async()=>(await readArt()).some(a=>a.id===selected.p.kind+':'+selected.p.x+':'+selected.p.y),'actual '+family+' art loaded');
          const start=(await readArt()).find(a=>a.id===selected.p.kind+':'+selected.p.x+':'+selected.p.y),angles=[];
          for(let i=0;i<4;i++){const angle=await get('s.viewAngle');await shot(name+'-'+family+'-'+i);const current=(await readArt()).find(a=>a.id===start.id);check(current?.key===start.key&&current.height===start.height,'natural billboard changed image under orbit');angles.push(angle);await press('e','KeyE',69);await waitFor(()=>get(`Math.abs(s.viewAngle-(${angle}+90))<.2`),'four actual camera yaws');}
          reports.push({family,angles,texture:start.key,artHeight:start.height,footprint:[selected.p.w,selected.p.h]});
        }
        let best=null;withTerrain(terrain,()=>{for(let y=28000;y<41000;y+=224)for(let x=41000;x<56000;x+=224){const z=terrainHeight(x,y),dx=terrainHeight(x+128,y)-terrainHeight(x-128,y),dy=terrainHeight(x,y+128)-terrainHeight(x,y-128),slope=Math.hypot(dx,dy);if(!best||slope>best.slope)best={x,y,z,slope};}});
        const nearby=propsNear(Math.floor(best.x/1024),Math.floor(best.y/1024)),at=safe({...best,w:0,h:0},nearby);check(at,'clear approach to high relief');
        await setPosition(at.x,at.y);await waitFor(()=>get('s.surfaceGroundStream.loaded.size>5'),'actual steep terrain loaded');for(let i=0;i<4;i++){const angle=await get('s.viewAngle');await shot(name+'-relief-'+i);await press('e','KeyE',69);await waitFor(()=>get(`Math.abs(s.viewAngle-(${angle}+90))<.2`),'relief orbit');}
        steps.push('same physical ore site, real large natural silhouettes on existing footprints, identical sprite texture during four-angle rotation, highest local relief sampled and viewed in four directions');
        const gl=await get('s.game.renderer.gl?.getError()??0');result.push({name,steps,errors:[...errors],gl,reports,relief:best});console.log(JSON.stringify(result.at(-1)));
        if(name!=='solo')await get("(async()=>{await s.session.close();return true})()");continue;
      }
      if(process.env.RESEARCH_ONLY){
        const r=()=>get('s.snapshot?.research??s.research'),stage=()=>get('s.snapshot?.cave?.rocketModules??s.expedition?.rocketModules');
        await openTarget('relay');check(await evaluate("document.querySelector('#machine-rocket').disabled&&document.querySelector('#research-checklist').textContent.includes('Произведено композита')"),'ingredients alone cannot certify ground technology');await shot(name+'-research-incomplete');await close();
        await setPosition(1120,1010);await placeAt('machine',5,1344,960);await placeAt('furnace',3,1152,1088);await placeAt('synth',null,1088,1088);await placeAt('battery',null,1024,928);await placeAt('turret',6,1248,832);
        const transferPart=async(key)=>{
          const before=await bagNumber(key);for(let n=0;n<3;n++){await click('[data-resource='+key+'] [data-put]');for(let i=0;i<16;i++){if(await bagNumber(key)===before-1)return;await wait(150);}check(await bagNumber(key)===before,'unexpected input '+key);}
          throw Error('Input transfer failed '+key);
        };
        await setPosition(1152,1040);await openTarget('furnace');for(let i=0;i<4;i++)await transferPart('ore');await close();
        await setPosition(1100,1040);await openTarget('synth');for(let i=0;i<2;i++)await transferPart('crystal');await close();
        await waitFor(async()=>{const v=await r();return v?.metal>=4&&v?.alloy>=2;},'actual furnace to synth operation recorded',500);
        check(await unitRead('crate','alloy')===2,'real factory products reached storage');
        await setPosition(1152,982);await openTarget('relay');await waitFor(()=>evaluate("!document.querySelector('#machine-rocket').disabled"),'first technology verified by actual production');await shot(name+'-research-complete');await click('#machine-rocket');await waitFor(async()=>await stage()===1,'first certification');await close();
        await setPosition(1310,992);await openTarget('machine');await waitFor(()=>get("s.units.find(p=>p.kind==='battery')?.elapsed>=9000"),'actual reserve charged');await click('#machine-power');
        await waitFor(async()=>{const v=await r();return v?.reserveSeconds>=8;},'real automatic reserve discharge proved',500);await click('#machine-power');await close();
        await setPosition(1152,982);await openTarget('relay');await waitFor(()=>evaluate("!document.querySelector('#machine-rocket').disabled"),'reserve qualification after generator restored');await shot(name+'-research-reserve');await click('#machine-rocket');await waitFor(async()=>await stage()===2,'second certification');
        await waitFor(()=>evaluate("document.querySelector('#machine-rocket').disabled&&document.querySelector('#research-checklist').textContent.includes('Выплавлено железа')"),'third certification gated by real metallurgy');await close();
        if(mode==='solo'){await get("(s.saveProgress(),true)");await call('Page.reload');await waitFor(async()=>await get('!!s.cameraAnchor&&!!s.refreshUI')&&await stage()===2&&(await r())?.reserveSeconds>=8,'research certificate and actual evidence persisted in solo save');}
        steps.push('stock alone blocked; actual furnace + synth output and battery discharge verified first two ground technologies; third remains gated by real metallurgy'+(mode==='solo'?'; solo persisted evidence':''));
        const gl=await get('s.game.renderer.gl?.getError()??0');result.push({name,steps,errors:[...errors],gl,research:await r(),stage:await stage()});console.log(JSON.stringify(result.at(-1)));
        if(name!=='solo')await get("(async()=>{await s.session.close();return true})()");continue;
      }
      if(process.env.ASSEMBLY_ONLY){
        await setPosition(1120,1010);await placeAt('machine',5,1344,960);await placeAt('furnace',3,1088,1088);await placeAt('turret',6,960,928);
        await setPosition(1120,1010);await openTarget('furnace');await shot(name+'-all-recipes');
        for(const [key,n] of [['hematite',4],['cuprite',6],['cassiterite',2],['crystal',2],['resonite',7]])for(let i=0;i<n;i++)await click('[data-resource='+key+'] [data-put]');
        await waitFor(async()=>await unitRead('crate','iron')===2&&await unitRead('crate','copper')===3&&await unitRead('crate','tin')===1&&await unitRead('crate','silicon')===1,'all four refined metals in physical warehouse',400);
        await close();await setPosition(1056,1051);await openTarget('crate');for(const [key,n] of [['iron',2],['copper',3],['tin',1],['silicon',1]])for(let i=0;i<n;i++)await click('[data-resource='+key+'] [data-take]');
        await waitFor(async()=>await bagNumber('iron')===2&&await bagNumber('copper')===3&&await bagNumber('tin')===1&&await bagNumber('silicon')===1,'all refined materials carried');await close();
        await setPosition(1120,1010);await placeAt('assembler',null,1216,992);await setPosition(1300,1010);await openTarget('assembler');await shot(name+'-assembler-idle');
        const choose=async(id,index)=>{await click('#assembly-process');await press('Home','Home',36);for(let n=0;n<index;n++)await press('ArrowDown','ArrowDown',40);await press('Enter','Enter',13);await waitFor(async()=>await unitRead('assembler','process')===id,'selected '+id);};
        const transferPart=async(key,direction)=>{const before=await bagNumber(key),expected=before+(direction==='put'?-1:1);
          // The recipe text can reflow after a preceding transfer during a
          // very slow software-rendered frame. Re-find the actual button and
          // verify the authoritative bag changed before sending another click.
          for(let attempt=0;attempt<3;attempt++){
            await click('[data-resource='+key+'] [data-'+direction+']');
            for(let i=0;i<16;i++){if(await bagNumber(key)===expected)return;await wait(150);}
            check(await bagNumber(key)===before,'unexpected transfer result '+key);
          }
          throw Error('Transfer click did not move '+key+' '+direction);
        };
        const make=async(id,index,cost,qty)=>{await choose(id,index);for(const [key,n] of Object.entries(cost))for(let i=0;i<n;i++)await transferPart(key,'put');await waitFor(async()=>await unitRead('assembler',id)===qty,'assembled '+id);await shot(name+'-output-'+id);for(let i=0;i<qty;i++)await transferPart(id,'take');await waitFor(async()=>await unitRead('assembler',id)===0,'withdrew '+id);};
        await make('wire',0,{copper:1},2);await make('contact',1,{copper:1,tin:1},2);await make('mechanism',2,{iron:2,alloy:1},1);await make('circuit',3,{silicon:1,wire:1,contact:1},1);
        await close();await setPosition(1120,1010);await shot(name+'-industrial-base');check(await bagNumber('mechanism')===1&&await bagNumber('circuit')===1,'actual parts in backpack');
        steps.push('powered furnace made iron, copper, tin, silicon; selected four actual assembly operations and withdrew conductor, contact, mechanism, circuit');
        const gl=await get('s.game.renderer.gl?.getError()??0');result.push({name,steps,errors:[...errors],gl});console.log(JSON.stringify(result.at(-1)));
        if(name!=='solo')await get("(async()=>{await s.session.close();return true})()");continue;
      }
      if(process.env.GEOLOGY_ONLY&&process.env.RELIEF_SHOTS){
        for(const [i,p] of [[0,{x:2450,y:1690}],[1,{x:3950,y:3040}],[2,{x:1150,y:2600}]]){
          await setPosition(p.x,p.y);await wait(600);await shot(name+'-surface-relief-'+i);
        }
      }
      // Travel between zones through the real entrance and shaft actions; the
      // approach positions are fixtures to isolate the new room mechanics.
      await setPosition(terrain.entry.x,terrain.entry.y);await press('t','KeyT',84);await waitFor(activeCave,'cave entrance');await waitFor(async()=>await floor()===1,'first floor');await clearRoomDanger(1);
      const l1=surveyCave(1,seed),pool=roomEventSites(l1).find(e=>e.kind==='pool');
      if(process.env.DEPTH_ONLY){
        for(let n=1;n<4;n++){
          const layout=surveyCave(n,seed),shaft=shaftSite(layout);
          await setPosition(shaft.x,shaft.y);await press('t','KeyT',84);await waitFor(async()=>await floor()===n+1,'depth '+(n+1));await clearRoomDanger(n+1);await shot(name+'-depth-'+(n+1));
        }
        const layout=surveyCave(4,seed),gate=shaftSite(layout);check(gate.gateId!==undefined&&!shaftDiscovered(layout,gate),'fourth floor has a genuinely buried descent');
        const {wallMineCandidate}=await import('../shared/simulation/cave-excavation.js');
        const p=[[1,0],[-1,0],[0,1],[0,-1]].map(([dx,dy])=>({x:gate.x+dx*48,y:gate.y+dy*48})).find(p=>wallMineCandidate(layout,p,gate.gateId));check(Boolean(p),'exposed fissure face');
        await setPosition(p.x,p.y);await press('t','KeyT',84);await wait(250);check(await floor()===4,'cannot descend through intact rock');
        let aimed=false;const dx=Math.sign(p.x-gate.x),dy=Math.sign(p.y-gate.y);
        for(let angle=0;angle<4&&!aimed;angle++){
          const points=await get(`(()=>{const cam=s.cameras.main,a=cam.getWorldPoint(0,0),b=cam.getWorldPoint(1,1),points=[];for(const z of [20,30,12,38])for(const offset of [0,10,-10,20,-20]){const p=s.layout.relief.project(${gate.x}+(${dx})*29-(${dy})*offset,${gate.y}+(${dy})*29+(${dx})*offset,z);points.push({x:(p.x-a.x)/(b.x-a.x),y:(p.y-a.y)/(b.y-a.y)});}return points;})()`);
          for(const point of points){await mouse('mouseMoved',point.x,point.y);await wait(100);if(await get("(s.caveText?.text??s.prompt?.text??'').includes('F — вскрыть трещину')")){aimed=true;break;}}
          if(!aimed){const yaw=await get('s.viewAngle');await press('e','KeyE',69);await waitFor(()=>get(`Math.abs(s.viewAngle-(${yaw}+90))<.2`),'rotate to fissure');}
        }
        check(aimed,'real cursor identifies the buried descent');await shot(name+'-fissure-before');await press('f','KeyF',70);
        await waitFor(()=>get(`s.layout.dug.has(${gate.gateId})&&s.layout.open(${gate.x},${gate.y})`),'solid fissure excavated');await shot(name+'-fissure-open');
        await setPosition(gate.x,gate.y);await press('t','KeyT',84);await waitFor(async()=>await floor()===5,'fifth stratum');await clearRoomDanger(5);await shot(name+'-depth-5');
        const fifth=surveyCave(5,seed);await setPosition(fifth.exit.x,fifth.exit.y);await press('t','KeyT',84);await waitFor(async()=>await floor()===4,'return to fourth');await waitFor(()=>get(`s.layout.dug.has(${gate.gateId})`),'opened gate persisted');await shot(name+'-fissure-return');
        steps.push('real T through floors 1–4, T blocked by intact rock, real F on fissure, T to fifth and back, excavation remains open');
        const gl=await get('s.game.renderer.gl?.getError()??0');result.push({name,steps,errors:[...errors],gl});console.log(JSON.stringify(result.at(-1)));
        if(name!=='solo')await get("(async()=>{await s.session.close();return true})()");continue;
      }
      if(process.env.GEOLOGY_ONLY){
        const {caveOreAt}=await import('../shared/simulation/ore-geology.js'),cols=l1.grid[0].length;
        for(const key of ['hematite','resonite','cuprite']){
          const site=l1.digSites.find(d=>caveOreAt(l1,d.ids[0])?.key===key);check(Boolean(site),'accessible '+key+' deposit');
          const id=site.ids[0],gx=(id%cols+.5)*64,gy=(Math.floor(id/cols)+.5)*64,dx=Math.sign(gx-(site.x+.5)*64),dy=Math.sign(gy-(site.y+.5)*64),grade=caveOreAt(l1,id).grade;
          await setPosition(gx-dx*48,gy-dy*48);
          let aimed=false;
          const nameOf=caveOreAt(l1,id).name;
          for(let angle=0;angle<4&&!aimed;angle++){
            const points=await get(`(()=>{const cam=s.cameras.main,a=cam.getWorldPoint(0,0),b=cam.getWorldPoint(1,1),points=[];for(const z of [20,30,12,38])for(const offset of [0,10,-10,20,-20]){const p=s.layout.relief.project(${gx}-(${dx})*29-(${dy})*offset,${gy}-(${dy})*29+(${dx})*offset,z);points.push({x:(p.x-a.x)/(b.x-a.x),y:(p.y-a.y)/(b.y-a.y)});}return points;})()`);
            for(const point of points){await mouse('mouseMoved',point.x,point.y);await wait(100);if(await get(`(s.caveText?.text??s.prompt?.text??'').includes(${JSON.stringify('F — '+nameOf+' · месторождение')})`)){aimed=true;break;}}
            if(!aimed){const yaw=await get('s.viewAngle');await press('e','KeyE',69);await waitFor(()=>get(`Math.abs(s.viewAngle- (${yaw}+90))<.2`),'rotate for mineral face');}
          }
          check(aimed,'actual miner cursor found '+key);await shot(name+'-'+key+'-vein');
          await press('f','KeyF',70);await waitFor(()=>get(`s.layout.open(${gx},${gy})`),'mined '+key);
          await shot(name+'-'+key+'-mined');steps.push('real F opened and mined '+key+' grade '+grade);
        }
        await setPosition(l1.exit.x,l1.exit.y);await press('t','KeyT',84);await waitFor(async()=>!(await activeCave()),'return with carried minerals');
        await waitFor(async()=>await bagNumber('hematite')>=2&&await bagNumber('resonite')>=2&&await bagNumber('cuprite')>=2,'all real minerals returned in the personal bag');
        await setPosition(1120,1010);await placeAt('machine',5,1344,960);await placeAt('furnace',3,1088,1088);await setPosition(1120,1010);await openTarget('furnace');
        for(const [key,n] of [['hematite',2],['resonite',1],['cuprite',2],['resonite',1]])for(let i=0;i<n;i++)await click('[data-resource='+key+'] [data-put]');
        await waitFor(async()=>await unitRead('crate','iron')===1,'actual iron processing and output to warehouse');
        await waitFor(async()=>await unitRead('crate','copper')===1,'actual copper processing and output to warehouse');await shot(name+'-furnace-metals');await close();await setPosition(1056,1051);await openTarget('crate');await shot(name+'-warehouse-metals');
        await click('[data-resource=iron] [data-take]');await click('[data-resource=copper] [data-take]');await waitFor(async()=>await bagNumber('iron')===1&&await bagNumber('copper')===1,'actual metals withdrawn');await shot(name+'-metals-carried');
        steps.push('real cargo brought back, actual powered furnace processed hematite and cuprite with graphite, withdrew iron/copper');
        const gl=await get('s.game.renderer.gl?.getError()??0');result.push({name,steps,errors:[...errors],gl});console.log(JSON.stringify(result.at(-1)));
        if(name!=='solo')await get("(async()=>{await s.session.close();return true})()");continue;
      }
      if(oldTunnel){
        check(name==='solo','migration fixture is solo only');
        const {y,pad,oldRim,beyond}=oldTunnel,py=(y+.5)*64,px=(pad+1.5)*64;
        check(await get(`s.layout.open(${px},${py})&&s.expedition.levels[1].geometryVersion===2`),'old excavation migrated before entry');
        const aim=async(x,y)=>{const point=await get(`(()=>{const p=s.layout.relief.project(${x}+29,${y},23),cam=s.cameras.main,a=cam.getWorldPoint(0,0),b=cam.getWorldPoint(1,1);return {x:(p.x-a.x)/(b.x-a.x),y:(p.y-a.y)/(b.y-a.y)}})()`);await mouse('mouseMoved',point.x,point.y);};
        await setPosition(px,py);await shot(name+'-old-boundary-before');
        const rx=(pad+.5)*64,bx=(pad-.5)*64;
        await aim(rx,py);await press('f','KeyF',70);await waitFor(()=>get(`s.layout.open(${rx},${py})`),'old protected rim now diggable');
        await setPosition(rx,py);await aim(bx,py);await press('f','KeyF',70);await waitFor(()=>get(`s.layout.open(${bx},${py})`),'new bedrock beyond old map opens');
        await shot(name+'-new-boundary-after');steps.push('old 36-column save tunnel migrated; real F mined old rim and a cell beyond old map');
        await setPosition(l1.exit.x,l1.exit.y);await press('t','KeyT',84);await waitFor(async()=>!(await activeCave()),'return from migrated cave');await get("(s.saveProgress(),true)");await call('Page.reload');await waitFor(()=>get('!!s.cameraAnchor&&!!s.refreshUI'),'reload migrated save');
        await setPosition(terrain.entry.x,terrain.entry.y);await press('t','KeyT',84);await waitFor(activeCave,'reenter migrated cave');await waitFor(()=>get(`s.layout.open(${rx},${py})&&s.layout.open(${bx},${py})`),'migration and extensions persist');
        const gl=await get('s.game.renderer.gl?.getError()??0');result.push({name,steps,errors:[...errors],gl});console.log(JSON.stringify(result.at(-1)));continue;
      }

      const cols=l1.grid[0].length,findOrdinary=()=>{
        for(let y=3;y<l1.grid.length-3;y++)for(let x=3;x<cols-3;x++){
          if(l1.grid[y][x]!=='.')continue;
          for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
            const first=(y+dy)*cols+x+dx,second=(y+dy*2)*cols+x+dx*2,lateral=(y+dy+dx)*cols+x+dx-dy;
            if([first,second,lateral].every(id=>l1.grid[Math.floor(id/cols)][id%cols]==='#'&&isExcavatable(l1,id)))return {first,second,lateral,dx,dy};
          }
        }
      };
      const dig=findOrdinary();check(!!dig,'ordinary free excavation site');const {first,second,lateral,dx:dxWall,dy:dyWall}=dig;
      const gx=(first%cols+.5)*64,gy=(Math.floor(first/cols)+.5)*64,nx=(second%cols+.5)*64,ny=(Math.floor(second/cols)+.5)*64,lx=(lateral%cols+.5)*64,ly=(Math.floor(lateral/cols)+.5)*64;
      const aimAtWall=async(x,y)=>{const point=await get(`(()=>{const q=s.motion?.position??s.position,dx=${x}-q.x,dy=${y}-q.y,ax=Math.abs(dx)>=Math.abs(dy)?Math.sign(dx):0,ay=ax?0:Math.sign(dy),p=s.layout.relief.project(${x}-ax*29,${y}-ay*29,23),cam=s.cameras.main,a=cam.getWorldPoint(0,0),b=cam.getWorldPoint(1,1);return {x:(p.x-a.x)/(b.x-a.x),y:(p.y-a.y)/(b.y-a.y)}})()`);await mouse('mouseMoved',point.x,point.y);};
      await setPosition(gx-dxWall*48,gy-dyWall*48);await aimAtWall(gx,gy);await shot(name+'-wall-before');await press('f','KeyF',70);
      await waitFor(()=>get(`s.layout.open(${gx},${gy})`),'first unmarked wall cell removed');
      const timings=[await get('({material:s.lastExcavationMaterialMs,render:s.lastExcavationRenderMs,profile:s.lastExcavationMaterialProfile})')];await shot(name+'-wall-after');
      await setPosition(gx,gy);await aimAtWall(nx,ny);await press('f','KeyF',70);await waitFor(()=>get(`s.layout.open(${nx},${ny})`),'second normal wall cell removed');timings.push(await get('({material:s.lastExcavationMaterialMs,render:s.lastExcavationRenderMs,profile:s.lastExcavationMaterialProfile})'));await shot(name+'-wall-expanded');
      await aimAtWall(lx,ly);await press('f','KeyF',70);await waitFor(()=>get(`s.layout.open(${lx},${ly})`),'ordinary wall opened sideways');timings.push(await get('({material:s.lastExcavationMaterialMs,render:s.lastExcavationRenderMs,profile:s.lastExcavationMaterialProfile})'));await shot(name+'-wall-side');
      steps.push('three unmarked solid wall tiles excavated with real F and cursor, in two directions');
      if(process.env.WALL_ONLY){
        for(let i=0;i<4;i++){const yaw=await get('s.viewAngle');await press('e','KeyE',69);await waitFor(()=>get(`Math.abs(s.viewAngle-(${yaw+90}))<.2`),'excavated camera turn');await shot(name+'-wall-yaw-'+i);}
        await setPosition(l1.exit.x,l1.exit.y);await press('t','KeyT',84);await waitFor(async()=>!(await activeCave()),'return from excavation');
        if(name==='solo'){await get("(s.saveProgress(),true)");await call('Page.reload');await waitFor(()=>get('!!s.cameraAnchor&&!!s.refreshUI'),'reload excavation save');}
        await setPosition(terrain.entry.x,terrain.entry.y);await press('t','KeyT',84);await waitFor(activeCave,'reenter excavated cave');await waitFor(()=>get(`s.layout.open(${gx},${gy})&&s.layout.open(${nx},${ny})&&s.layout.open(${lx},${ly})`),'excavation persisted on reentry');
        steps.push('all four camera turns and persistent open wall after reentry');
        const gl=await get('s.game.renderer.gl?.getError()??0');result.push({name,steps,errors:[...errors],gl,timings});console.log(JSON.stringify(result.at(-1)));
        if(name!=='solo')await get("(async()=>{await s.session.close();return true})()");continue;
      }
      await setPosition(pool.x,pool.y);await setHealth(50);await press('t','KeyT',84);await waitFor(async()=>await get('s.health')===85&&(await claims()).includes(pool.id),'real healing pool interaction');await shot(name+'-pool-used');await press('t','KeyT',84);check(await get('s.health')===85,'pool awarded twice');
      const shaft=shaftSite(l1);await setPosition(shaft.x,shaft.y);await press('t','KeyT',84);await waitFor(async()=>await floor()===2,'second floor');await clearRoomDanger(2);
      const l2=surveyCave(2,seed),pocket=l2.pockets[0],dx=Math.sign(pocket.x-pocket.gate.x),dy=Math.sign(pocket.y-pocket.gate.y);await setPosition(pocket.gate.x-dx*48,pocket.gate.y-dy*48);await shot(name+'-sealed-pocket');await press('f','KeyF',70);await waitFor(()=>get(`!(s.snapshot?.cave?.veins??s.veins).some(v=>v.id===${pocket.gateId})`),'actual sealed vein mining');await setPosition(pocket.x,pocket.y);await press('t','KeyT',84);await waitFor(async()=>(await claims()).includes(pocket.id),'actual pocket reward');await shot(name+'-excavated');steps.push('real T pool is one-time; real F removes the solid rock plug; real T claims hidden chamber');
      const anomaly=roomEventSites(l2).find(e=>e.kind==='anomaly');check(Boolean(anomaly),'seed has no anomaly');await setPosition(anomaly.x,anomaly.y);await setHealth(100);await press('t','KeyT',84);await waitFor(()=>get('!!(s.snapshot?.cave?.roomTrial?.active??s.expedition?.roomTrial?.active)'),'real trial starts');
      await waitFor(()=>get('!!(s.snapshot?.cave?.roomTrial?.active?.pulse??s.expedition?.roomTrial?.active?.pulse)'),'locked pulse shown');await shot(name+'-trial-warning');
      // Four possible hits are survivable; stay in chamber and let actual
      // authoritative pulses resolve. No manufactured reward or completion.
      await waitFor(()=>get(`(s.snapshot?.cave?.roomTrial?.ready??[...(s.expedition?.roomTrial?.ready??[])]).includes(${JSON.stringify(anomaly.id)})`),'trial completes through simulation',300);await press('t','KeyT',84);await waitFor(async()=>(await claims()).includes(anomaly.id),'actual trial reward claimed');await shot(name+'-trial-cleared');steps.push('real T starts timed four-pulse chamber and claims reward only after simulation completes');
      // Return through both actual passage interactions. The solo save must
      // retain the new personal modifications and chamber claim.
      await setPosition(l2.exit.x,l2.exit.y);await press('t','KeyT',84);await waitFor(async()=>await floor()===1,'ascend first');await setPosition(l1.exit.x,l1.exit.y);await press('t','KeyT',84);await waitFor(async()=>!(await activeCave()),'return surface');
      if(name==='solo'){await get("(s.saveProgress(),true)");await call('Page.reload');await waitFor(()=>get('s.gear?.suit===1&&s.gear?.cutter===1&&s.expedition?.levels?.[2]?.roomEvents?.has(\''+pocket.id+'\')'),'save reload gear + room claim');}
      // Teleport only for visual/streaming fixture in distant outer biome.
      const outer=terrain.frontier.sites.find(s=>s.kind==='spire');await setPosition(outer.x,outer.y);await waitFor(()=>get('s.surfaceGroundStream?.loaded?.size>=5'),'outer terrain chunks prepared');await shot(name+'-outer-spire');await press('m','KeyM',77);await waitFor(()=>evaluate("!document.querySelector('#surface-survey').hidden"),'expanded map');await shot(name+'-map');await press('m','KeyM',77);steps.push('far world tile streams in, survey opens, no lost prior progress');
      const gl=await get('s.game.renderer.gl?.getError()??0');result.push({name,steps,errors:[...errors],gl});console.log(JSON.stringify(result.at(-1)));if(name!=='solo')await get("(async()=>{await s.session.close();return true})()");
    }catch(error){console.error(name,error.message,errors);await shot(name+'-failed').catch(()=>{});result.push({name,steps,errors:[...errors,error.message]});throw error;}
  }
}finally{socket?.close();browser.kill();server.close();await writeFile(join(out,'report.json'),JSON.stringify(result,null,2));await gameServer.gracefullyShutdown(false);
 if(resolve(profile).startsWith(resolve(tmpdir())+sep+'ashfall-dot-smoke-'))await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:200}).catch(()=>{});
}
if(result.length!==(process.env.UI_MODE?1:3)||result.some(r=>r.errors.length||r.gl))process.exitCode=1;
