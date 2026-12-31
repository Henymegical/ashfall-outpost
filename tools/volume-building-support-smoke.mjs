import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {vadd,vscale,vnorm,vsub,vdot} from '../shared/simulation/planet-volume.js';
import {createVolumePlayer} from '../shared/simulation/planet-volume-player.js';
import {physicalVolumeGridGround,volumePlacementLevel} from '../shared/simulation/volume-grid.js';
import {unit,outputCell} from '../shared/simulation/factory.js';
import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {volumeChartAxes} from '../src/volume-chart-art.js';
import {volumeModelPoint,projectVolumeModelVertex,warpVolumeBeltPoint} from '../src/volume-building-projection.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'supports',out=resolve('.dot-reports/volume-building-support-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'ashfall-volume-support-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png'};
const server=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://localhost').pathname,f=resolve(root,'.'+decodeURIComponent(path==='/'?'/index.html':path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}let data=await readFile(f);if(/[/\\]assets[/\\]index-[^/\\]+\.js$/.test(f))data=Buffer.from(data.toString('utf8').replace(/new ([\w$]+)\.Game\(\{type:\1\.AUTO,parent:"game"/,'window.__ashTestGame=new $1.Game({type:$1.AUTO,parent:"game"'));res.setHeader('content-type',mime[extname(f)]||'application/octet-stream');res.end(data);}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const browser=spawn(chrome,['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{stdio:'ignore',windowsHide:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let socket;
try{
 let port;for(let i=0;i<80;i++){try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];if(port)break;}catch{}await wait(250);}assert.ok(port);
 const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});let id=0;const pending=new Map(),errors=[];
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);console.log('JSERROR',errors.at(-1));}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},60000).unref();});
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const state=()=>evaluate(`(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v?.session||!s.snapshot)return null;return {camera:v.camera,hover:v.hoverUnit?.id,preview:v.previewFootprint,groundLayer:s.children.list.find(o=>o.name==='volume-ground-selection')?.depth,groundCommands:s.children.list.find(o=>o.name==='volume-ground-selection')?.commandBuffer.length,units:s.units.filter(p=>p.id.startsWith('support-')).map(p=>({id:p.id,x:p.x,y:p.y,w:p.w,h:p.h,kind:p.kind,dir:p.dir,anchor:p.volumeLastPoint,visible:p.view?.visible,physical:p.view?.gpuMesh?.physical,warp:p.view?.volumeBeltWarp,view:{x:p.view?.x,y:p.view?.y,scale:p.view?.scaleX,depth:p.view?.depth,texture:p.view?.texture.key},m:p.view?.gpuMesh?.draws}))}})()`);
 const until=async(fn,label,max=200)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 // Test-only legal adjacent terrain-following line, next to an actual
 // machine. The browser renders the same serialized authoritative save.
 const match=createMatch(0,7,{volume:true}),player=addPlayer(match,'local'),world=match.volumeWorld;
 const units=[...Array.from({length:3},(_,i)=>({...unit('belt',2944+i*32,2912,0),volumeGrid:true,id:'support-belt-'+i})),{...unit('furnace',3072,2976,0),volumeGrid:true,id:'support-furnace'}];
 assert.ok(units.every(p=>volumePlacementLevel(world,p)));for(const p of units){match.units.push(p);match.unitsById.set(p.id,p);}match.powerOverride=true;
 const ground=physicalVolumeGridGround(world,3030,2940,{accurate:true});player.volumeActor=createVolumePlayer(world,{position:vadd(ground,vscale(vnorm(ground),3))});const raw=serializeVolumeMatch(match);
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('supportFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('supportFixture','1');}`});await call('Page.navigate',{url:base+'/?world=volume&cameraLegacy=1&seed=7'});
 const ready=()=>until(async()=>{const p=await state();return p?.units?.length===4&&p.units.every(u=>u.visible&&u.physical)&&p;},'physical meshes in view');
 const pointer=async (p,type='mouseMoved',extra={})=>call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...extra});
 const key=async k=>{await call('Input.dispatchKeyEvent',{type:'keyDown',code:'Key'+k,key:k.toLowerCase(),windowsVirtualKeyCode:k.charCodeAt(0)});await wait(180);await call('Input.dispatchKeyEvent',{type:'keyUp',code:'Key'+k,key:k.toLowerCase(),windowsVirtualKeyCode:k.charCodeAt(0)});await wait(510);};
 const compare=s=>{let max=0,warps=0;for(const p of s.units){const axes=volumeChartAxes(world,p,p.anchor,{terrain:p.kind==='belt',accurate:p.kind==='belt'}),q=projectPlanetPoint(s.camera,p.anchor);if(p.warp)warps++;for(const vertex of [[-p.w/2,-p.h/2,0],[p.w/2,p.h/2,0],[-p.w/2,p.h/2,0],[p.w/2,-p.h/2,0]]){const [x,y]=warpVolumeBeltPoint(p.warp,...projectVolumeModelVertex(p.physical,vertex)),actual=projectPlanetPoint(s.camera,volumeModelPoint(p.anchor,axes,vertex,p.kind==='belt'?1:Math.SQRT2));assert.ok(actual);const e=Math.hypot(p.view.x+x*q.scale-actual.x,p.view.y+y*q.scale-actual.y)/q.scale;max=Math.max(max,e);} }assert.ok(max<.9,'physical corner projection error '+max);return {max,warps,pitch:s.camera.pitch};};
 const capture=[];let s=await ready();const furnace=s.units.find(u=>u.kind==='furnace');let hover=false;for(const [dx,dy] of [[0,-24],[0,-12],[10,-20],[-10,-20],[0,-32],[0,0]]){await pointer({x:furnace.view.x+dx,y:furnace.view.y+dy});await wait(180);const p=await state();if(p.hover==='support-furnace'&&p.groundCommands>0){hover=true;assert.ok(p.groundLayer<p.units.find(u=>u.kind==='furnace').view.depth);break;}}assert.ok(hover,'selected footprint is below model');
 for(let i=0;i<4;i++){s=await ready();capture.push(compare(s));await shot('normal-'+i);await key('Q');}
 await evaluate('document.querySelector("#volume-dev-camera").click()');await wait(300);const start={x:640,y:390},end={x:800,y:235};await pointer(start,'mousePressed',{button:'middle',buttons:4,clickCount:1});await pointer(end,'mouseMoved',{buttons:4});await pointer(end,'mouseReleased',{button:'middle',buttons:0,clickCount:1});await wait(500);s=await ready();assert.ok(s.camera.pitch<.52);capture.push(compare(s));await shot('grazing-support');
 await evaluate('document.querySelector("#volume-dev-camera").click()');await wait(500);assert.deepEqual(errors,[]);console.log('VOLUME_SUPPORT_PASS',JSON.stringify({capture,errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
