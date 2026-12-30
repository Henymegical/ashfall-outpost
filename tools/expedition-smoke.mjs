import {terrainHeight} from '../shared/simulation/terrain.js';
import { matchMaker } from '@colyseus/core';
import {createServer as createGameServer} from '../server/server.js';
import {Client} from '@colyseus/sdk';
import {ROOM_NAME,PROTOCOL_VERSION,COMMAND_MESSAGE} from '../shared/protocol/index.js';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,stat,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep,dirname,basename} from 'node:path';
import {spawn} from 'node:child_process';
const root=resolve(process.argv[2]??'dist'), out=resolve(process.argv[3]??'.dot-reports/playable-expedition');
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
      const clean='if(new URLSearchParams(location.search).has("qaFresh")){localStorage.clear();const u=new URL(location.href);u.searchParams.delete("qaFresh");history.replaceState(null,"",u)}\n';
      data=Buffer.from(clean+data.toString('utf8').replaceAll(':2567',':'+gamePort).replace(/new ([\w$]+)\.Game\(\{type:\1\.AUTO,parent:"game"/,'window.__ashTestGame=new $1.Game({type:$1.AUTO,parent:"game"'));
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
  let id=0; const pending=new Map(), errors=[], log=[];
  socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);}else if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error'){errors.push(m.params.args.map(a=>a.value??a.description).join(' '));}});
  const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(new Error('CDP timeout '+method));},60000).unref();});
  const evaluate=async(expression)=>{const a=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(a.exceptionDetails)throw Error(a.exceptionDetails.exception?.description??a.exceptionDetails.text);return a.result.value;};
  await call('Page.enable');await call('Runtime.enable');
  await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
  const waitFor=async(fn,label,max=120)=>{for(let i=0;i<max;i++){const value=await fn();if(value)return value;await wait(150);}throw new Error('Timed out: '+label);};
  const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0];if(!s?.position)return null;return "+expression+"})()");
  const shot=async(name)=>{const data=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(join(out,name+'.png'),Buffer.from(data.data,'base64'));};
  const {createTerrain,withTerrain,projectSurface,surfaceDirection}=await import('../shared/simulation/terrain.js');
  const {canStand,WIDTH,HEIGHT}=await import('../shared/simulation/world.js');
  const {surveyCave}=await import('../shared/simulation/cave-layout.js');
  const {caveCanStand}=await import('../shared/simulation/cave.js');
  const {caveDirection}=await import('../shared/simulation/cave-relief.js');
  const {sampleSite}=await import('../shared/simulation/expedition.js');
  const {shaftSite}=await import('../shared/simulation/cave-sector.js');
  const deep=process.env.EXPEDITION_DEEP==='1';let lastMedgel=0,lastCombat=0,prepared=false;
  const {withYaw}=await import('../shared/simulation/projection.js');
  const key=async(type,k)=>call('Input.dispatchKeyEvent',{type,key:k,code:/^\d$/.test(k)?'Digit'+k:k==='Escape'?'Escape':'Key'+k.toUpperCase(),windowsVirtualKeyCode:k==='Escape'?27:k.toUpperCase().charCodeAt(0)});
  const tap=async(k)=>{await key('keyDown',k);await wait(80);await key('keyUp',k);await wait(200);};
  const position=()=>get('({x:(s.motion?.position??s.position).x,y:(s.motion?.position??s.position).y,health:s.health,zone:s.zone??(s.layout?"cave":"surface"),yaw:s.viewAngle??-30,sector:s.layout?.sector??1})');
  const stage=()=>get('(s.snapshot?.cave?.expedition??s.expedition?.sample)?.stage');
  const bag=()=>evaluate(`Object.fromEntries([...document.querySelectorAll('[data-bag]')].map(e=>[e.dataset.bag,Number(e.textContent)]))`);
  const stock=kind=>get('s.stock['+JSON.stringify(kind)+']');
  const propsNow=()=>get('s.props.map(({x,y,w,h,kind})=>({x,y,w,h,kind}))');
  const mouse=async(type,x,y,extra={})=>call('Input.dispatchMouseEvent',{type,x,y,...extra});
  const click=async selector=>{const p=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e||e.disabled||e.hidden)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return r.width&&r.height?{x:r.x+r.width/2,y:r.y+r.height/2}:null})()`);if(!p)throw Error('Missing/disabled: '+selector);await mouse('mouseMoved',p.x,p.y);await mouse('mousePressed',p.x,p.y,{button:'left',clickCount:1});await mouse('mouseReleased',p.x,p.y,{button:'left',clickCount:1});await wait(100);};
  const close=()=>tap('Escape');
  const inspect=async kind=>{
    const opened=()=>get('s.openUnit?.kind==='+JSON.stringify(kind));
    for(let view=0;view<4;view++){
     await wait(120);
     const points=await get(`(()=>{const u=s.units.find(p=>p.kind===${JSON.stringify(kind)});if(!u)return [];const cam=s.cameras.main,a=cam.getWorldPoint(0,0),b=cam.getWorldPoint(1,1),points=[];const add=(x,y)=>points.push({x:(x-a.x)/(b.x-a.x),y:(y-a.y)/(b.y-a.y)});for(const y of [0,-5,-9,-18,-28,-36,-46])for(const x of [0,-4,4,-10,10])add(u.view.x+x,u.view.y+y);const r=u.view.getBounds?.();if(r)for(let y=r.top+4;y<r.bottom;y+=8)for(let x=r.left+4;x<r.right;x+=8)add(x,y);return points})()`);
     for(const p of points){if(p.x<0||p.y<0||p.x>1280||p.y>800)continue;await mouse('mouseMoved',p.x,p.y);if(await get('s.targetUnit()?.kind==='+JSON.stringify(kind))){await mouse('mousePressed',p.x,p.y,{button:'right',clickCount:1});await mouse('mouseReleased',p.x,p.y,{button:'right',clickCount:1});try{await waitFor(opened,kind+' inspect',12);return;}catch{break;}}}
     // A front-facing structure may occlude the crate in one yaw. Actual T
     // opens the nearest building, or rotate normally to see the other face.
     if(await get('!!s.openUnit'))await close();await mouse('mouseMoved',20,760);await tap('t');
     if(await opened())return;if(await get('!!s.openUnit'))await close();
     if(view<3){const yaw=(await position()).yaw;await tap('e');await waitFor(async()=>Math.abs((await position()).yaw-yaw-90)<.5,'orbit for inspection',40);}
    }
    await shot('inspect-failed-'+kind);throw Error('Cannot inspect '+kind+' '+JSON.stringify(await position()));
  };
  const place=async(kind,digit,wanted)=>{await tap(String(digit));await waitFor(()=>get('s.building==='+JSON.stringify(kind)),kind+' ghost');const before=await get('s.units.filter(p=>p.kind==='+JSON.stringify(kind)+').length');const point=await get(`(()=>{const target=${JSON.stringify(wanted)},near=[];for(let y=120;y<690;y+=8)for(let x=180;x<1120;x+=8){const cell=s.getCell({x,y});if(!cell||s.placementError(cell))continue;const d=target?Math.hypot(cell.x-target.x,cell.y-target.y):Math.hypot(s.position.x-cell.x-s.ghost.w/2,s.position.y-cell.y-s.ghost.h/2);if(target&&d>0)continue;near.push({x,y,d,cell});if(target&&d===0)return near[0];}return near.sort((a,b)=>a.d-b.d)[0]??null})()`);if(!point)throw Error('No valid screen cell for '+kind+' '+JSON.stringify(wanted));await mouse('mouseMoved',point.x,point.y);await mouse('mousePressed',point.x,point.y,{button:'left',clickCount:1});await mouse('mouseReleased',point.x,point.y,{button:'left',clickCount:1});await waitFor(()=>get('s.units.filter(p=>p.kind==='+JSON.stringify(kind)+').length==='+String(before+1)),kind+' build');if(kind==='belt')await close();};
  async function craft(kind){const before=await stock(kind);await tap('i');await click('[data-tab=craft]');await click('[data-filter=all]');await click('[data-recipe='+kind+']');await click('#craft');await waitFor(async()=>await stock(kind)>before,kind+' crafted');await close();}
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const clear=(a,b,ok)=>{const n=Math.max(1,Math.ceil(dist(a,b)/5));for(let i=1;i<=n;i++)if(!ok(a.x+(b.x-a.x)*i/n,a.y+(b.y-a.y)*i/n))return false;return true;};
  function path(start,goal,range,ok,w,h,step=18){
    const nx=Math.ceil(w/step),ny=Math.ceil(h/step),nodes=[],seen=new Set();
    const toPoint=(i,j)=>({x:(i+.5)*step,y:(j+.5)*step});
    let first=null;
    for(let i=Math.max(0,Math.floor((start.x-33)/step));i<Math.min(nx,Math.ceil((start.x+33)/step));i++)for(let j=Math.max(0,Math.floor((start.y-33)/step));j<Math.min(ny,Math.ceil((start.y+33)/step));j++){
      const p=toPoint(i,j);if(dist(p,start)<33&&ok(p.x,p.y)&&clear(start,p,ok)&&(!first||dist(p,start)<dist(first,start)))first={...p,i,j,prev:null};
    }
    if(!first){throw Error('no grid near player '+JSON.stringify(start));}
    nodes.push(first);seen.add(first.i+','+first.j);
    let goalNode=null;
    for(let n=0;n<nodes.length;n++){
      const p=nodes[n];if(dist(p,goal)<=range){goalNode=p;break;}
      for(const [di,dj] of [[1,0],[0,1],[-1,0],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
        const i=p.i+di,j=p.j+dj,k=i+','+j;if(i<0||j<0||i>=nx||j>=ny||seen.has(k))continue;
        const q=toPoint(i,j);if(!ok(q.x,q.y)||!clear(p,q,ok))continue;
        seen.add(k);nodes.push({...q,i,j,prev:p});
      }
    }
    if(!goalNode)throw Error('no path to '+JSON.stringify(goal)+' from '+JSON.stringify(start));
    const raw=[];for(let p=goalNode;p;p=p.prev)raw.unshift(p);
    const out=[];let current=start,i=0;
    while(i<raw.length){let j=i;while(j+1<raw.length&&clear(current,raw[j+1],ok))j++;out.push(raw[j]);current=raw[j];i=j+1;}
    return out;
  }
  const fightNearby=async()=>{
    const cursor=await get(`(()=>{const e=(s.snapshot?.cave.enemies??s.enemies).filter(e=>e.species!=='warden'&&e.species!=='crusher'&&Math.hypot(e.x-s.position.x,e.y-s.position.y)<220).sort((a,b)=>Math.hypot(a.x-s.position.x,a.y-s.position.y)-Math.hypot(b.x-s.position.x,b.y-s.position.y)).find(e=>{const d=Math.hypot(e.x-s.position.x,e.y-s.position.y),n=Math.max(1,Math.ceil(d/12));for(let i=1;i<=n;i++)if(!s.layout.open(s.position.x+(e.x-s.position.x)*i/n,s.position.y+(e.y-s.position.y)*i/n,3))return false;return true;});if(!e)return null;const p=s.layout.relief.project(e.x,e.y,9),cam=s.cameras.main;return {x:(p.x-cam.midPoint.x)*cam.zoom+cam.width/2,y:(p.y-cam.midPoint.y)*cam.zoom+cam.height/2}})()`);
    if(!cursor||cursor.x<0||cursor.x>1280||cursor.y<0||cursor.y>800)return false;
    await mouse('mouseMoved',cursor.x,cursor.y);await mouse('mousePressed',cursor.x,cursor.y,{button:'left',buttons:1,clickCount:1});await mouse('mouseReleased',cursor.x,cursor.y,{button:'left',buttons:0,clickCount:1});return true;
  };
  const caveMedgel=()=>get(String.raw`s.bag?.medgel??Number((s.prompt?.text??s.caveText?.text??"").match(/Биогель K:\s*(\d+)/u)?.[1]??0)`);
  async function walk(goal,range,terrain,layout,props){
    let p=await position(),zone=p.zone,veins=layout?await get('(s.snapshot?.cave.veins??s.veins).map(v=>({x:(v.center??v).x,y:(v.center??v).y}))'):[];
    const ok=layout?(x,y)=>caveCanStand(layout,veins,x,y,13):(x,y)=>canStand(x,y,props,13);
    const exact=layout?(x,y)=>caveCanStand(layout,veins,x,y,10):(x,y)=>canStand(x,y,props,10);
    const width=layout?layout.grid[0].length*64:WIDTH,height=layout?layout.grid.length*64:HEIGHT;
    const replan=(start,wide)=>{try{return path(start,goal,range,wide?ok:exact,width,height);}catch{try{return path(start,goal,range,exact,width,height,12);}catch{return path(start,goal,range,exact,width,height,8);}}};
    let route=replan(p,true);
    let cursor=0,lastDist=Infinity,stalls=0;
    for(let iteration=0;iteration<800;iteration++){
      p=await position();if(p.zone!==zone)throw Error('left zone unexpectedly '+JSON.stringify(p));if(dist(p,goal)<=range+4)return p;
      let target=route[Math.min(cursor,route.length-1)];
      if(dist(p,target)<16&&cursor<route.length-1){cursor++;target=route[cursor];}
      const directions=[['d',1,0],['s',0,1],['a',-1,0],['w',0,-1],['ds',1,1],['dw',1,-1],['as',-1,1],['aw',-1,-1]];
      const options=directions.map(([ks,x,y])=>{const n=Math.hypot(x,y);const d=withYaw(p.yaw,()=>layout?caveDirection(layout.relief,p.x,p.y,x/n,y/n):withTerrain(terrain,()=>surfaceDirection(p.x,p.y,x/n,y/n)));
       const dot=(target.x-p.x)*d.x+(target.y-p.y)*d.y;const speed=Math.hypot(d.x,d.y)*245;
       const ms=Math.min(145,Math.max(45,dist(p,target)/speed*1000*.78));
       const end={x:p.x+d.x*245*ms/1000,y:p.y+d.y*245*ms/1000};
       return {ks,ms,score:dist(end,target)+(clear(p,end,exact)?0:10000),dot};}).sort((a,b)=>a.score-b.score);
      let best=options[0];
      if(best.score>=10000||lastDist<=dist(p,target)+.2){stalls++;}else stalls=0;
      if(stalls>6){route=replan(p,false);cursor=0;stalls=0;lastDist=Infinity;continue;}
      lastDist=dist(p,target);
      if(prepared&&zone==='cave'&&p.health<=72&&Date.now()-lastMedgel>3000&&(await caveMedgel())>0){lastMedgel=Date.now();await tap('k');}
      if(zone==='cave'&&p.health<80&&Date.now()-lastCombat>550&&await fightNearby())lastCombat=Date.now();
      for(const k of best.ks)await key('keyDown',k);await wait(best.ms);for(const k of best.ks)await key('keyUp',k);await wait(45);
      if(iteration%40===0)console.log('walk',zone,iteration,Math.round(p.x),Math.round(p.y),'remaining',Math.round(dist(p,goal)),'hp',p.health);
    }
    throw Error('route timeout '+JSON.stringify({p,goal,route:route.length,cursor}));
  }
  async function harvestSurface(kind,count,terrain){
    const resource={rock:'stone',tree:'fiber',crystal:'crystal'}[kind];
    for(let i=0;i<8&&(await bag())[resource]<count;i++){
      const p=await position(),nodes=await get(`s.props.filter(v=>v.kind===${JSON.stringify(kind)}&&v.hp>0).map(v=>({x:v.x,y:v.y,w:v.w,h:v.h,hp:v.hp,kind:v.kind}))`);
      nodes.sort((a,b)=>dist(p,a)-dist(p,b));const v=nodes[0];if(!v)throw Error('no '+kind);const target={x:v.x+v.w/2,y:v.y+v.h/2};
      await walk(target,Math.max(v.w,v.h)/2+36,terrain,null,await propsNow());
      const screen=await get(`(()=>{const v=s.props.find(p=>p.x===${v.x}&&p.y===${v.y}&&p.kind===${JSON.stringify(kind)}),cam=s.cameras.main,a=cam.getWorldPoint(0,0),b=cam.getWorldPoint(1,1);return v?{x:(v.view.x-a.x)/(b.x-a.x),y:(v.view.y-12-a.y)/(b.y-a.y)}:null})()`);
      if(screen)await mouse('mouseMoved',screen.x,screen.y);
      await key('keyDown','f');await wait((v.hp+1)*1150);await key('keyUp','f');await wait(200);
      console.log('harvest',kind,await bag());
    }
    if((await bag())[resource]<count)throw Error('insufficient harvested '+resource);
  }
  async function enterOrExit(expected, retries=4){
    for(let n=0;n<retries;n++){await tap('t');try{await waitFor(async()=>((await position())?.zone===expected),expected+' passage',10);return;}catch{}}
    throw Error('passage did not open: '+expected+' '+JSON.stringify(await position()));
  }
  const seedChoice=Number(process.env.EXPEDITION_SEED??8237)>>>0;
  const scenarios=[['solo',seedChoice,''],['local',seedChoice,'&coop=local'],['online',seedChoice,'&coop=online']].filter(v=>!process.env.EXPEDITION_MODE||process.env.EXPEDITION_MODE===v[0]);
  for(const [name,seed,mode] of scenarios){
   errors.length=0;prepared=false;lastMedgel=0;lastCombat=0;await call('Page.navigate',{url:'about:blank'});await waitFor(()=>evaluate("location.href==='about:blank'"),'blank document');await call('Storage.clearDataForOrigin',{origin:base,storageTypes:'local_storage'});
   await call('Page.navigate',{url:base+'/?seed='+seed+mode+'&qaFresh=1'});
   await waitFor(()=>get('!!s.surfaceCamera&&!!s.cameraAnchor&&!!s.stock'),name+' surface ready');
   if(mode)await waitFor(()=>get("s.connectionStatus==='connected'"),name+' connected');
   await wait(350);await shot(name+'-start');
   const terrain=createTerrain(seed),mouth=terrain.mouth,layout=surveyCave(1,seed),site=sampleSite(layout);
   for(const [kind,digit,cell] of [['machine',5,{x:1344,y:960}],['turret',6,{x:1024,y:928}],['turret',6,{x:1248,y:896}],['drill',1,{x:1216,y:1088}],['belt',2,{x:1184,y:1088}],['belt',2,{x:1152,y:1088}],['furnace',3,{x:1088,y:1088}]]){
    await place(kind,digit,cell);console.log('built',kind,cell);
   }
   await waitFor(()=>get('s.units.filter(p=>p.kind==="turret"&&p.powered).length===2'),'turrets powered');await shot(name+'-base-ready');
   const dest={x:mouth.x+mouth.w/2,y:mouth.y+mouth.h/2};
   await walk(dest,60,terrain,null,await propsNow());await enterOrExit('cave');await wait(600);await shot(name+'-cave-entry');
   // Mine a vein near the entry, and two near the objective, using F on the real terrain.
   async function mineNearestVein(chamber=layout){
    const read=()=>get('(s.snapshot?.cave.veins??s.veins).map(v=>({x:(v.center??v).x,y:(v.center??v).y,id:v.id}))');
    const p=await position(),vs=await read();vs.sort((a,b)=>dist(p,a)-dist(p,b));const v=vs[0];if(!v)throw Error('no vein');
    await walk(v,40,null,chamber,null);await wait(250);
    // Actual damage cancels extraction; a careful player can retreat or try
    // again. F chooses the nearest vein at the final position, not at path start.
    const original=new Set((await read()).map(v=>v.id));
    for(let i=0;i<5;i++){
     const before=await position();if(before.zone!=='cave')throw Error('rescued while mining');
     await tap('f');try{
      const removed=await waitFor(async()=>{const left=new Set((await read()).map(v=>v.id));return [...original].find(id=>!left.has(id))??null;},'vein extracted',24);
      console.log('mined cave vein',removed);return;
     }catch{
      const after=await position();console.log('retry mining',i+1,'health',before.health,'→',after.health);
      if(after.zone!=='cave')throw Error('rescued while mining');
      // Fight nearby ordinary fauna using real pointer input only if it
      // interrupted the action; do not grant immunity or touch actor state.
      if(after.health<before.health){
       for(let shot=0;shot<5;shot++){if(!await fightNearby())break;await wait(480);}

      }
     }
    }
    throw Error('vein was not extracted after real retries '+JSON.stringify(await position()));
   }
   await mineNearestVein();await walk(site,39,null,layout,null);await shot(name+'-sample');await tap('t');await waitFor(async()=>await stage()==='carried',name+' claim');
   await mineNearestVein();await mineNearestVein();
   await walk(layout.exit,35,null,layout,null);await enterOrExit('surface');await waitFor(async()=>await stage()==='delivered',name+' delivery');await shot(name+'-delivered');
   const receiver=await get('(()=>{const p=s.units.find(p=>p.kind==="relay");return {x:p.x+p.w/2,y:p.y+p.h/2}})()');
   await walk(receiver,105,terrain,null,await propsNow());await tap('j');await waitFor(async()=>await stage()==='installed',name+' analyzer installed');
   await harvestSurface('rock',3,terrain);await harvestSurface('tree',3,terrain);
   // A real production line has been running while away; collect its outputs.
   const crate=await get('(()=>{const p=s.units.find(p=>p.kind==="crate");return {x:p.x+p.w/2,y:p.y+p.h/2}})()');
   await walk(crate,65,terrain,null,await propsNow());await inspect('crate');await waitFor(()=>get('s.openUnit.metal>=11'),'production storage metal',450);await click('#take-all');await close();
   await craft('synth');await place('synth',9,null);await inspect('synth');await click('[data-count="1"]');
   for(let i=0;i<4;i++)await click('[data-resource=crystal] [data-put]');
   for(let i=0;i<8;i++){if(await evaluate("!document.querySelector('[data-resource=metal] [data-put]').disabled"))await click('[data-resource=metal] [data-put]');}
   await waitFor(()=>get('s.openUnit.alloy>=4'),'synth alloy',300);await click('[data-count=all]');await click('[data-resource=alloy] [data-take]');await shot(name+'-synth');await close();
   await walk(crate,65,terrain,null,await propsNow());await inspect('crate');await click('#take-all');await close();
   await craft('medbay');await place('medbay',0,null);await inspect('medbay');await click('[data-count="1"]');await click('[data-resource=fiber] [data-put]');
   await waitFor(()=>get('s.openUnit.elapsed>=4500'),'medbay charge',150);const priorHealth=(await position()).health;if(priorHealth<100){await waitFor(()=>evaluate("!document.querySelector('#machine-heal').disabled"),'medbay UI ready',40);await click('#machine-heal');await waitFor(async()=>(await position()).health>=Math.min(100,priorHealth+40),'actual base heal');}await shot(name+'-medical');await close();
   // At least one real rocket module, if enough materials were obtained.
   await walk(crate,65,terrain,null,await propsNow());await inspect('crate');await click('#take-all');await close();
   await walk(receiver,82,terrain,null,await propsNow());await wait(300);await inspect('relay');
   try{await waitFor(()=>evaluate("document.querySelector('#machine-rocket')&&!document.querySelector('#machine-rocket').disabled"),'rocket button ready',40);}catch(error){throw Error('rocket module unavailable '+JSON.stringify({bag:await bag(),stage:await stage(),position:await position(),authoritative:await get('({x:s.position.x,y:s.position.y,core:s.units.filter(u=>u.kind==="relay").map(({x,y,w,h})=>({x,y,w,h})),modules:s.snapshot?.cave.rocketModules??s.expedition?.rocketModules})'),hint:await evaluate("document.querySelector('#rocket-hint')?.textContent")}));}await click('#machine-rocket');await waitFor(()=>get('(s.snapshot?.cave.rocketModules??s.expedition.rocketModules)>0'),'rocket module');await shot(name+'-rocket');
   await close();
   if(deep){
    // A second real expedition: prepare portable medicine, descend to the
    // two newly generated floors, mine deeper veins, and carry the haul out.
    await harvestSurface('tree',4,terrain);
    const med=await get('(()=>{const p=s.units.find(p=>p.kind==="medbay");return {x:p.x+p.w/2,y:p.y+p.h/2}})()');
    await walk(med,67,terrain,null,await propsNow());await inspect('medbay');await click('[data-count="1"]');
    const beforePrep=(await position()).health;if(beforePrep<100){await click('[data-resource=fiber] [data-put]');await waitFor(()=>evaluate('!document.querySelector("#machine-heal").disabled'),'prepare heal',120);await click('#machine-heal');await waitFor(async()=>(await position()).health>=Math.min(100,beforePrep+40),'heal before returning to cave');}
    for(let i=0;i<3;i++){
     await click('[data-resource=fiber] [data-put]');await waitFor(()=>evaluate('!document.querySelector("#machine-pack").disabled'),'medgel charged',120);await click('#machine-pack');
     await waitFor(async()=>((await bag()).medgel??0)>=i+1,'medgel packed '+i);
    }
    await shot(name+'-prepared-depth');await close();prepared=true;await walk(dest,60,terrain,null,await propsNow());await enterOrExit('cave');
    let chamber=layout;const descend=async expected=>{
     for(let i=0;i<4;i++){await tap('t');try{await waitFor(async()=>{const p=await position();return p.zone==='cave'&&p.sector===expected;},'sector '+expected,16);return;}catch{}}
     throw Error('depth transition failed '+expected+' '+JSON.stringify(await position()));
    };
    for(let sector=2;sector<=3;sector++){
     await walk(shaftSite(chamber),40,null,chamber,null);await descend(sector);chamber=surveyCave(sector,seed);await wait(550);await shot(name+'-deep-'+sector);
     const views=new Set();for(let i=0;i<4;i++){const before=(await position()).yaw;await tap('e');await waitFor(async()=>Math.abs((await position()).yaw-before-90)<.5,'orbit at depth '+sector,40);await wait(100);views.add(((Math.round((await position()).yaw)%360)+360)%360);await shot(name+'-depth-'+sector+'-yaw-'+i);}if(views.size!==4)throw Error('missing depth camera angle '+sector);
     await mineNearestVein(chamber);
    }
    for(let sector=3;sector>=1;sector--){
     await walk(chamber.exit,43,null,chamber,null);if(sector===1)await enterOrExit('surface');else {await descend(sector-1);chamber=surveyCave(sector-1,seed);}await wait(300);
    }
    await shot(name+'-returned-depth');
    if((await bag()).crystal<7)throw Error('missing deep yield '+JSON.stringify(await bag()));
   }
   const modules=await get('s.snapshot?.cave.rocketModules??s.expedition.rocketModules');const gl=await get('s.game.renderer.gl?.getError()??0');
   result.push({name,seed,stage:await stage(),bag:await bag(),modules,position:await position(),errors:[...errors],gl,valid:!gl&&errors.length===0});console.log(JSON.stringify(result.at(-1)));
   if(mode)await get('(async()=>{await s.session.close();return true})()');
  }
}finally{socket?.close();browser.kill();server.close();await writeFile(join(out,'camera-smoke.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));await gameServer.gracefullyShutdown(false);
 if(dirname(resolve(profile))===resolve(tmpdir())&&basename(profile).startsWith('ashfall-dot-smoke-'))await rm(resolve(profile),{recursive:true,force:true,maxRetries:3,retryDelay:200}).catch(()=>{});
}
if(result.length!==(process.env.EXPEDITION_MODE?1:3)||result.some(r=>!r.valid))process.exitCode=1;
