import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {createPlanetVolume,volumeIceDistrict,volumeGeology,volumeDepth,vdot,vsub,vnorm,vlength,vadd,vscale} from '../shared/simulation/planet-volume.js';
import {physicalVolumeGridGround,canonicalVolumeCell,createVolumeFootprintIndex,createVolumeCollisionIndex,volumeFootprintsOverlap,volumeDistanceToFootprint} from '../shared/simulation/volume-grid.js';
import {volumeSurfaceProps} from '../shared/simulation/volume-surface.js';
import {unit} from '../shared/simulation/factory.js';
import {volumeCopperSurvey} from '../shared/simulation/volume-copper-survey.js';
const resume=JSON.parse(await readFile(process.env.VOLUME_COPPER_MINED_RESUME,'utf8'));assert.ok(resume.seed===7&&resume.research?.volume?.catalogue?.cuprite?.manual>=8&&resume.players.local.bag.cuprite>=8&&resume.players.local.bag.resonite>=4,'actual mined campaign checkpoint');
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-copper-site-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'ashfall-volume-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png'};
const server=createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://localhost').pathname,f=resolve(root,'.'+decodeURIComponent(path==='/'?'/index.html':path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}let data=await readFile(f);
 if(/[/\\]assets[/\\]index-[^/\\]+\.js$/.test(f))data=Buffer.from(data.toString('utf8').replace(/new ([\w$]+)\.Game\(\{type:\1\.AUTO,parent:"game"/,'window.__ashTestGame=new $1.Game({type:$1.AUTO,parent:"game"'));
 res.setHeader('content-type',mime[extname(f)]||'application/octet-stream');res.end(data);
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const reserve=createServer();await new Promise(r=>reserve.listen(0,'127.0.0.1',r));const debugPort=reserve.address().port;await new Promise(r=>reserve.close(r));
const browser=spawn(chrome,['--headless=new',...(process.env.VOLUME_GPU_QA==='1'&&process.platform==='win32'?['--enable-gpu','--use-angle=d3d11']:[]),'--remote-debugging-port='+debugPort,'--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{stdio:'ignore',windowsHide:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let socket;
qa: try{
 let port;for(let i=0;i<200;i++){try{const r=await fetch('http://127.0.0.1:'+debugPort+'/json/version');if(r.ok){port=debugPort;break;}}catch{}await wait(250);}
 assert.ok(port);if(process.env.VOLUME_GPU_QA==='1')await volumeBrowserGpu(port);const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});let id=0;const pending=new Map(),errors=[];
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);console.log('JSERROR',errors.at(-1));}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},60000).unref();});
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return "+expression+"})()");
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 const state=()=>get("({position:v.actor.position,frame:v.actor.frame,depth:v.world.radius-Math.hypot(...v.actor.position),yaw:v.yaw,camera:v.camera,travel:v.actor.travel,edits:v.world.edits.size,phase:s.snapshot?.phase,core:s.snapshot?.coreHealth,health:v.actor.health,units:s.units.map(p=>({kind:p.kind,x:p.x,y:p.y,powered:p.powered})),metrics:v.renderer.metrics,mode:s.volumeMode,status:document.querySelector('#game-status').textContent})");
 const until=async(fn,label,max=400)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const press=async(code,down=true)=>call('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code:code.length===1?'Key'+code:code,key:code.length===1?code.toLowerCase():code,windowsVirtualKeyCode:code.length===1?code.charCodeAt(0):code==='Escape'?27:0});
 const tap=async(code)=>{await press(code);await press(code,false);await wait(130);};
 const pointer=async(p,type='mouseMoved',extra={})=>call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...extra});
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});const preload=await call('Page.addScriptToEvaluateOnNewDocument',{source:'if(location.origin==='+JSON.stringify(base)+')localStorage.setItem("ashfall.volume.v2.7",'+JSON.stringify(JSON.stringify(resume))+')'});await call('Page.navigate',{url:base+'/?world=volume&seed=7'});
 const start=await until(async()=>{const p=await state();return p?.metrics?.chunks>=8&&await get('!!v.session&&!!s.snapshot')&&p;},'normal actual first-mine campaign');await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:preload.identifier});assert.ok(start.metrics.triangles>0&&start.health>0);assert.equal(await get('s.snapshot.powerOverride'),false);assert.equal(await get('s.snapshot.research.volume.testAccess??false'),false);await shot('01-normal-expedition');
 // This is a genuine continuation at the remote mine, not a teleported
 // player, extra inventory, edited health, or power override.
 const world=createPlanetVolume(7,resume.volumeWorld),site=volumeCopperSurvey(world);assert.ok(vlength(vsub(start.position,site.center))<100);assert.ok(start.health>0);await shot('01-mined-continuation');
 const defs=[['machine',4000,3616],['turret',4096,3616],['furnace',3968,3680],['belt',4032,3680],['crate',4064,3680]];
 for(const [kind,x,y] of defs){const old=await get('s.stock.'+kind);await get(`v.dispatch('build',{kind:${JSON.stringify(kind)},x:${x},y:${y},dir:0,portLane:0})`);await until(()=>get(`s.units.some(p=>p.kind===${JSON.stringify(kind)}&&p.x===${x}&&p.y===${y})&&s.stock.${kind}===${old-1}`),'actual paid remote '+kind,250);console.log('COPPER_SITE_BUILD',kind,x,y);}
 await until(()=>get('s.units.filter(p=>p.x>=3900&&p.powered).length>=5'),'actual independent remote power and conveyor',200);await shot('02-remote-powered-line');
 const f=await get("(()=>{const p=s.units.find(p=>p.kind==='furnace'&&p.x===3968&&p.y===3680);return p&&{id:p.id,powered:p.powered}})()");assert.ok(f?.powered);let hover=null;const origin=await get("(()=>{const p=s.units.find(p=>p.id==="+JSON.stringify(f.id)+");return {x:p.view.x,y:p.view.y}})()");for(const dx of [0,-15,15,-25,25])for(const dy of [-20,-5,10,-32,-48]){const pt={x:origin.x+dx,y:origin.y+dy};await pointer(pt);if(await get('s.targetUnit()?.id==='+JSON.stringify(f.id))){hover=pt;break;}if(hover)break;}assert.ok(hover);await pointer(hover,'mousePressed',{button:'right',clickCount:1});await pointer(hover,'mouseReleased',{button:'right',clickCount:1});await until(()=>get('s.openUnit?.id==='+JSON.stringify(f.id)),'local furnace inspection',300);
 await evaluate("document.querySelector('#transfer-amount [data-count=all]').click();document.querySelector('[data-resource=cuprite] [data-put]').click();document.querySelector('[data-resource=resonite] [data-put]').click()");await until(()=>get('s.units.find(p=>p.id==='+JSON.stringify(f.id)+').cuprite>0&&s.units.find(p=>p.id==='+JSON.stringify(f.id)+').resonite>0'),'real copper ore and graphite transferred',150);await shot('03-copper-refining');await evaluate("document.querySelector('#close').click()");
 const copper=await until(()=>get("s.units.some(p=>p.kind==='crate'&&p.x===4064&&p.y===3680&&p.copper>=4)&&s.snapshot.research.volume.copperDelivered>=4&&({copper:s.units.find(p=>p.kind==='crate'&&p.x===4064&&p.y===3680).copper,produced:s.snapshot.research.volume.copperProduced,delivered:s.snapshot.research.volume.copperDelivered,cuprite:s.snapshot.bag.cuprite,override:s.snapshot.powerOverride,core:s.snapshot.coreHealth,health:v.actor.health})"),'actual copper rides conveyor to remote warehouse',1600);assert.ok(!copper.override&&copper.produced>=4&&copper.delivered>=4&&copper.health>0);await shot('04-copper-warehouse');assert.equal(await get('s.saveProgressAsync()'),true);await writeFile(join(out,'actual-copper-district-save.json'),await evaluate("localStorage.getItem('ashfall.volume.v2.7')"));await call('Page.reload');await until(()=>get('!!v.session&&!!s.snapshot&&s.units.some(p=>p.kind==="crate"&&p.x===4064&&p.y===3680&&p.copper>=4)'),'copper warehouse survives reload',500);assert.ok(await get('s.snapshot.research.volume.copperDelivered>=4'));assert.deepEqual(errors,[]);console.log('VOLUME_COPPER_SITE_PASS',JSON.stringify({copper,errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
