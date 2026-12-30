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
const out=resolve('.dot-reports/base-services-smoke-'+label);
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
  const fixtureBag={ore:4,metal:40,stone:20,fiber:8,crystal:14,alloy:0};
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
    check(await bagNumber('alloy')===0&&await stock('synth')===0&&await stock('medbay')===0,'fixture preloaded production');
    await wait(450);
  };
  const scenarios=[['solo','/?seed=8237'],['local','/?coop=local&seed=8237'],['online','/?coop=online&seed=8237']].filter(([name])=>!process.env.UI_MODE||process.env.UI_MODE===name);
  for(const [name,url] of scenarios){
    errors.length=0;
    const steps=['QA fixture only: initial raw materials, 40 HP, delivered (not installed) sample; no alloy or new machines. Separate displacement for negative range probe.'];
    const feedback={},angles=[];
    try{
      await prepare(name,url);
      await openTarget('relay');
      check(await evaluate("document.querySelector('#machine-rocket').disabled"),'rocket must require installed sample');
      feedback.sampleBefore=await label('#machine-info');check(feedback.sampleBefore.includes('Образец доставлен'),'delivery status misleading');check((await label('#machine-scanner')).includes('Установить анализатор'),'scanner does not expose install action');await shot(name+'-delivered');
      await click('#machine-scanner');await waitFor(async()=>(await status()).stage==='installed','actual analyzer install');
      check(await bagNumber('metal')===40&&await bagNumber('crystal')===14,'installation unexpectedly charged recipe');
      check(await evaluate("document.querySelector('#machine-rocket').disabled"),'rocket must require alloy');
      await press('Escape','Escape',27);
      steps.push('sample installation via real scanner button; rocket prerequisite and ingredient gate');
      await openCraft('synth');await shot(name+'-synth-recipe');
      await click('#craft');await waitFor(async()=>await stock('synth')===1&&await bagNumber('metal')===37,'craft synth');
      check(await bagNumber('stone')===17&&await bagNumber('crystal')===13,'synth cost mismatch');
      await press('Escape','Escape',27);
      await placeAt('machine',5,1280,960);await placeAt('synth',9,1120,1088);await placeAt('belt',2,1088,1088);
      await openTarget('synth');
      check(await evaluate("document.querySelector('[data-resource=alloy] [data-put]').hidden"),'synth output must reject deposit');
      await click('[data-count=all]');await click('[data-resource=metal] [data-put]');
      await waitFor(()=>get('s.openUnit.metal===8'),'synth metal load');
      await click('[data-resource=crystal] [data-put]');await waitFor(()=>get('s.openUnit.crystal===8&&s.openUnit.elapsed>300'),'synth charge');
      await shot(name+'-synth-active');
      await click('#machine-power');await waitFor(()=>get('!s.openUnit.powered'),'synth off');
      const paused=await get('s.openUnit.elapsed');await wait(700);
      check(await get(`s.openUnit.elapsed===${paused}`),'synth produced without power');
      await click('#machine-power');await waitFor(()=>get('s.openUnit.powered'),'synth resumed');
      await waitFor(async()=>await unitRead('crate','alloy')>=1,'real alloy through conveyor');
      check(await bagNumber('alloy')===0,'alloy teleported to bag');
      await waitFor(async()=>await unitRead('crate','alloy')===4,'four real synthesized alloy',300);
      check(await get('s.openUnit.metal===0&&s.openUnit.crystal===4&&s.openUnit.alloy===0'),'synth ingredient/output conservation');
      await press('Escape','Escape',27);await openTarget('crate');await click('[data-count=all]');await click('[data-resource=alloy] [data-take]');
      await waitFor(async()=>await bagNumber('alloy')===4&&await unitRead('crate','alloy')===0,'withdraw actual alloy');
      await shot(name+'-alloy-inventory');
      steps.push('real synth recipe/build, actual buffers, pause with power off, 4 alloy produced and transported via belt to existing crate');
      await press('Escape','Escape',27);
      await openCraft('medbay');await click('#craft');await waitFor(async()=>await stock('medbay')===1&&await bagNumber('alloy')===2,'medbay craft');
      check(await bagNumber('fiber')===6&&await bagNumber('metal')===27,'medbay exact craft costs');
      await press('Escape','Escape',27);await placeAt('medbay',0,1184,960);
      await openTarget('synth');await click('[data-count=all]');await click('[data-resource=metal] [data-put]');
      await waitFor(()=>get('s.openUnit.metal===8'),'refill synth');await press('Escape','Escape',27);
      await openTarget('medbay');await click('[data-resource=fiber] [data-put]');
      await waitFor(()=>get('s.openUnit.fiber===1'),'medbay first fiber');
      await click('[data-resource=fiber] [data-put]');await waitFor(()=>get('s.openUnit.fiber===2'),'medbay second fiber');
      check(await evaluate("document.querySelector('#machine-heal').disabled"),'medbay uncharged heal enabled');await shot(name+'-medbay-charging');
      await waitFor(()=>evaluate("!document.querySelector('#machine-heal').disabled"),'medbay charged');await shot(name+'-medbay-ready');
      await press('Escape','Escape',27);
      for(let i=0;i<4;i++){
        const yaw=await get('s.viewAngle');
        const art=await get("s.units.filter(u=>['synth','medbay'].includes(u.kind)).map(u=>({kind:u.kind,yaw:u.viewYaw,key:u.view.texture.key,visible:u.view.visible,marker:u.marker?.visible,lights:u.lightRig?.parts?.length}))");
        check(art.length===2&&art.every(u=>u.visible&&u.marker!==false&&u.key),'new unit art missing at angle');
        angles.push({yaw,art});
        await shot(name+'-orbit-'+i);
        await press('e','KeyE',69);await waitFor(()=>get(`Math.abs(s.viewAngle-(${yaw+90}))<.2`),'90-degree rotation');
      }
      check(new Set(angles.map(a=>a.art.find(u=>u.kind==='synth').key)).size===4,'synth texture did not rotate through all 4 yaws');
      check(new Set(angles.map(a=>a.art.find(u=>u.kind==='medbay').key)).size===4,'medbay texture did not rotate through all 4 yaws');
      steps.push('both new structures, actual active equipment and four distinct rotatable art frames');
      await setPosition(960,1010);
      check(await get("!s.near(s.units.find(p=>p.kind==='medbay'),112)"),'range fixture still near station');
      if(name==='solo'){
        const r=await get("s.healAt(s.units.find(p=>p.kind==='medbay'))");check(r.error==='out-of-range','solo distant heal not rejected');
      }else{
        await get("(()=>{s.sendAction('heal',{unitId:s.units.find(p=>p.kind==='medbay').id});return true})()");
        await waitFor(()=>get("s.notice.includes('Подойди')"),'network distant heal rejected');
      }
      check((await status()).health===40&&await unitRead('medbay','fiber')===2,'distant heal changed state');
      await setPosition(1120,1010);await openTarget('medbay');
      await click('#machine-heal');await waitFor(async()=>(await status()).health===80&&await unitRead('medbay','fiber')===1,'actual heal +40');
      feedback.heal1=await label('#modal-feedback');check(/\+40/.test(feedback.heal1),'healing feedback lacks actual restored health');check(/\+20 HP/.test(await label('#machine-heal')),'heal estimate must be capped by missing health');check(await exactProgress(),'charge reset fill disagrees with percentage');await shot(name+'-heal-first');
      check(await evaluate("document.querySelector('#machine-heal').disabled"),'station did not reset charge');
      await waitFor(()=>evaluate("!document.querySelector('#machine-heal').disabled"),'second charge');await click('#machine-heal');
      await waitFor(async()=>(await status()).health===100&&await unitRead('medbay','fiber')===0,'actual capped heal +20');
      feedback.heal2=await label('#modal-feedback');check(/\+20/.test(feedback.heal2),'capped healing feedback incorrect');await shot(name+'-heal-full');
      check(await evaluate("document.querySelector('#machine-heal').disabled"),'full health should disable heal');
      await press('Escape','Escape',27);
      steps.push('charged medicine required; distant command rejected; two positive heals +40 and +20 cost one fiber each and stop at 100');
      await waitFor(async()=>await unitRead('crate','alloy')===4,'second four real synthesized alloy',300);
      await openTarget('crate');await click('[data-count=all]');await click('[data-resource=alloy] [data-take]');
      await waitFor(async()=>await bagNumber('alloy')===6,'six alloy for rocket');
      await press('Escape','Escape',27);await openTarget('relay');
      const before={metal:await bagNumber('metal'),crystal:await bagNumber('crystal'),alloy:await bagNumber('alloy')};
      for(let count=1;count<=3;count++){
        await click('#machine-rocket');
        await waitFor(async()=>(await status()).modules===count&&await bagNumber('alloy')===before.alloy-[0,2,3,6][count],'module '+count);
        check(await bagNumber('metal')===before.metal-[0,2,5,6][count]&&await bagNumber('crystal')===before.crystal-[0,1,3,5][count],'module cost mismatch');
        feedback['rocket'+count]=await label('#modal-feedback');check(/модуль/i.test(feedback['rocket'+count]),'assembly feedback uses wrong quantity label');check(await exactProgress(),'rocket progress fill disagrees with percentage');await shot(name+'-rocket-'+count);
      }
      check(await evaluate("document.querySelector('#machine-rocket').disabled"),'complete rocket enabled');
      if(name==='solo'){
        const r=await get("s.assembleRocketCore()");check(r.error==='full','fourth module rejected');
      }else{
        await get("(()=>{s.sendAction('rocket-module');return true})()");await waitFor(()=>get("s.pending.size===0"),'fourth module reply');
      }
      feedback.rocketFull=name==='solo'?await get('s.notice'):await label('#modal-feedback');check(/три модуля/i.test(feedback.rocketFull),'completed rocket rejection misleading');
      check((await status()).modules===3&&await bagNumber('alloy')===0,'fourth module modified progress');
      await press('Escape','Escape',27);
      if(name==='solo'){
        await get("(()=>{s.saveProgress();return true})()");await call('Page.reload');
        await waitFor(async()=>{const t=await status();return t?.health===100&&t.modules===3&&t.stage==='installed'&&await bagNumber('alloy')===0;},'solo progress save/reload');
      }
      steps.push('three actual rocket modules with exact material costs; no fourth'+(name==='solo'?'; save/reload retains health and progress':''));
      const gl=await get('s.game.renderer.gl?.getError()??0');
      result.push({name,steps,feedback,angles,errors:[...errors],gl});console.log(JSON.stringify(result.at(-1)));
      if(name!=='solo')await get("(async()=>{await s.session.close();return true})()");
    }catch(error){
      console.error(name,error.message,errors);await shot(name+'-failed').catch(()=>{});
      result.push({name,steps,feedback,angles,errors:[...errors,error.message]});
      throw error;
    }
  }
}finally{socket?.close();browser.kill();server.close();await writeFile(join(out,'report.json'),JSON.stringify(result,null,2));await gameServer.gracefullyShutdown(false);
 if(resolve(profile).startsWith(resolve(tmpdir())+sep+'ashfall-dot-smoke-'))await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:200}).catch(()=>{});
}
if(result.length!==(process.env.UI_MODE?1:3)||result.some(r=>r.errors.length||r.gl))process.exitCode=1;
