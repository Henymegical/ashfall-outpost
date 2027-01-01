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
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {createVolumePlayer} from '../shared/simulation/planet-volume-player.js';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-local-flora-'+label),chrome=process.env.CHROME_PATH;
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
 console.log('browser launched');let port;for(let i=0;i<80;i++){try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];if(port)break;}catch{}await wait(250);}
 assert.ok(port);if(process.env.VOLUME_GPU_QA==='1')await volumeBrowserGpu(port);console.log('CDP ready');const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});let id=0;const pending=new Map(),errors=[];
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.consoleAPICalled'&&['warning','error'].includes(m.params.type)){console.log('CONSOLE',m.params.args.map(a=>a.value??a.description).join(' '));}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);console.log('JSERROR',errors.at(-1));}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},60000).unref();});
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return "+expression+"})()");
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 const state=()=>get("({position:v.actor.position,frame:v.actor.frame,depth:v.world.radius-Math.hypot(...v.actor.position),camera:v.camera,travel:v.actor.travel,edits:v.world.edits.size,units:s.units.map(p=>({kind:p.kind,x:p.x,y:p.y,powered:p.powered})),metrics:v.renderer.metrics,mode:s.volumeMode,status:document.querySelector('#game-status').textContent})");
 const until=async(fn,label,max=400)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;if(process.env.VOLUME_PARTICLE_DIAG==='1'&&i%40===0)console.log('PARTICLE_WAIT',label,JSON.stringify(await get('({ready:!!v.session,units:s.units?.map(u=>({kind:u.kind,powered:u.powered,hasAnchor:!!u.volumeLastPoint})),cpu:v.particleMetrics,depth:v.frameDepth})')));await wait(120);}throw Error('Timeout '+label);};
 const press=async(code,down=true)=>call('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code:code.length===1?'Key'+code:code,key:code.length===1?code.toLowerCase():code,windowsVirtualKeyCode:code.length===1?code.charCodeAt(0):code==='Escape'?27:0});
 const tap=async(code)=>{await press(code);await press(code,false);await wait(130);};
 const pointer=async(p,type='mouseMoved',extra={})=>call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...extra});
 const cave=process.env.VOLUME_FLORA_CAVE==='1',seed=cave?7:4,source=cave?8:7;
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 if(cave){const match=createMatch(0,seed,{volume:true}),player=addPlayer(match,'local');player.volumeActor=createVolumePlayer(match.volumeWorld,{position:match.volumeWorld.mouth.tunnel.at(-1)});const raw=serializeVolumeMatch(match);await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('caveFloraFixture')){localStorage.setItem('ashfall.volume.v2.7',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('caveFloraFixture','1');}`});}
 await call('Page.navigate',{url:base+'/?seed='+seed});
 const loaded=await until(()=>get(cave?'v.session&&v.particleMetrics?.caveFloraEmitters>0&&v.camera?.cutaway>.8&&({flora:v.particleMetrics.caveFloraEmitters,cpu:v.particleMetrics,gl:v.renderer.metrics.gl})':'v.session&&v.particleMetrics?.floraEmitters>=3&&v.camera?.cutaway<.05&&({flora:v.particleMetrics.floraEmitters,cpu:v.particleMetrics,gl:v.renderer.metrics.gl})'),cave?'naturally generated cave flora':'ordinary seed with living flora',800);assert.equal(loaded.gl,0);
 await evaluate(`(()=>{const s=window.__ashTestGame.scene.getScenes(true)[0],v=s.volumePlanet,original=v.renderer.render;v.renderer.render=function(...args){window.__floraArgs=args;return original.apply(this,args);};window.__floraOriginal=original;window.__floraScene=s;return true;})()`);
 const sourceBoxes=()=>evaluate(`(()=>{const a=window.__floraArgs;if(!a?.[6])return [];const [c,,,,,,batch]=a,b=batch.data,boxes=[];for(let i=0;i<batch.count;i++){if(batch.sourceIds[i]!==${source})continue;const j=i*12,dx=b[j]-c.eye[0],dy=b[j+1]-c.eye[1],dz=b[j+2]-c.eye[2],dot=v=>v[0]*dx+v[1]*dy+v[2]*dz,z=dot(c.view),w=c.distance*(1-c.perspective)+z*c.perspective,s=c.scale/w,x=c.width/2+dot(c.right)*s,y=c.height/2-dot(c.up)*s,r=Math.max(3,b[j+6]*s/2+4);if(z>c.near&&x>=195&&x<=1085&&y>=170&&y<=570&&b[j+7]>.35)boxes.push([Math.round(x),Math.round(y),Math.ceil(r),b[j+7]]);}return boxes;})()`);
 // Do not mistake particles hidden under the interface or behind the terrain
 // for a visible plant. Require multiple optically mature candidates inside
 // the real screen's clear gameplay region before comparing the same frame.
 const boxes=await until(async()=>{const q=await sourceBoxes();return q.length>=(cave?3:5)&&q;},'visible-area flora candidates',800);await evaluate('(()=>{window.__floraScene.scene.pause();return true;})()');await wait(300);const actualBoxes=await sourceBoxes();assert.ok(actualBoxes.length>=3);await writeFile(join(out,'source-boxes.json'),JSON.stringify(actualBoxes));
 const captured=async name=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,name+'.png'),Buffer.from(r.data,'base64'));return r.data;};
 await evaluate(`(()=>{const v=window.__floraScene.volumePlanet,a=[...window.__floraArgs],p=a[6],ids=Array.from(p.sourceIds).map((s,i)=>s===${source}?i:-1).filter(i=>i>=0),data=new Float32Array(ids.length*12);for(let i=0;i<ids.length;i++)data.set(p.data.subarray(ids[i]*12,ids[i]*12+12),i*12);a[6]={data,sourceIds:new Uint8Array(ids.length).fill(${source}),count:ids.length,caveCount:${cave}?ids.length:0,surfaceCount:${cave}?0:ids.length};window.__floraOriginal.apply(v.renderer,a);return true;})()`);await wait(250);const on=await captured('01-local-flora');
 await evaluate(`(()=>{const v=window.__floraScene.volumePlanet,a=[...window.__floraArgs];a[6]=null;window.__floraOriginal.apply(v.renderer,a);return true;})()`);await wait(250);const off=await captured('02-no-local-flora');
 const diff=await evaluate(`(async()=>{const read=async s=>{const i=new Image();i.src='data:image/png;base64,'+s;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);return x.getImageData(0,0,c.width,c.height).data;};const a=await read('${on}'),b=await read('${off}'),points=new Set();for(const [x,y,r] of ${JSON.stringify(actualBoxes)})for(let yy=Math.max(0,y-r);yy<Math.min(800,y+r);yy++)for(let xx=Math.max(0,x-r);xx<Math.min(1280,x+r);xx++)points.add((yy*1280+xx)*4);let changed=0,peak=0;for(const i of points){const d=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);if(d>9)changed++;peak=Math.max(peak,d);}return {changed,peak,boxes:${actualBoxes.length}};})()`);
 console.log('VOLUME_LOCAL_FLORA_PIXELS',JSON.stringify({seed,cave,loaded,diff,errors}));assert.ok(diff.changed>12&&diff.peak>25,'actual local spores visibly change the unoccluded gameplay area');assert.deepEqual(errors,[]);

}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
