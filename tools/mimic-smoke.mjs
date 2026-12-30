// Temporary real-browser regression: naturally activate the basalt colony in a
// seeded world, isolate unrelated creatures only in this test's room, and use
// ordinary movement/rotation to dodge the actual locked mimic strike. Direct
// test placement is used for camera close-ups and repeatable combat starts;
// no debug command or server fixture is installed in the production bundle.
import { matchMaker } from '@colyseus/core';
import {createServer as createGameServer} from '../server/server.js';
import {Client} from '@colyseus/sdk';
import {PROTOCOL_VERSION} from '../shared/protocol/index.js';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep,dirname,basename} from 'node:path';
import {spawn} from 'node:child_process';
const root=resolve(process.argv[2]??'dist'), out=resolve(process.argv[3]??'.dot-reports/mimic-smoke');
await mkdir(out,{recursive:true});
const profile=await mkdtemp(join(tmpdir(),'ashfall-dot-smoke-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.json':'application/json'};
const {server:gameServer,transport}=createGameServer({gracefullyShutdown:false});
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
const browser=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--no-first-run','--no-default-browser-check','--disable-extensions','--disable-background-networking','--enable-unsafe-swiftshader','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{windowsHide:true,stdio:'ignore'});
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
  const {createTerrain,withTerrain,terrainLineClear,surfaceDirection}=await import('../shared/simulation/terrain.js');
  const {canStand,moveActor}=await import('../shared/simulation/world.js');
  const {withYaw}=await import('../shared/simulation/projection.js');
  const {surfaceProfile}=await import('../shared/simulation/surface-ecology.js');
  const mimicProfile=surfaceProfile('mimic');
  const seed=54,terrain=createTerrain(seed),site=terrain.frontier.sites.find(s=>s.kind==='basalt');
  const directions=[['d',1,0],['s',0,1],['a',-1,0],['w',0,-1],['ds',1,1],['dw',1,-1],['as',-1,1],['aw',-1,-1]];
  const dtDistance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const metrics=(enemy,player,aim=enemy)=>{
    const dx=player.x-enemy.x,dy=player.y-enemy.y,d=Math.hypot(dx,dy);
    return {distance:d,dot:d?(dx*aim.aimX+dy*aim.aimY)/d:0};
  };
  const key=async(type,k)=>call('Input.dispatchKeyEvent',{type,key:k,code:'Key'+k.toUpperCase(),windowsVirtualKeyCode:k.toUpperCase().charCodeAt(0)});
  const tap=async(k)=>{await key('keyDown',k);await wait(60);await key('keyUp',k);};
  const run=async(ks,ms)=>{for(const k of ks)await key('keyDown',k);await wait(ms);for(const k of ks)await key('keyUp',k);};
  async function until(fn,label,timeout=6000,poll=25){
    const start=Date.now();while(Date.now()-start<timeout){const result=await fn();if(result)return result;await wait(poll);}
    throw Error('Timed out: '+label);
  }
  // Use real terrain/collision and the same projection derivative as the
  // game to choose a legal tangential dodge. End *inside* attack reach with
  // substantial angular margin, rather than merely sprinting out of range.
  function dodgePlan(enemy,yaw,props){
    return withTerrain(terrain,()=>withYaw(yaw,()=>{
      const candidates=[],radius=mimicProfile.reach,nearby=props.filter(p=>Math.hypot(p.x+p.w/2-enemy.x,p.y+p.h/2-enemy.y)<220+Math.max(p.w,p.h));
      const legal=(x,y)=>canStand(x,y,nearby,12);
      for(let i=0;i<32;i++){
        const angle=i*Math.PI/16,aimX=Math.cos(angle),aimY=Math.sin(angle),aim={aimX,aimY};
        for(const startRadius of [40,44,48]){
          const start={x:enemy.x+aimX*startRadius,y:enemy.y+aimY*startRadius};
          if(!legal(start.x,start.y)||!terrainLineClear(enemy,start,9,9))continue;
          for(const [ks,x,y] of directions)for(const ms of [190,215,240,265]){
            const p={...start},n=Math.hypot(x,y);let legalPath=true,closest=Infinity;
            for(let elapsed=0;elapsed<ms;elapsed+=20){
              const d=surfaceDirection(p.x,p.y,x/n,y/n),step=Math.min(20,ms-elapsed);
              const before={...p};moveActor(p,d,step,legal);
              if(dtDistance(before,p)<.15){legalPath=false;break;}
              closest=Math.min(closest,dtDistance(enemy,p));
            }
            const m=metrics(enemy,p,aim);
            if(!legalPath||closest<22||m.distance<38||m.distance>radius-8||m.dot>mimicProfile.arc-.18)continue;
            const score=Math.abs(m.dot+.05)*1.6+Math.abs(m.distance-57)*.025+ms*.0004;
            candidates.push({start,ks,ms,end:p,expected:m,score});
          }
        }
      }
      candidates.sort((a,b)=>a.score-b.score);return candidates[0]??null;
    }));
  }
  const isSurface=()=>get('!!s.surfaceCamera&&!!s.cameraAnchor&&(!s.zone||s.zone==="surface")');
  async function runMode(name){
    let room=null,connected=null,peer=null;
    const solo=name==='solo';errors.length=0;
    const suffix=solo?'':'&coop=online';
    await call('Page.navigate',{url:'about:blank'});
    await call('Storage.clearDataForOrigin',{origin:base,storageTypes:'local_storage'});
    await call('Page.navigate',{url:base+'/?seed='+seed+suffix});
    await waitFor(isSurface,name+' ready');
    if(!solo){
      connected=await waitFor(()=>get("s.connectionStatus==='connected'&&s.session.roomId&&{room:s.session.roomId,id:s.session.playerId}"),name+' connect');
      room=matchMaker.getLocalRoomById(connected.room);
      peer=await new Client(endpoint).joinById(connected.room,{version:PROTOCOL_VERSION});
      await waitFor(()=>peer.state?.players?.get(peer.sessionId)?.zone==='surface',name+' second client');
    }
    let mimicId;
    const place=async(x,y,settle=0)=>{
      if(room){const player=room.match.players.get(connected.id);Object.assign(player,{x,y,input:{x:0,y:0},moving:false});player.moveQueue.length=0;}
      else await get("(()=>{s.position={x:"+x+",y:"+y+"};return true})()");
      await until(async()=>{const p=await get('(s.motion?.position??s.position)');return p&&Math.hypot(p.x-x,p.y-y)<2;},name+' placement',8000,35);
      if(settle)await wait(settle);
    };
    const props=async()=>get('s.props.map(({x,y,w,h,kind})=>({x,y,w,h,kind}))');
    const enemyExpr=()=>solo?'s.enemies.find(e=>e.id==='+JSON.stringify(mimicId)+')':'s.snapshot.enemies['+JSON.stringify(mimicId)+']';
    const state=()=>get(`(()=>{const e=${enemyExpr()},p=s.motion?.position??s.position,v=${solo?'e?.view':'s.enemyViews.get('+JSON.stringify(mimicId)+')'};if(!e)return null;return {e:{id:${JSON.stringify(mimicId)},kind:e.kind,x:e.x,y:e.y,homeX:e.homeX,homeY:e.homeY,health:e.health,moving:e.moving,dx:e.dx,dy:e.dy,aimX:e.aimX,aimY:e.aimY,attackAt:e.attackAt,windupStart:e.windupStart,windupUntil:e.windupUntil,lastAttackAt:e.lastAttackAt},p:{x:p.x,y:p.y,health:s.health},yaw:s.viewAngle??-30,clock:${solo?'s.time.now':'s.snapshot.time'},renderClock:${solo?'s.time.now':'s.renderPair?.time??s.snapshot.time'},view:!!(v?.visible&&v.surfacePose)}})()`);
    const serverState=async()=>{
      if(!room)return state();
      const e=room.match.enemies.find(e=>e.id===mimicId),p=room.match.players.get(connected.id);
      return {e:{...e},p:{x:p.x,y:p.y,health:p.health},clock:room.match.time};
    };
    const restPosition=async(e,allProps)=>withTerrain(terrain,()=>{
      for(const r of [190,210,230,260])for(let i=0;i<24;i++){
        const a=i*Math.PI/12,x=e.x+Math.cos(a)*r,y=e.y+Math.sin(a)*r;
        if(canStand(x,y,allProps,14))return {x,y};
      }
      return null;
    });
    try{
      // Actual world-generated basalt colony, no synthetic mimic object.
      const allProps=await props(),initial=withTerrain(terrain,()=>{
        for(let i=0;i<24;i++){const a=i*Math.PI/12,x=site.x+Math.cos(a)*230,y=site.y+Math.sin(a)*230;if(canStand(x,y,allProps,14))return {x,y};}
      });
      if(!initial)throw Error('basalt site has no open approach');await place(initial.x,initial.y,700);
      const native=await waitFor(()=>get((solo?'s.enemies':'Object.entries(s.snapshot.enemies).map(([id,e])=>({...e,id}))')+'.filter(e=>e.kind==="mimic"&&e.id.startsWith('+JSON.stringify(site.id+':')+')).map(e=>({id:e.id,x:e.x,y:e.y,kind:e.kind}))[0]'),name+' native basalt mimic');
      mimicId=native.id;
      await until(async()=>{const v=await state();return v?.view&&v;},name+' visible basalt mimic');
      await shot(name+'-natural-colony');
      // Keep the naturally born mimic and its exact AI/terrain. Remove only
      // unrelated enemies from this disposable test, so their hits cannot be
      // confused with the directional cone under test.
      if(room)room.match.enemies=room.match.enemies.filter(e=>e.id===mimicId);
      else await get(`(()=>{for(const e of s.enemies)if(e.id!==${JSON.stringify(mimicId)})e.view?.destroy();s.enemies=s.enemies.filter(e=>e.id===${JSON.stringify(mimicId)});return true})()`);
      const turns=[];
      async function settleRest(){
        let current=await state(),rest=await restPosition(current.e,allProps);if(!rest)throw Error('no legal dormant point');
        await place(rest.x,rest.y,400);
        await until(async()=>{const st=await state();return st&&!st.e.windupUntil&&st.clock>(st.e.attackAt??0)+100&&st.renderClock>(st.e.lastAttackAt??0)+300&&st.view&&st;},name+' ready dormant',7000,35);
      }
      async function arm(start){
        const previous=await serverState();await place(start.x,start.y,0);
        return await until(async()=>{const st=await state();return st?.e.windupUntil>st.e.windupStart&&st.e.windupStart>=previous.clock-50&&st.renderClock>=st.e.windupStart+260&&st.e.windupUntil-st.renderClock>400?st:null;},name+' locked windup',5000,20);
      }
      async function release(deadline,previous){
        const source=await until(async()=>{const st=await serverState();return st?.e.lastAttackAt>previous&&st.e.lastAttackAt>=deadline?st:null;},name+' actual lash',3500,20);
        const rendered=await until(async()=>{const st=await state();return st?.e.lastAttackAt===source.e.lastAttackAt&&st.renderClock>=source.e.lastAttackAt&&st.renderClock-source.e.lastAttackAt<185&&st.view?st:null;},name+' visible lash frame',1200,12);
        if(!solo)await until(()=>peer.state?.enemies?.get(mimicId)?.lastAttackAt===source.e.lastAttackAt,name+' second client sees lash',2000,25);
        return {source,rendered};
      }
      for(let i=0;i<4;i++){
        await settleRest();
        if(i){await tap('e');await until(async()=>Math.abs((await state()).yaw-(-30+90*i))<.001,name+' Q/E yaw '+i,2500,35);await wait(250);}
        const idleA=await serverState();await wait(400);const idleB=await serverState();
        if(dtDistance(idleA.e,idleB.e)>.02||idleB.e.moving||idleB.e.windupUntil)throw Error('mimic did not stay dormant');
        await shot(name+'-yaw'+i+'-dormant');
        let plan=dodgePlan(idleB.e,-30+90*i,allProps);if(!plan)throw Error('no angular sidestep plan at yaw '+i);
        const warning=await arm(plan.start),beforeDodge=await serverState(),aim={aimX:warning.e.aimX,aimY:warning.e.aimY};
        if(warning.e.windupUntil-warning.e.windupStart!==mimicProfile.windup)throw Error('wrong warning length');
        await shot(name+'-yaw'+i+'-charge');
        await run(plan.ks,plan.ms);
        const missed=await release(warning.e.windupUntil,beforeDodge.e.lastAttackAt);
        const dodged=metrics(missed.source.e,missed.source.p,aim);
        await shot(name+'-yaw'+i+'-dodged-strike');
        if(missed.source.p.health!==beforeDodge.p.health)throw Error('dodge took damage: '+JSON.stringify({name,i,dodged,plan,warning:aim,source:missed.source}));
        if(dodged.distance>=mimicProfile.reach||dodged.dot>=mimicProfile.arc-.025)throw Error('dodged only by leaving range or invalid angular margin: '+JSON.stringify({dodged,plan}));
        if(Math.hypot(missed.source.e.aimX-aim.aimX,missed.source.e.aimY-aim.aimY)>.001)throw Error('strike retargeted after warning');
        await settleRest();
        plan=dodgePlan((await serverState()).e,-30+90*i,allProps);if(!plan)throw Error('standing hit start unavailable');
        const armed=await arm(plan.start),beforeHit=await serverState();
        const hit=await release(armed.e.windupUntil,beforeHit.e.lastAttackAt);
        await shot(name+'-yaw'+i+'-standing-strike');
        if(beforeHit.p.health-hit.source.p.health!==mimicProfile.damage)throw Error('standing cone hit had wrong damage '+JSON.stringify({name,i,before:beforeHit.p.health,after:hit.source.p.health}));
        if(peer&&peer.state.players.get(peer.sessionId).health!==100)throw Error('unrelated peer damaged by mimic');
        const row={yaw:-30+90*i,idleDisplacement:dtDistance(idleA.e,idleB.e),duration:warning.e.windupUntil-warning.e.windupStart,dodge:{...dodged,damage:0,expected:plan.expected},hit:{damage:beforeHit.p.health-hit.source.p.health,health:hit.source.p.health},locked: true,visible:missed.rendered.view&&hit.rendered.view};
        turns.push(row);console.log(JSON.stringify({name,...row}));
      }
      const gl=await get('s.game.renderer.gl?.getError()??0');
      const report={name,seed,site:site.id,mimicId,nativeSpawn:true,turns,peer:!!peer,gl,errors:[...errors],valid:turns.length===4&&!gl&&errors.length===0};result.push(report);console.log(JSON.stringify(report));
      if(peer){await peer.leave();peer=null;}
      if(room)await get('(async()=>{await s.session.close();return true})()');
    }catch(error){console.log(name,error.message,errors);throw error;}
    finally{if(peer)await peer.leave().catch(()=>{});}
  }
  const scenarios=['solo','online'].filter(n=>!process.env.MIMIC_MODE||n===process.env.MIMIC_MODE);
  for(const name of scenarios)await runMode(name);
}finally{socket?.close();browser.kill();server.close();
  // Only our exact mkdtemp child may be removed; never touch a regular Chrome profile.
  if(dirname(resolve(profile))===resolve(tmpdir())&&basename(profile).startsWith('ashfall-dot-smoke-')){
    try{if(browser.exitCode===null&&browser.signalCode===null)await Promise.race([new Promise(r=>browser.once('exit',r)),wait(2000)]);await rm(profile,{recursive:true,force:true,maxRetries:6,retryDelay:200});}catch(error){console.warn('Temporary test browser profile cleanup failed:',error.code);}
  }
await writeFile(join(out,'mimic-smoke.json'),JSON.stringify(result,null,2));await gameServer.gracefullyShutdown(false);}
if(result.length!==(process.env.MIMIC_MODE?1:2)||result.some(r=>!r.valid))process.exitCode=1;
