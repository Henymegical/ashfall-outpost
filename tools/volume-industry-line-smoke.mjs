import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {beginVolumeScreencast} from './volume-screencast.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {createPlanetVolume,naturalMouth,vdot,vsub,vnorm,vlength,vadd,vscale} from '../shared/simulation/planet-volume.js';
import {physicalVolumeGridGround as volumeGridGround,VOLUME_GRID_SPAWN} from '../shared/simulation/volume-grid.js';
import {unit} from '../shared/simulation/factory.js';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {createVolumePlayer} from '../shared/simulation/planet-volume-player.js';
import {serializeVolumeMatch,reconcileVolumeSurface} from '../shared/simulation/volume-match.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-industry-line-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'ashfall-volume-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png'};
const server=createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://localhost').pathname,f=resolve(root,'.'+decodeURIComponent(path==='/'?'/index.html':path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}let data=await readFile(f);
 if(/[/\\]assets[/\\]index-[^/\\]+\.js$/.test(f))data=Buffer.from(data.toString('utf8').replace(/new ([\w$]+)\.Game\(\{type:\1\.AUTO,parent:"game"/,'window.__ashTestGame=new $1.Game({type:$1.AUTO,parent:"game"'));
 res.setHeader('content-type',mime[extname(f)]||'application/octet-stream');res.end(data);
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const browser=spawn(chrome,['--headless=new',...(process.env.VOLUME_GPU_QA==='1'&&process.platform==='win32'?['--enable-gpu','--use-angle=d3d11']:[]),'--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{stdio:'ignore',windowsHide:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let socket;
try{
 console.log('browser launched');let port;for(let i=0;i<80;i++){try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];if(port)break;}catch{}await wait(250);}
 assert.ok(port);if(process.env.VOLUME_GPU_QA==='1')await volumeBrowserGpu(port);console.log('CDP ready');const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});let id=0;const pending=new Map(),errors=[];
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.consoleAPICalled'&&['warning','error'].includes(m.params.type)){console.log('CONSOLE',m.params.args.map(a=>a.value??a.description).join(' '));}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);console.log('JSERROR',errors.at(-1));}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},60000).unref();});
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return "+expression+"})()");
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 const state=()=>get("({position:v.actor.position,frame:v.actor.frame,depth:v.world.radius-Math.hypot(...v.actor.position),camera:v.camera,travel:v.actor.travel,edits:v.world.edits.size,units:s.units.map(p=>({kind:p.kind,x:p.x,y:p.y,powered:p.powered})),metrics:v.renderer.metrics,mode:s.volumeMode,status:document.querySelector('#game-status').textContent})");
 const until=async(fn,label,max=400)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const press=async(code,down=true)=>call('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code:code.length===1?'Key'+code:code,key:code.length===1?code.toLowerCase():code,windowsVirtualKeyCode:code.length===1?code.charCodeAt(0):code==='Escape'?27:0});
 const tap=async(code)=>{await press(code);await press(code,false);await wait(130);};
 const pointer=async(p,type='mouseMoved',extra={})=>call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...extra});

 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'local'),w=m.volumeWorld,ground=volumeGridGround(w,3152,3104,{accurate:true});
 a.volumeActor=createVolumePlayer(w,{position:vadd(ground,vscale(vnorm(ground),3))});a.zone='surface';reconcileVolumeSurface(m,true);
 const fixture=serializeVolumeMatch(m);
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('industryLineFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(fixture))});sessionStorage.setItem('industryLineFixture','1');}`});
 await call('Page.navigate',{url:base+'/?world=volume&seed=7'});
 await until(()=>get('v.session&&s.snapshot?.worldMode==="volume"&&s.units.length===2'),'real solo authority');
 const initial=await get('v.actor.position');await until(()=>get('Math.hypot(...v.actor.position.map((x,i)=>x-'+JSON.stringify(a.volumeActor.position)+'[i]))<15'),'saved physical build site');
 const plan=[['drill',3008,2976],['belt',3072,2976],['furnace',3104,2976],['belt',3168,2976],['crate',3200,2976],['machine',3072,3040]];
 // Place each unit through the same authoritative command that the UI sends.
 for(const [kind,x,y] of plan){
  await get('(v.dispatch("build",{kind:'+JSON.stringify(kind)+',x:'+x+',y:'+y+',dir:0,portLane:0}),true)');
  await until(()=>get('s.units.some(p=>p.kind==='+JSON.stringify(kind)+'&&p.x==='+x+'&&p.y==='+y+')'),'normal legal construction '+kind);
 }
 await until(()=>get('s.snapshot.online&&!s.snapshot.powerOverride&&s.units.every(p=>p.powered&&p.view?.gpuMesh)'),'actual generator local field and rendered buildings');
 await shot('01-normal-powered-factory');
 const gen=await get('(()=>{const p=s.units.find(p=>p.kind==="machine");return {id:p.id,x:p.view.x,y:p.view.y-8};})()');
 let selected=false;for(const [dx,dy] of [[0,0],[0,-12],[0,-24],[-10,0],[10,0],[0,12]]){await pointer({x:gen.x+dx,y:gen.y+dy});await wait(250);if(await get('v.hoverUnit?.kind==="machine"')){selected=true;break;}}assert.ok(selected,'physical generator hover');await shot('02-generator-field');await tap('T');await until(()=>get('s.openUnit?.kind==="machine"'),'generator inspection');assert.ok(await evaluate('document.querySelector("#machine-info").textContent.includes("480")'));await shot('02a-generator-panel');await evaluate('document.querySelector("#close").click()');
 await until(()=>get('s.units.some(p=>p.kind==="crate"&&p.x===3200&&p.metal>=1)'),'real ore smelted and delivered without test override',1200);
 const before=await get('({edits:v.world.edits.size,stock:s.units.find(p=>p.kind==="crate"&&p.x===3200).metal})');await shot('03-real-delivery');
 await get('(v.dispatch("power",{unitId:'+JSON.stringify(gen.id)+'}),true)');await until(()=>get('!s.snapshot.online&&s.units.filter(p=>["drill","belt","furnace"].includes(p.kind)).every(p=>!p.powered)'),'real power loss');
 const frozen=await get('v.world.edits.size');await wait(850);assert.equal(await get('v.world.edits.size'),frozen);await shot('04-power-off');
 await get('(v.dispatch("power",{unitId:'+JSON.stringify(gen.id)+'}),true)');await until(()=>get('s.snapshot.online&&s.units.every(p=>p.powered)'),'normal power resumes');
 await get('(s.saveProgress(),true)');await call('Page.reload');await until(()=>get('s.snapshot?.online&&!s.snapshot.powerOverride&&s.units.some(p=>p.kind==="crate"&&p.x===3200&&p.metal>=1)'),'real production saved');
 assert.deepEqual(errors,[]);await shot('05-restored-power');console.log('VOLUME_INDUSTRY_BROWSER_PASS',JSON.stringify({before,frozen,errors}));
 }finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
