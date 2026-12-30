// Optional real-browser smoke for cave fauna. Runs a temporary HTTP server and
// a real separate Colyseus room. Uses dev cave preview and test-only placement
// for close-up checks, then normal orbit keys and complete pointer combat. Does not
// install any debug command or modify game saves; not a full expedition test.
import { matchMaker } from '@colyseus/core';
import {Client} from '@colyseus/sdk';
import {PROTOCOL_VERSION,readSnapshot} from '../shared/protocol/index.js';
import {createServer as createGameServer} from '../server/server.js';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
const root=resolve('dist'), out=resolve(process.argv[2]??'.dot-reports/cave-fauna-smoke');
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
  const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(new Error('CDP timeout '+method));},15000).unref();});
  const evaluate=async(expression)=>(await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})).result.value;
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
  for(const name of ['solo','coop-online']){
    errors.length=0;let room=null,connected=null,peer=null;const solo=name==='solo';
    const enemyExpr=solo?'s.enemies':'s.snapshot.cave.enemies',clockExpr=solo?'s.time.now':'s.snapshot.time';
    console.log('starting',name);
    try{
      await call('Page.navigate',{url:base+(solo?'/?seed=8237&spawn=cave':'/?coop=online&seed=8237&spawn=cave')});
      await waitFor(isCave,name+' cave');await waitFor(()=>get('!!(s.caveVfx?.exit&&s.cameraAnchor)'),name+' effects');
      if(!solo){
        connected=await waitFor(()=>get("s.connectionStatus==='connected'&&s.session.roomId&&{room:s.session.roomId,id:s.session.playerId}"),name+' connect');
        room=matchMaker.getLocalRoomById(connected.room);
        peer=await new Client(endpoint).joinById(connected.room,{version:PROTOCOL_VERSION});
        await waitFor(()=>peer.state?.players?.get(peer.sessionId)?.zone==='surface',name+' second surface peer');
      }
      const species=await get(enemyExpr+'.map(e=>e.species)');
      const den=await get('s.wardenSite?.home');if(!den||new Set(species).size<5)throw new Error('incomplete fauna '+JSON.stringify(species));
      const place=async(x,y,protect=true)=>{
        if(room){const player=room.match.players.get(connected.id);Object.assign(player,{x,y,health:100,flashUntil:protect?room.match.time+30000:0});player.input={x:0,y:0};player.moveQueue.length=0;}
        else await get("(()=>{s.position={x:"+x+",y:"+y+"};s.health=100;s.hurtUntil="+(protect?'s.time.now+30000':'0')+";return true})()");
        await waitFor(()=>get("Math.hypot(s.position.x-"+x+",s.position.y-"+y+")<.3"),name+' placement');await wait(400);
      };
      const nearby=async(kind,from,to)=>get("(()=>{const e="+enemyExpr+".find(e=>e.species==="+JSON.stringify(kind)+");if(!e)return null;for(let r="+from+";r<="+to+";r+=10)for(let i=0;i<24;i++){const a=i*Math.PI/12,x=e.x+Math.cos(a)*r,y=e.y+Math.sin(a)*r;if(!s.layout.open(x,y,13))continue;if((s.veins??[]).some(v=>Math.hypot(x-v.center.x,y-v.center.y)<34))continue;let ok=true;for(let t=.05;t<=1;t+=.05)if(!s.layout.open(e.x+(x-e.x)*t,e.y+(y-e.y)*t,4))ok=false;if(ok)return {x,y}}return null})()");
      const states={};
      for(const [kind,r1,r2,field] of [['runner',64,92,'charge'],['spitter',125,190,'windup'],['skitter',50,78,'charge'],['bell',42,65,'pulseAt'],['warden',58,88,'pulseAt']]){
        const target=await nearby(kind,r1,r2);if(!target)throw new Error('no readable approach '+kind);
        await place(target.x,target.y,true);
        const armed=await waitFor(()=>get('('+enemyExpr+'.find(e=>e.species==='+JSON.stringify(kind)+')?.'+field+'??0)>'+clockExpr),name+' '+kind+' warning',140);
        states[kind]=Boolean(armed);await shot(name+'-'+kind+'-warning');
      }
      // Actual camera input: the Warden and its world-space warning must
      // remain visible and error-free at each of the four views.
      for(let i=0;i<4;i++){await shot(name+'-warden-angle-'+i);await key('e');await wait(750);}
      // Long-range fan and a normal pointer shot from a clear position.
      const far=await nearby('warden',140,185);if(!far)throw Error('no clear ranged approach');await place(far.x,far.y,true);
      const fan=await waitFor(()=>get('('+enemyExpr+'.find(e=>e.species==="warden")?.fanCount??0)>=3&&('+enemyExpr+'.find(e=>e.species==="warden")?.windup??0)>'+clockExpr),name+' Warden fan',150);
      await shot(name+'-warden-fan-warning');
      const projectiles=solo?'s.spores':'s.snapshot.cave.spores';
      const volley=await waitFor(()=>get("(()=>{const e="+enemyExpr+".find(e=>e.species==='warden');return "+projectiles+".filter(p=>p.id.startsWith(e.id+':')).length>=2})()"),name+' Warden fan release',140);
      await shot(name+'-warden-fan-flight');
      const hpBefore=await get(enemyExpr+'.find(e=>e.species==="warden").hp');
      const inventory=async()=>solo?Number((await get('s.prompt.text'))?.match(/Кристаллы\s+(\d+)/u)?.[1]):await get('s.bag.crystal');
      const crystalsBefore=await inventory();if(!Number.isFinite(crystalsBefore))throw Error('crystal HUD unavailable');
      const aim=async()=>get("(()=>{const e="+enemyExpr+".find(e=>e.species==='warden');if(!e)return null;const p=s.layout.relief.project(e.x,e.y,9),cam=s.cameras.main;return {x:(p.x-cam.midPoint.x)*cam.zoom+cam.width/2,y:(p.y-cam.midPoint.y)*cam.zoom+cam.height/2}})()");
      let hit=false,killed=false,misses=0,lastCursor;
      for(let retry=0;retry<hpBefore+18&&!killed;retry++){
        const before=await get(enemyExpr+'.find(e=>e.species==="warden")?.hp??0');if(!before){killed=true;break;}
        const cursor=await aim();if(!cursor)break;lastCursor=cursor;
        await mouse('mousePressed',cursor.x,cursor.y,{button:'left',buttons:1,clickCount:1});
        await mouse('mouseReleased',cursor.x,cursor.y,{button:'left',buttons:0,clickCount:1});
        await wait(480);
        const after=await get(enemyExpr+'.find(e=>e.species==="warden")?.hp??0');
        if(after<before){hit=true;misses=0;}else misses++;
        if(!after){killed=true;await shot(name+'-warden-felled');}
        else if(misses>=4){
          // Rarely the Warden patrols behind a rock during the visual smoke.
          // Restore a legal line of sight; never change the creature's HP.
          const clear=await nearby('warden',130,180);if(!clear)throw Error('lost line of sight');await place(clear.x,clear.y,true);misses=0;
        }
      }
      if(!hit||!killed)throw Error('normal pointer combat failed to defeat Warden');
      const reward=await waitFor(async()=>((await inventory())===crystalsBefore+4),name+' Warden reward');
      if(lastCursor){await mouse('mousePressed',lastCursor.x,lastCursor.y,{button:'left',buttons:1,clickCount:1});await mouse('mouseReleased',lastCursor.x,lastCursor.y,{button:'left',buttons:0,clickCount:1});await wait(650);}
      if(await inventory()!==crystalsBefore+4)throw Error('duplicate defeat reward');
      let persisted=true,peerAgrees=true;
      if(peer){
        peerAgrees=await waitFor(()=>peer.state?.cave&&!readSnapshot(peer.state.toJSON(),peer.sessionId).cave.enemies.some(e=>e.species==='warden')&&peer.state.bags.get(peer.sessionId).crystal===0,name+' peer sees defeat and no duplicated reward');
      }else if(solo){
        await call('Page.navigate',{url:base+'/?seed=8237&spawn=cave'});await waitFor(isCave,name+' saved cave');await waitFor(()=>get('!!(s.caveVfx?.exit&&s.cameraAnchor)'),name+' saved effects');
        persisted=await waitFor(async()=>!(await get(enemyExpr+'.some(e=>e.species==="warden")'))&&(await inventory())===crystalsBefore+4,name+' saved Warden defeat');
      }
      const gl=await get('s.game.renderer.gl?.getError()');
      result.push({name,species,den,states,fan,volley,hit,killed,reward,persisted,peerAgrees,gl,errors:[...errors],valid:Object.values(states).every(Boolean)&&fan&&volley&&hit&&killed&&reward&&persisted&&peerAgrees&&!gl&&errors.length===0});console.log(JSON.stringify(result.at(-1)));
      if(peer)await peer.leave();
      if(room){await get("(async()=>{await s.session.close();return true})()");await wait(120);}
    }catch(e){if(peer)await peer.leave().catch(()=>{});console.log(name,e.message,errors);throw e;}
  }
  // Local co-op starts the same authoritative shared simulation. Confirm the
  // complete fauna arrives and renders through the actual local client entry.
  errors.length=0;await call('Page.navigate',{url:base+'/?coop=local&seed=8237&spawn=cave'});
  await waitFor(isCave,'local cave');await waitFor(()=>get('!!(s.caveVfx?.exit&&s.cameraAnchor)'),'local effects');
  const localSpecies=await get('s.snapshot.cave.enemies.map(e=>e.species)'),localGL=await get('s.game.renderer.gl?.getError()');
  result.push({name:'coop-local',species:localSpecies,gl:localGL,errors:[...errors],valid:new Set(localSpecies).size===5&&!localGL&&errors.length===0});
  await shot('coop-local-entry');console.log(JSON.stringify(result.at(-1)));
}finally{socket?.close();browser.kill();server.close();await writeFile(join(out,'cave-fauna-smoke.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));await gameServer.gracefullyShutdown(false);}
if(result.length!==3||result.some(r=>!r.valid))process.exitCode=1;
