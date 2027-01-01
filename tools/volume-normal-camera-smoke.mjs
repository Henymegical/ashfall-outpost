import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {createPlanetVolume,vadd,vscale,vnorm,vsub,vdot,vlength} from '../shared/simulation/planet-volume.js';
import {physicalVolumeGridGround,VOLUME_GRID_SPAWN} from '../shared/simulation/volume-grid.js';
import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'ore',out=resolve('.dot-reports/volume-normal-camera-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'exostratum-volume-fog-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png'};
const server=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://localhost').pathname,f=resolve(root,'.'+decodeURIComponent(path==='/'?'/index.html':path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}let data=await readFile(f);if(/[/\\]assets[/\\]index-[^/\\]+\.js$/.test(f))data=Buffer.from(data.toString('utf8').replace(/new ([\w$]+)\.Game\(\{type:\1\.AUTO,parent:"game"/,'window.__ashTestGame=new $1.Game({type:$1.AUTO,parent:"game"'));res.setHeader('content-type',mime[extname(f)]||'application/octet-stream');res.end(data);}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const reserve=createServer();await new Promise(r=>reserve.listen(0,'127.0.0.1',r));const debugPort=reserve.address().port;await new Promise(r=>reserve.close(r));
const browser=spawn(chrome,['--headless=new','--remote-debugging-port='+debugPort,'--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{stdio:['ignore','ignore','pipe'],windowsHide:true});
browser.stderr.on('data',d=>{const s=String(d);if(/DevTools listening|FATAL|error while loading/i.test(s))console.log('CHROME',s.slice(0,400));});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let socket;
try{
 let port;for(let i=0;i<200;i++){try{const r=await fetch('http://127.0.0.1:'+debugPort+'/json/version');if(r.ok){port=debugPort;break;}}catch(e){if(i===0||i===199)console.log('CDP_WAIT',e.cause?.code??e.message);}await wait(250);}assert.ok(port);
 const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});let id=0;const pending=new Map(),errors=[];
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);console.log('JSERROR',errors.at(-1));}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},60000).unref();});
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const until=async(fn,label,max=200)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));return r.data;};

 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.navigate',{url:base+'/?seed=7'});
 const state=()=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v?.session||!s.snapshot)return null;return {camera:v.camera,rig:v.devCamera,position:v.actor.position,frame:v.actor.frame,travel:v.actor.travel,surfaceDepth:v.surfaceDepthMetrics,gl:s.game.renderer.gl.getError(),reset:!!document.querySelector('#volume-camera-reset'),dev:!!document.querySelector('#volume-dev-camera')}})()");
 const initial=await until(async()=>{const p=await state();return p?.surfaceDepth?.active&&p;},'normal actual surface',500);assert.ok(initial.rig.enabled&&initial.rig.normal&&initial.reset&&!initial.dev);assert.ok(Math.abs(initial.camera.pitch-Math.PI/4)<.02);await shot('01-normal-default');
 const pointer=async(p,type='mouseMoved',extra={})=>call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...extra});
 const a={x:640,y:390},b={x:900,y:235};await pointer(a,'mousePressed',{button:'middle',buttons:4,clickCount:1});await pointer(b,'mouseMoved',{buttons:4});await pointer(b,'mouseReleased',{button:'middle',buttons:0,clickCount:1});
 const low=await until(async()=>{const p=await state();return p?.camera.pitch<.3&&Math.abs(p.rig.yawOffset-p.rig.targetYaw)<.01&&p;},'free orbit without enabling developer toggle',500);assert.equal(low.gl,0);assert.ok(low.surfaceDepth.active);await shot('02-normal-free-low');
 const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;return "+expression+"})()");
 // Select a real basic build slot and use the exact camera-ground pick, not
 // an injected build command. Verify the authoritative unit arrives at that
 // physical cell while the camera remains at its freely rotated low angle.
 await call('Input.dispatchKeyEvent',{type:'keyDown',key:'2',code:'Digit2',windowsVirtualKeyCode:50});
 await call('Input.dispatchKeyEvent',{type:'keyUp',key:'2',code:'Digit2',windowsVirtualKeyCode:50});
 await until(()=>get('s.building==="belt"'),'ordinary belt selection at free angle',300);
 const world=createPlanetVolume(7);let candidate=null;
 for(let y=VOLUME_GRID_SPAWN.y-128;y<=VOLUME_GRID_SPAWN.y+128&&!candidate;y+=32)for(let x=VOLUME_GRID_SPAWN.x-128;x<=VOLUME_GRID_SPAWN.x+128;x+=32){
  const q=projectPlanetPoint(low.camera,physicalVolumeGridGround(world,x+16,y+16,{accurate:true}));
  if(!q||q.x<110||q.x>1170||q.y<170||q.y>670)continue;
  const cell=await get("(()=>{const c=s.getCell("+JSON.stringify(q)+");return c&&!s.placementError(c)&&c.x==="+x+"&&c.y==="+y+"?c:null;})()");
  if(cell){candidate={q,cell};break;}
 }
 assert.ok(candidate,'legal build on actual ground at low orbit');
 await pointer(candidate.q);await shot('02b-free-camera-build-preview');await pointer(candidate.q,'mousePressed',{button:'left',clickCount:1});await pointer(candidate.q,'mouseReleased',{button:'left',clickCount:1});
 await until(()=>get("s.units.some(u=>u.kind==='belt'&&u.x==="+candidate.cell.x+"&&u.y==="+candidate.cell.y+")"),'actual authoritative belt at selected cell',400);
 await shot('02c-free-camera-built');
 // A build acknowledgement may clear placement before Escape. In that case
 // Escape legitimately opens the terminal; resume instead of testing motion
 // against a paused world. The game behavior is checked independently.
 const esc=async()=>{await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});};
 await esc();await wait(350);if(await get('v.menuOpen')){await evaluate('document.querySelector("#pause-close").click()');await until(()=>get('!v.menuOpen'),'resume after legitimate pause',100);}await until(()=>get('!s.building&&!v.menuOpen'),'placement cancelled and ordinary input available',150);console.log('VOLUME_NORMAL_CAMERA_BUILD_PASS',JSON.stringify(candidate.cell));
 const heading=vadd(vscale(low.frame.forward,Math.cos(low.camera.yaw)),vscale(low.frame.right,-Math.sin(low.camera.yaw))),key=async(k,down)=>call('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code:'Key'+k,key:k.toLowerCase(),windowsVirtualKeyCode:k.charCodeAt(0)});
 await key('W',true);let moved=await until(async()=>{const p=await state();return p?.travel>low.travel+22&&p;},'actual camera-relative movement',300);await key('W',false);const delta=vsub(moved.position,low.position),flat=vsub(delta,vscale(low.frame.up,vdot(delta,low.frame.up)));assert.ok(vdot(vnorm(flat),vnorm(heading))>.75,'W follows currently displayed free view');await shot('03-camera-relative-motion');
 await evaluate("document.querySelector('#volume-camera-reset').click()");const reset=await until(async()=>{const p=await state();return p?.rig.enabled&&Math.abs(p.rig.yawOffset)<.001&&Math.abs(p.rig.pitchOffset)<.001&&p;},'reset smooth return to standard camera',500);assert.ok(Math.abs(reset.camera.pitch-Math.PI/4)<.03);await shot('04-reset-camera');
 await evaluate("document.querySelector('#touch-controls-toggle').click()");await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
 const touch=await evaluate("(()=>{const r=document.querySelector('.volume-touch-orbit').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");assert.ok(touch.x>0&&touch.y>0);
 const startTouch={x:touch.x,y:touch.y,id:1},endTouch={x:touch.x-85,y:touch.y+55,id:1};
 await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[startTouch]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[endTouch]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 const turned=await until(async()=>{const p=await state();return Math.abs(p.rig.yawOffset)>.3&&p;},'actual touch orbit pad',300);await shot('05-touch-orbit');assert.equal(turned.gl,0);assert.deepEqual(errors,[]);console.log('VOLUME_NORMAL_CAMERA_PASS',JSON.stringify({initial:{pitch:initial.camera.pitch,yaw:initial.camera.yaw},low:{pitch:low.camera.pitch,yaw:low.camera.yaw},moveAlignment:vdot(vnorm(flat),vnorm(heading)),reset:{pitch:reset.camera.pitch,yaw:reset.camera.yaw},touch:turned.rig.yawOffset,errors}));
 }finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
