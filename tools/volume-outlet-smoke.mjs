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
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'outlet',out=resolve('.dot-reports/volume-outlet-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'ashfall-volume-outlet-'));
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
 const state=()=>evaluate(`(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v?.session||!s.snapshot)return null;const p=s.units.find(p=>p.id==='outlet-furnace'),a=s.units.find(p=>p.id==='outlet-belt-a'),b=s.units.find(p=>p.id==='outlet-belt-b'),g=s.ghost;if(!p||!a||!b)return null;return {dir:p.dir,lane:p.portLane,port:p.volumePort,view:{x:p.view.x,y:p.view.y,scale:p.view.scaleX},hover:v.hoverUnit?.id,a:a.metal,b:b.metal,ore:p.ore,metal:p.metal,camera:v.camera,ghost:g?{dir:g.dir,lane:g.portLane,port:g.volumePort,kind:g.kind}:null,version:document.querySelector('#game-version').textContent}})()`);
 const until=async(fn,label,max=200)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 // Test-only isolated initial save: an existing legal furnace, two real
 // belt destinations on one face, and a nearby player. Actual Z/R input and
 // actual authoritative cargo flow are observed, never authored screenshots.
 const match=createMatch(0,7,{volume:true}),player=addPlayer(match,'local'),world=match.volumeWorld,f={...unit('furnace',3072,2976,0,0),volumeGrid:true,id:'outlet-furnace',metal:1,ore:1},a={...unit('belt',3136,2976,0),volumeGrid:true,id:'outlet-belt-a'},b={...unit('belt',3136,3008,0),volumeGrid:true,id:'outlet-belt-b'};
 assert.ok([f,a,b].every(p=>volumePlacementLevel(world,p)));for(const p of [f,a,b]){match.units.push(p);match.unitsById.set(p.id,p);}match.powerOverride=true;
 const ground=physicalVolumeGridGround(world,3040,3008,{accurate:true});player.volumeActor=createVolumePlayer(world,{position:vadd(ground,vscale(vnorm(ground),3))});const raw=serializeVolumeMatch(match);
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('outletFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('outletFixture','1');}`});await call('Page.navigate',{url:base+'/?world=volume&seed=7'});
 const start=await until(async()=>{const p=await state();return p?.port&&p.a===1&&p;},'first actual output destination receives metal');assert.equal(start.dir,0);assert.equal(start.lane,0);assert.deepEqual([start.port.cell.x,start.port.cell.y],[3136,2976]);assert.equal(start.b,0);
 const pointer=async p=>call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y});const key=async k=>{const code=/^\d$/.test(k)?'Digit'+k:'Key'+k;await call('Input.dispatchKeyEvent',{type:'keyDown',code,key:k.toLowerCase(),windowsVirtualKeyCode:k.charCodeAt(0)});await wait(180);await call('Input.dispatchKeyEvent',{type:'keyUp',code,key:k.toLowerCase(),windowsVirtualKeyCode:k.charCodeAt(0)});await wait(130);};
 let hovered=false;for(const [dx,dy] of [[0,-24],[0,-12],[10,-20],[-10,-20],[0,-32],[0,0]]){await pointer({x:start.view.x+dx,y:start.view.y+dy});await wait(180);if((await state()).hover==='outlet-furnace'){hovered=true;break;}}assert.ok(hovered,'real hovered furnace geometry');await shot('01-lane-zero');
 await key('Z');const second=await until(async()=>{const p=await state();return p?.dir===0&&p.lane===1&&p.port?.lane===1&&p.b===1&&p;},'Z keeps face and real second receiving belt gets metal');assert.deepEqual([second.port.cell.x,second.port.cell.y],[3136,3008]);assert.equal(second.a,1);assert.ok(Math.hypot(second.port.tip.x-start.port.tip.x,second.port.tip.y-start.port.tip.y)>5);await shot('02-lane-one');
 await key('Z');await until(async()=>{const p=await state();return p?.dir===0&&p.lane===0&&p.port?.lane===0;},'Z wraps within the same face');await key('R');const rotated=await until(async()=>{const p=await state();return p?.dir===1&&p.lane===1&&p.port?.dir===1&&p;},'R rotates entire body and exit');assert.deepEqual([rotated.port.cell.x,rotated.port.cell.y],[3104,3040]);await shot('03-whole-body-rotated');
 // Actual hotbar selection and Z on a preview, with the pointer on real rock.
 await pointer({x:640,y:440});await key('3');await until(async()=>{const p=await state();return p?.ghost?.kind==='furnace';},'furnace preview selected');
 const cam=(await state()).camera,q=projectPlanetPoint(cam,physicalVolumeGridGround(world,3072+16,2912+16,{accurate:true}));await pointer(q);
 const g0=await until(async()=>{const p=await state();return p?.ghost?.port&&p.ghost;},'actual prospective outlet on ground');await key('Z');const g1=await until(async()=>{const p=await state();return p?.ghost?.port&&p.ghost.dir===g0.dir&&p.ghost.lane!==g0.lane&&p.ghost.port.lane===p.ghost.lane&&p.ghost;},'Z changes lane on preview without changing face');assert.notDeepEqual([g0.port.cell.x,g0.port.cell.y],[g1.port.cell.x,g1.port.cell.y]);await shot('04-preview-lane');assert.deepEqual(errors,[]);console.log('VOLUME_OUTLET_PASS',JSON.stringify({first:start.port.cell,second:second.port.cell,a:second.a,b:second.b,rotated:rotated.port.cell,preview:[g0.port.cell,g1.port.cell],errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
