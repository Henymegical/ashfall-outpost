// Real browser smoke for the deepest cave boss. Runs a temporary HTTP server and
// a real separate Colyseus room. Uses dev cave preview and test-only placement
// for close-up checks, then normal orbit keys and complete pointer combat. Does not
// install any debug command or modify game saves; not a full expedition test.
import { matchMaker } from '@colyseus/core';
import {Client} from '@colyseus/sdk';
import {PROTOCOL_VERSION,readCaveActivity} from '../shared/protocol/index.js';
import {createServer as createGameServer} from '../server/server.js';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep,dirname,basename} from 'node:path';
import {spawn} from 'node:child_process';
const root=resolve('dist'), out=resolve(process.argv[2]??'.dot-reports/depth-boss-smoke');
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
const browser=spawn(process.env.CHROME_PATH??'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--no-first-run','--no-default-browser-check','--disable-extensions','--disable-background-networking','--enable-unsafe-swiftshader','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{windowsHide:true,stdio:'ignore'});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let socket, result=[];
try{
  let port;
  for(let i=0;i<80;i++){try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];if(port)break}catch{} await wait(250);}
  if(!port)throw new Error('Chrome debug port unavailable');
  const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);
  await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});
  let id=0; const pending=new Map(), errors=[];
  socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);}else if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error'){errors.push(m.params.args.map(a=>a.value??a.description).join(' '));}});
  const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(new Error('CDP timeout '+method));},60000).unref();});
  const evaluate=async(expression)=>{const a=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(a.exceptionDetails)throw Error(a.exceptionDetails.exception?.description??a.exceptionDetails.text);return a.result.value;};
  await call('Page.enable');await call('Runtime.enable');
  await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
  const waitFor=async(fn,label,max=120)=>{for(let i=0;i<max;i++){const value=await fn();if(value)return value;await wait(150);}throw new Error('Timed out: '+label);};
  const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0];if(!s?.position)return null;return "+expression+"})()");
  const shot=async(name)=>{const data=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(join(out,name+'.png'),Buffer.from(data.data,'base64'));};
  const mouse=async(type,x,y,extra={})=>call('Input.dispatchMouseEvent',{type,x,y,...extra});
  const isCave=()=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0];return s?.sys.settings.key==='Cave'||s?.zone==='cave'})()");
  const key=async(k)=>{
    const upper=k.toUpperCase();await call('Input.dispatchKeyEvent',{type:'keyDown',key:k,code:'Key'+upper,windowsVirtualKeyCode:upper.charCodeAt(0)});
    await wait(60);await call('Input.dispatchKeyEvent',{type:'keyUp',key:k,code:'Key'+upper,windowsVirtualKeyCode:upper.charCodeAt(0)});
  };
  const {shaftSite}=await import('../shared/simulation/cave-sector.js');
  const {surveyCave}=await import('../shared/simulation/cave-layout.js');
  const {caveCanStand}=await import('../shared/simulation/cave.js');
  const {caveCrusherChargeLength}=await import('../shared/simulation/cave-creature-ai.js');
  const {caveDirection}=await import('../shared/simulation/cave-relief.js');
  const {moveActor}=await import('../shared/simulation/world.js');
  const {withYaw}=await import('../shared/simulation/projection.js');
  const floor=surveyCave(3,8237),veins=floor.grid.flatMap((r,y)=>r.flatMap((c,x)=>c==='c'?[{x:(x+.5)*64,y:(y+.5)*64}]:[]));
  const directions=[['d',1,0],['s',0,1],['a',-1,0],['w',0,-1],['ds',1,1],['dw',1,-1],['as',-1,1],['aw',-1,-1]];
  const keyEvent=async(type,k)=>call('Input.dispatchKeyEvent',{type,key:k,code:'Key'+k.toUpperCase(),windowsVirtualKeyCode:k.toUpperCase().charCodeAt(0)});
  const run=async(ks,ms)=>{for(const k of ks)await keyEvent('keyDown',k);await wait(ms);for(const k of ks)await keyEvent('keyUp',k);};
  const chooseDodge=(origin,yaw)=>withYaw(yaw,()=>{
    const legal=(x,y)=>caveCanStand(floor,veins,x,y,10),plans=[];
    for(let i=0;i<32;i++){
      const a=i*Math.PI/16,d={x:Math.cos(a),y:Math.sin(a)},length=caveCrusherChargeLength(floor,veins,{...origin,species:'crusher'},d);
      if(length<135)continue;
      const start={x:origin.x+d.x*112,y:origin.y+d.y*112};if(!legal(start.x,start.y))continue;
      for(const [keys,dx,dy] of directions){const end={...start},n=Math.hypot(dx,dy);let clear=true;
        for(let ms=0;ms<450;ms+=15){const before={...end};moveActor(end,caveDirection(floor.relief,end.x,end.y,dx/n,dy/n),15,legal);if(Math.hypot(end.x-before.x,end.y-before.y)<.2){clear=false;break;}}
        const lateral=Math.abs((end.x-origin.x)*d.y-(end.y-origin.y)*d.x),along=(end.x-origin.x)*d.x+(end.y-origin.y)*d.y;
        if(clear&&lateral>52&&along>38&&along<length+10)plans.push({start,end,d,length,keys,lateral,score:lateral-Math.abs(along-112)*.5});
      }
    }
    plans.sort((a,b)=>b.score-a.score);return plans[0];
  });
  for(const name of (process.env.BOSS_MODE?[process.env.BOSS_MODE]:['solo','coop-online'])){
    const solo=name==='solo';let room,peer,connected;errors.length=0;
    await call('Page.navigate',{url:'about:blank'});await call('Storage.clearDataForOrigin',{origin:base,storageTypes:'local_storage'});
    await call('Page.navigate',{url:base+(solo?'/?seed=8237&spawn=cave':'/?coop=online&seed=8237&spawn=cave')});
    await waitFor(isCave,name+' cave');await waitFor(()=>get('!!(s.caveVfx?.exit&&s.cameraAnchor)'),name+' effects');
    if(!solo){connected=await waitFor(()=>get("s.connectionStatus==='connected'&&s.session.roomId&&{room:s.session.roomId,id:s.session.playerId}"),name+' connected');room=matchMaker.getLocalRoomById(connected.room);peer=await new Client(endpoint).joinById(connected.room,{version:PROTOCOL_VERSION});room.match.expedition.stage='installed';}
    else await get("(s.expedition.sample.stage='installed',true)");
    const place=async(x,y,protect=true)=>{
      if(room){const player=room.match.players.get(connected.id);Object.assign(player,{x,y,health:100,flashUntil:protect?room.match.time+30000:0,input:{x:0,y:0}});player.moveQueue.length=0;}
      else await get(`(()=>{s.position={x:${x},y:${y}};s.health=100;s.hurtUntil=${protect?'s.time.now+30000':'0'};return true})()`);
      await waitFor(()=>get(`Math.hypot(s.position.x-${x},s.position.y-${y})<2`),name+' placement',150);
    };
    // The test fixtures unlock the analyzer and position by the legitimate shaft;
    // actual T presses use normal shared passage commands, not a sector mutation.
    for(let sector=1;sector<=2;sector++){
      const p=room?shaftSite(room.match.caves.get(sector).layout):shaftSite(surveyCave(sector,8237));
      await place(p.x,p.y);await wait(300);await key('t');
      await waitFor(()=>get(`s.layout?.sector===${sector+1}&&!!s.cameraAnchor`),name+' depth '+(sector+1),150);await wait(320);
    }
    const expr=solo?'s.enemies':'s.snapshot.cave.enemies',clock=solo?'s.time.now':'s.snapshot.time';
    const state=()=>get(`(()=>{const e=${expr}.find(e=>e.species==='crusher');return e?{x:e.x,y:e.y,id:e.id,hp:e.hp,headingX:e.headingX,headingY:e.headingY,charge:e.charge,chargeLength:e.chargeLength,pulseAt:e.pulseAt,exposedUntil:e.exposedUntil,clock:${clock},health:s.health,position:s.position,view:(()=>{const p=s.layout.relief.project(0,0),q=s.layout.relief.project(1,0);return Math.round(Math.atan2((q.y-p.y+s.layout.relief.height(1,0)-s.layout.relief.height(0,0))/Math.SQRT1_2,q.x-p.x)*180/Math.PI)})()}:null})()`);
    const boss=await waitFor(state,name+' natural crusher');const den=await get('s.wardenSite?.home');if(!den||boss.hp!==24)throw Error('wrong sector boss');
    const source=()=>room?room.match.caves.get(3):null;
    if(room)source().enemies=source().enemies.filter(e=>e.id===boss.id);
    else await get(`(()=>{for(const e of s.enemies)if(e.id!==${boss.id})e.view?.destroy();s.enemies=s.enemies.filter(e=>e.id===${boss.id});return true})()`);
    const near=async(from,to)=>get(`(()=>{const e=${expr}.find(e=>e.species==='crusher');if(!e)return;for(let r=${from};r<=${to};r+=6)for(let i=0;i<32;i++){const a=i*Math.PI/16,x=e.x+Math.cos(a)*r,y=e.y+Math.sin(a)*r;if(!s.layout.open(x,y,13))continue;if((s.veins??[]).some(v=>{const c=v.center??v;return Math.hypot(x-c.x,y-c.y)<34}))continue;let ok=true;for(let t=.05;t<=1;t+=.05)if(!s.layout.open(e.x+(x-e.x)*t,e.y+(y-e.y)*t,4))ok=false;if(ok)return {x,y}}})()`);
    const reset=async()=>{
      // Repeatable native-home start, preserving HP and normal attack logic.
      if(room){const e=source().enemies[0];Object.assign(e,den,{charge:0,pulseAt:0,windup:0,exposedUntil:0,chargeImpactAt:0,recover:room.match.time+1000,patrolWait:room.match.time+1000,patrolGoal:null,attackCount:0});}
      else await get(`(()=>{const e=s.enemies[0];Object.assign(e,${JSON.stringify(den)},{charge:0,pulseAt:0,windup:0,exposedUntil:0,chargeImpactAt:0,recover:s.time.now+1000,patrolWait:s.time.now+1000,patrolGoal:null,attackCount:0});return true})()`);
    };
    const angles=[],dodgeReports=[];let target;
    for(let i=0;i<4;i++){
      if(i){await key('e');await wait(850);}
      const yaw=(await state()).view;const plan=chooseDodge(den,yaw);if(!plan)throw Error('no legal dodge plan at '+yaw);
      await reset();await place(plan.start.x,plan.start.y,false);
      const armed=await waitFor(async()=>{const e=await state();return e?.charge>e.clock+700&&e;},name+' locked charge '+i,140);
      if(Math.hypot(armed.headingX-plan.d.x,armed.headingY-plan.d.y)>.03)throw Error('charge wrong target');
      await shot(name+'-charge-'+i);angles.push(armed.view);
      await run(plan.keys,450);
      const weak=await waitFor(async()=>{const e=await state();return e?.exposedUntil>e.clock+400&&e;},name+' exposed',140);await shot(name+'-mantle-open-'+i);
      const lateral=Math.abs((weak.position.x-den.x)*armed.headingY-(weak.position.y-den.y)*armed.headingX);
      if(weak.health!==100||lateral<35)throw Error('real dodge failed '+JSON.stringify({weak,plan,lateral}));
      dodgeReports.push({yaw,lateral,health:weak.health});
    }
    // Repeat the long charge without moving; it should cause exactly 25 damage.
    const plan=chooseDodge(den,(await state()).view);await reset();await place(plan.start.x,plan.start.y,false);
    await waitFor(async()=>{const e=await state();return e?.charge>e.clock&&e;},name+' standing charge');
    const hit=await waitFor(async()=>{const e=await state();return e?.exposedUntil>e.clock+400&&e;},name+' standing charge recoil');
    if(hit.health!==75)throw Error('standing charge damage was '+hit.health);await shot(name+'-standing-recoil');
    const weak=hit;
    const aim=async()=>get(`(()=>{const e=${expr}.find(e=>e.species==='crusher');if(!e)return null;const p=s.layout.relief.project(e.x,e.y,9),cam=s.cameras.main;return {x:(p.x-cam.midPoint.x)*cam.zoom+cam.width/2,y:(p.y-cam.midPoint.y)*cam.zoom+cam.height/2}})()`);
    const fire=async()=>{const cursor=await aim();if(!cursor)return;await mouse('mousePressed',cursor.x,cursor.y,{button:'left',buttons:1,clickCount:1});await mouse('mouseReleased',cursor.x,cursor.y,{button:'left',buttons:0,clickCount:1});};
    const inventory=()=>solo?get('Number(s.prompt.text.match(/Кристаллы\\s+(\\d+)/u)?.[1])'):get('s.bag.crystal');
    const crystals=await inventory();if(!Number.isFinite(crystals))throw Error('missing crystal inventory');
    let double=false,damage=false;
    for(let i=0;i<54;i++){
      let e=await state();if(!e)break;
      if(i>0&&i%3===0){target=await near(80,175);if(target)await place(target.x,target.y);}
      e=await state();const hp=e?.hp??0;if(!hp)break;
      await fire();await wait(455);const after=(await state())?.hp??0;if(hp-after===2)double=true;if(after<hp)damage=true;
    }
    if(await state())throw Error('failed to defeat Crusher through pointer combat');
    const reward=await waitFor(async()=>(await inventory())===crystals+10,name+' reward');await shot(name+'-felled');
    const peerAgrees=solo||await waitFor(()=>peer.state?.caveLevels?.get('3')&&!readCaveActivity(peer.state.toJSON(),3).enemies.some(e=>e.id===boss.id)&&peer.state.bags.get(peer.sessionId).crystal===0,name+' peer sees defeat');
    const gl=await get('s.game.renderer.gl?.getError()');
    const r={name,boss,den,angles,dodgeReports,standingDamage:100-hit.health,weakpoint:!!weak,double,damage,reward,peerAgrees,gl,errors:[...errors],valid:new Set(angles).size===4&&dodgeReports.length===4&&hit.health===75&&double&&damage&&reward&&peerAgrees&&!gl&&!errors.length};result.push(r);console.log(JSON.stringify(r));
    if(peer)await peer.leave();if(room)await get("(async()=>{await s.session.close();return true})()");
  }
}finally{socket?.close();browser.kill();server.close();
  // Only our exact mkdtemp child may be removed; never touch a regular Chrome profile.
  if(dirname(resolve(profile))===resolve(tmpdir())&&basename(profile).startsWith('ashfall-dot-smoke-')){
    try{if(browser.exitCode===null&&browser.signalCode===null)await Promise.race([new Promise(r=>browser.once('exit',r)),wait(2000)]);await rm(profile,{recursive:true,force:true,maxRetries:6,retryDelay:200});}catch(error){console.warn('Temporary test browser profile cleanup failed:',error.code);}
  }
await writeFile(join(out,'depth-boss-smoke.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));await gameServer.gracefullyShutdown(false);}
if(!result.length||result.some(r=>!r.valid))process.exitCode=1;
