import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-star-video-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'exostratum-volume-'));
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
 let port;for(let i=0;i<80;i++){try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];if(port)break;}catch{}await wait(250);}
 assert.ok(port);if(process.env.VOLUME_GPU_QA==='1')await volumeBrowserGpu(port);const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});let id=0;const pending=new Map(),errors=[];let recording=null;
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Page.screencastFrame'){const p=m.params;if(recording)recording.push({data:p.data,time:p.metadata.timestamp??Date.now()/1000});void call('Page.screencastFrameAck',{sessionId:p.sessionId});}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);console.log('JSERROR',errors.at(-1));}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},60000).unref();});
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return "+expression+"})()");
 const state=()=>get("({position:v.actor.position,frame:v.actor.frame,depth:v.world.radius-Math.hypot(...v.actor.position),yaw:v.yaw,camera:v.camera,travel:v.actor.travel,edits:v.world.edits.size,units:s.units.map(p=>({kind:p.kind,x:p.x,y:p.y,powered:p.powered})),metrics:v.renderer.metrics,mode:s.volumeMode,status:document.querySelector('#game-status').textContent})");
 const until=async(fn,label,max=400)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 // Record the live browser compositor; keep actual timestamps, no simulated motion.
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 const m=createMatch(0,7);addPlayer(m,'local');const raw=serializeVolumeMatch(m);
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`const phase=new URL(location.href).searchParams.get('lightQA');if(phase!==null&&!sessionStorage.getItem('video-fixture-'+phase)){const save=${JSON.stringify(raw)};save.solarClock=Number(phase);localStorage.setItem('ashfall.volume.v2.7',JSON.stringify(save));sessionStorage.setItem('video-fixture-'+phase,'1');}`});
 async function open(clock){await call('Page.navigate',{url:base+'/?seed=7&lightQA='+clock});await until(async()=>{const p=await state();return p?.metrics?.chunks>=35&&await get('v.session&&s.snapshot&&v.natureMetrics?.views>100')&&p.metrics.starShadow&&p.camera.starDirection&&p;},'recording world ready',700);await wait(700);}
 async function drag(from,to,steps=8,delay=330){await call('Input.dispatchMouseEvent',{type:'mousePressed',x:from[0],y:from[1],button:'middle',buttons:4,clickCount:1});for(let i=1;i<=steps;i++){await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:from[0]+(to[0]-from[0])*i/steps,y:from[1]+(to[1]-from[1])*i/steps,buttons:4});await wait(delay);}await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:to[0],y:to[1],button:'middle',buttons:0,clickCount:1});}
 async function record(name,body){recording=[];await call('Page.startScreencast',{format:'jpeg',quality:92,maxWidth:1280,maxHeight:800,everyNthFrame:1});await wait(500);await body();await wait(500);await call('Page.stopScreencast');const frames=recording;recording=null;assert.ok(frames.length>4,'actual browser frames');const dir=join(out,name);await mkdir(dir,{recursive:true});let list='';for(let i=0;i<frames.length;i++){const f=String(i).padStart(5,'0')+'.jpg';await writeFile(join(dir,f),Buffer.from(frames[i].data,'base64'));const duration=i+1<frames.length?Math.max(.025,frames[i+1].time-frames[i].time):.35;list+=`file '${f}'\nduration ${duration.toFixed(5)}\n`;}list+=`file '${String(frames.length-1).padStart(5,'0')}.jpg'\n`;await writeFile(join(dir,'frames.txt'),list);console.log('RECORDED',name,frames.length,'unique compositor frames over',frames.at(-1).time-frames[0].time,'seconds');}
 await open(385000);await record('sunset-orbit',async()=>{await wait(1200);await drag([640,425],[640,190],8,350);await wait(1600);await drag([640,360],[815,360],8,350);await wait(1100);await drag([640,360],[465,360],8,350);await wait(1400);});
 for(const [name,clock] of [['day',0],['night',720000]]){await open(clock);await record(name,async()=>{await wait(800);await drag([640,410],[770,410],6,400);await wait(600);await drag([640,410],[510,410],6,400);await wait(800);});}
 assert.deepEqual(errors,[]);console.log('REAL_VIDEO_CAPTURE_PASS');
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
