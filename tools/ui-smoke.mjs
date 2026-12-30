import {createServer as createGameServer} from '../server/server.js';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
const root=resolve(process.argv[2]||'dist'), label=process.argv[3]||'current';
if(!/^[a-zA-Z0-9_-]+$/.test(label))throw Error('Use an alphanumeric benchmark label');
const out=resolve('.dot-reports/ui-smoke-'+label);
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
  const place=async(kind,key)=>{
    await press(String(key),'Digit'+key,48+key);
    await waitFor(()=>get(`s.building===${JSON.stringify(kind)}`),kind+' ghost');
    const before=await get(`s.units.filter(p=>p.kind===${JSON.stringify(kind)}).length`);
    const point=await get(`(()=>{let points=[];
      for(let y=180;y<630;y+=10)for(let x=360;x<900;x+=10){
        const cell=s.getCell({x,y});if(!cell||s.placementError(cell))continue;
        const p={...cell,w:s.ghost.w,h:s.ghost.h};
        if(!s.near(p,85))continue;
        points.push({x,y,d:Math.hypot(s.position.x-p.x-p.w/2,s.position.y-p.y-p.h/2)});
      }
      return points.sort((a,b)=>a.d-b.d)[0]??null;
    })()`);
    if(!point)throw Error('No valid nearby cell for '+kind);
    await mouse('mouseMoved',point.x,point.y);
    await mouse('mousePressed',point.x,point.y,{button:'left',clickCount:1});
    await mouse('mouseReleased',point.x,point.y,{button:'left',clickCount:1});
    await waitFor(()=>get(`s.units.filter(p=>p.kind===${JSON.stringify(kind)}).length===${before+1}`),kind+' build');
    await wait(100);
  };
  const check=(condition,message)=>{if(!condition)throw Error(message);};
  const scenarios=[['solo','/?seed=8237'],['local','/?coop=local&seed=8237'],['online','/?coop=online&seed=8237']].filter(([name])=>!process.env.UI_MODE||process.env.UI_MODE===name);
  const steps=[];
  for(const [name,url] of scenarios){
    errors.length=0;steps.length=0;
    await call('Page.navigate',{url:'about:blank'});
    await call('Storage.clearDataForOrigin',{origin:base,storageTypes:'local_storage'});
    await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
    await call('Page.navigate',{url:base+url});
    await waitFor(()=>get('!!s.position&&!!s.cameraAnchor&&!!s.stock&&!!s.refreshUI'),name+' ready');
    await wait(600);
    // Keyboard inventory, accessible tabs, empty filter and batch shortage.
    await press('i','KeyI',73);await waitFor(modal,name+' inventory');
    check(await label('#modal-title')==='Инвентарь','wrong inventory heading');
    check(await evaluate("document.activeElement.id==='bag-tab'"),'initial focus');
    await shot(name+'-bag');
    await press('ArrowRight','ArrowRight',39);
    await waitFor(()=>evaluate("!document.querySelector('#craft-page').hidden"),'craft tab keyboard');
    check(await evaluate("document.activeElement.id==='craft-tab'"),'craft focus');
    await click('[data-filter=available]');
    check(await evaluate("!document.querySelector('#recipe-empty').hidden"),'empty available filter');
    await click('[data-filter=all]');await click('[data-recipe=belt]');await click('#batch-plus');
    check(await evaluate("document.querySelector('#craft').disabled&&document.querySelector('#batch').value==='2'"),'shortage/batch');
    await shot(name+'-craft-empty');
    await press('Escape','Escape',27);await waitFor(async()=>!await modal(),'escape close');
    steps.push('keyboard tabs, availability and shortage');
    // T near a real structure; choose crate with mouse if the closest is core.
    await press('t','KeyT',84);await waitFor(modal,'T inspect');
    check(await openKind()!==null,'T did not inspect');
    await press('t','KeyT',84);await waitFor(async()=>!await modal(),'T close').catch(async error=>{console.error('T close state',await get('({inBag:s.inBag,open:s.openUnit?.kind,t:s.keys?.T?.isDown,can:s.canPlay?.(),focus:document.activeElement?.id})'),errors);await shot(name+'-failure');throw error;});
    await openTarget('crate');
    const ore=await vital('ore');check(ore>=1,'no initial ore');
    await click('[data-count=all]');await click('[data-resource=ore] [data-put]');
    await waitFor(async()=>await vital('ore')===0&&await get(`s.openUnit.ore===${ore}`),'crate deposit');
    check(await label('#cargo-capacity')===ore+' / 120 ед.','crate cargo label');
    await shot(name+'-crate-loaded');
    await click('#take-all');await waitFor(async()=>await vital('ore')===ore&&await get('s.openUnit.ore===0'),'crate withdrawal');
    await press('Escape','Escape',27);
    steps.push('T/RMB opening, shared cargo capacity, actual deposit/withdraw');
    await openTarget('relay');
    check(await label('#machine-health-value')==='150 / 150','core health mismatch');
    check(await evaluate("document.querySelector('#machine-cargo').hidden"),'core empty cargo table');
    await shot(name+'-core');
    await press('Escape','Escape',27);
    const yaw=await get('s.viewAngle');await press('e','KeyE',69);
    await waitFor(()=>get(`Math.abs(s.viewAngle-(${yaw}))>80`),'camera E');
    await press('q','KeyQ',81);
    await waitFor(()=>get(`Math.abs(s.viewAngle-(${yaw}))<.1`),'camera Q restore');
    steps.push('core health, no empty cargo box, orbit unchanged');
    // Standard numbered placement controls, then actual machinery panel buttons.
    await place('machine',5);await place('furnace',3);
    await openTarget('machine');
    await waitFor(()=>get('s.openUnit.powered&&s.openUnit.enabled'),'generator active');
    await click('#machine-power');
    await waitFor(()=>get('!s.openUnit.enabled&&!s.openUnit.powered'),'generator disabled');
    await click('#machine-power');
    await waitFor(()=>get('s.openUnit.enabled&&s.openUnit.powered'),'generator reenabled');
    check(await evaluate("document.querySelector('#machine-cargo').hidden"),'generator cargo block');
    await shot(name+'-generator');await press('Escape','Escape',27);
    await openTarget('furnace');
    const originalDirection=await get('[s.openUnit.dir,s.openUnit.portLane].join(":")');
    await click('#machine-output');
    await waitFor(()=>get(`[s.openUnit.dir,s.openUnit.portLane].join(":")!==${JSON.stringify(originalDirection)}`),'output changed');
    await click('[data-resource=ore] [data-put]');await waitFor(()=>get('s.openUnit.ore>0'),'furnace load');
    await waitFor(()=>get('s.openUnit.metal>0'),'furnace smelt',160);
    await click('[data-resource=metal] [data-take]');
    await waitFor(async()=>await vital('metal')>=1,'metal take');
    await shot(name+'-furnace');await press('Escape','Escape',27);
    const stockBefore=await stock('belt');
    await press('i','KeyI',73);await click('[data-tab=craft]');await click('[data-recipe=belt]');
    check(await evaluate("!document.querySelector('#craft').disabled"),'available recipe disabled');
    await shot(name+'-craft-ready');
    await click('#craft');await waitFor(async()=>await stock('belt')===stockBefore+2,'craft output');
    check(await vital('metal')===0,'craft ingredient cost not charged');
    steps.push('ordinary generator/furnace construction, actual power and Rotate buttons, metal production and craft');
    await call('Emulation.setDeviceMetricsOverride',{width:480,height:660,deviceScaleFactor:1,mobile:false});
    await wait(500);
    check(await evaluate("document.querySelector('#inventory').scrollWidth<=document.querySelector('#inventory').clientWidth+2"),'narrow viewport overflows horizontally');
    await shot(name+'-mobile');
    await press('Escape','Escape',27);
    const gl=await get('s.game.renderer.gl?.getError()??0');
    result.push({name,steps:[...steps],errors:[...errors],gl});console.log(JSON.stringify(result.at(-1)));
    if(name!=='solo')await get("(async()=>{await s.session.close();return true})()");
  }
}finally{socket?.close();browser.kill();server.close();await writeFile(join(out,'report.json'),JSON.stringify(result,null,2));await gameServer.gracefullyShutdown(false);
 if(resolve(profile).startsWith(resolve(tmpdir())+sep+'ashfall-dot-smoke-'))await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:200}).catch(()=>{});
}
if(result.length!==(process.env.UI_MODE?1:3)||result.some(r=>r.errors.length||r.gl))process.exitCode=1;
