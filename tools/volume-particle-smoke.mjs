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
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-basic-factory-'+label),chrome=process.env.CHROME_PATH;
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
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return "+expression+"})()");
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 const state=()=>get("({position:v.actor.position,frame:v.actor.frame,depth:v.world.radius-Math.hypot(...v.actor.position),camera:v.camera,travel:v.actor.travel,edits:v.world.edits.size,units:s.units.map(p=>({kind:p.kind,x:p.x,y:p.y,powered:p.powered})),metrics:v.renderer.metrics,mode:s.volumeMode,status:document.querySelector('#game-status').textContent})");
 const until=async(fn,label,max=400)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const press=async(code,down=true)=>call('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code:code.length===1?'Key'+code:code,key:code.length===1?code.toLowerCase():code,windowsVirtualKeyCode:code.length===1?code.charCodeAt(0):code==='Escape'?27:0});
 const tap=async(code)=>{await press(code);await press(code,false);await wait(130);};
 const pointer=async(p,type='mouseMoved',extra={})=>call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...extra});
 const units=[unit('relay',2880,3040),unit('crate',3136,3072),unit('machine',3008,2944),unit('drill',3200,3136,0),unit('furnace',3200,3008),unit('turret',3040,3168),unit('lamp',3008,3040),unit('belt',3104,3008,0),unit('belt',3136,3008,1),unit('belt',3136,3040,1)];
 if(process.env.VOLUME_UNIT_MATCHER_QA==='1')for(let i=0;i<256;i++)units.push(unit('belt',4000+(i%16)*32,4000+Math.floor(i/16)*32,0));
 units[4].ore=4;units[7].ore=1;units[7].elapsed=0;if(process.env.VOLUME_ROTATION_QA==='1')units.push(unit('belt',3040,3008,0));
 const fixture={version:2,seed:7,units:units.map(p=>({...p,volumeGrid:true})),powerOverride:true};
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('basicFactoryFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(fixture))});sessionStorage.setItem('basicFactoryFixture','1');}`});
 await call('Page.navigate',{url:base+'/?world=volume&seed=7'});

 const sample=()=>get("({cpu:v.particleMetrics,gpu:v.renderer.metrics.particles,gl:v.renderer.metrics.gl,units:s.units.map(p=>({kind:p.kind,powered:p.powered,process:p.process}))})");
 const before=await until(async()=>{const p=await sample();return p?.cpu?.sources?.air>35&&p.cpu.sources.machine>4&&p.gpu?.drawn>42&&p.gpu.drawCalls===1&&p.cpu.totalKinds[3]>0&&p.cpu.totalKinds[4]>0&&p;},'visible ambient, active factory exhaust, and drill chips',800);assert.equal(before.gl,0);assert.ok(before.cpu.capacity<=768&&before.gpu.bytes<=768*48);console.log('PARTICLE_ACTIVE',JSON.stringify(before));await shot('01-active-particles');
 // Capture actual renderer args, pause the real scene, compare one unchanged
 // world frame with and without only its particle batch (no global mist toggle).
 const walkStart=await get('v.actor.travel');await press('A');await wait(850);await press('A',false);await press('W');await wait(850);await press('W',false);
 await until(()=>get('v.actor.travel>'+ (walkStart+8)+'&&v.particleMetrics?.sources?.footstep>0'),'real walking makes footstep dust',180);console.log('PARTICLE_FOOTSTEP_PASS',JSON.stringify(await sample()));
 await evaluate(`(()=>{const s=window.__ashTestGame.scene.getScenes(true)[0],v=s.volumePlanet,original=v.renderer.render;v.renderer.render=function(...args){window.__particleArgs=args;return original.apply(this,args);};window.__particleOriginal=original;window.__particleScene=s;return true;})()`);
 await until(()=>evaluate("window.__particleArgs?.[6]?.count>15"),'captured actual active particle buffer',400);
 await evaluate("(()=>{window.__particleScene.scene.pause();return true;})()");await wait(600);
 const boxes=await evaluate(`(()=>{const [c,,,,,,batch]=window.__particleArgs,b=batch.data,boxes=[];for(let i=0;i<batch.count;i++){const j=i*12,dx=b[j]-c.eye[0],dy=b[j+1]-c.eye[1],dz=b[j+2]-c.eye[2],dot=v=>v[0]*dx+v[1]*dy+v[2]*dz,z=dot(c.view),w=c.distance*(1-c.perspective)+z*c.perspective,s=c.scale/w,x=c.width/2+dot(c.right)*s,y=c.height/2-dot(c.up)*s,r=Math.max(2,b[j+6]*s/2+3);if(z>c.near&&x>=0&&x<c.width&&y>=0&&y<c.height)boxes.push([Math.round(x),Math.round(y),Math.ceil(r)]);}return boxes;})()`);assert.ok(boxes.length>8);const on=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,'02-same-frame-on.png'),Buffer.from(on.data,'base64'));
 await evaluate(`(()=>{const v=window.__particleScene.volumePlanet,a=[...window.__particleArgs];a[6]=null;window.__particleOriginal.apply(v.renderer,a);return true;})()`);await wait(250);const off=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,'03-same-frame-off.png'),Buffer.from(off.data,'base64'));
 const diff=await evaluate(`(async()=>{const read=async s=>{const i=new Image();i.src='data:image/png;base64,'+s;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);return x.getImageData(0,0,c.width,c.height).data;};const a=await read('${on.data}'),b=await read('${off.data}');const points=new Set();for(const [x,y,r] of ${JSON.stringify(boxes)})for(let yy=Math.max(0,y-r);yy<Math.min(800,y+r);yy++)for(let xx=Math.max(0,x-r);xx<Math.min(1280,x+r);xx++)points.add((yy*1280+xx)*4);let changed=0,peak=0;for(const i of points){const d=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);if(d>9)changed++;peak=Math.max(peak,d);}return {changed,peak,sampledPixels:points.size};})()`);assert.ok(diff.changed>60&&diff.peak>25,'world-space particle renderer changes real frame pixels');console.log('PARTICLE_PIXELS',JSON.stringify(diff));
 await evaluate(`(()=>{const s=window.__particleScene;s.volumePlanet.renderer.render=window.__particleOriginal;s.scene.resume();document.querySelector('[data-effect="particles"]').click();return true;})()`);
 const disabled=await until(async()=>{const p=await sample();return p?.cpu?.enabled===false&&p.gpu.drawn===0&&p.gpu.drawCalls===0&&p;},'actual graphics toggle clears pool and stops GPU pass',400);assert.equal(disabled.gl,0);await shot('04-toggle-off');
 await evaluate("document.querySelector('[data-effect=particles]').click()");const again=await until(async()=>{const p=await sample();return p?.cpu?.enabled&&p.gpu.drawCalls===1&&p.gpu.drawn>10&&p;},'actual particles resume',400);assert.equal(again.gl,0);await shot('05-toggle-on');
 assert.deepEqual(errors,[]);console.log('VOLUME_PARTICLES_PASS',JSON.stringify({active:before.cpu,gpu:before.gpu,diff,disabled:disabled.gpu,again:again.gpu,errors}));
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
