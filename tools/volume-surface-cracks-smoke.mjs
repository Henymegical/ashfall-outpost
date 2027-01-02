import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {projectPlanetPoint,makePlanetCamera,planetTangentBasis,planetScreenRay} from '../shared/simulation/planet-camera.js';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
import {createVolumePlayer,volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {vnorm,vscale,vadd,planetSurfaceRadius,volumeDepth,excavateVolume,sampleVolumeDensity,terraformVolumeSurface,vsub,vdot,vlength} from '../shared/simulation/planet-volume.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {volumeOverheadRock} from '../src/volume-camera-follow.js';
const perfOnly=process.env.VOLUME_CRACK_PERF==='1';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-surface-cracks-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'exostratum-volume-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png'};
const server=createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://localhost').pathname,f=resolve(root,'.'+decodeURIComponent(path==='/'?'/index.html':path));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}let data=await readFile(f);
 if(/[/\\]assets[/\\]index-[^/\\]+\.js$/.test(f))data=Buffer.from(data.toString('utf8').replace('gl_FragColor=vec4(floor(clamp(color,0.0,1.0)*96.0)/96.0,1.0);',perfOnly?'gl_FragColor=vec4(floor(clamp(color,0.0,1.0)*96.0)/96.0,1.0);':'gl_FragColor=vec4(uMode>.5?.35:.10,depth>34.?0.10:0.90,depth>34.?0.90:0.10,1.0);').replace(/new ([\w$]+)\.Game\(\{type:\1\.AUTO,parent:"game"/,'window.__ashTestGame=new $1.Game({type:$1.AUTO,parent:"game"'));
 res.setHeader('content-type',mime[extname(f)]||'application/octet-stream');res.end(data);
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const reserve=createServer();await new Promise(r=>reserve.listen(0,'127.0.0.1',r));const debugPort=reserve.address().port;await new Promise(r=>reserve.close(r));
const browser=spawn(chrome,['--headless=new',...(process.env.VOLUME_GPU_QA==='1'&&process.platform==='win32'?['--enable-gpu','--use-angle=d3d11']:[]),'--remote-debugging-port='+debugPort,'--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{stdio:'ignore',windowsHide:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let socket;
try{
 let port;for(let i=0;i<200;i++){try{const r=await fetch('http://127.0.0.1:'+debugPort+'/json/version');if(r.ok){port=debugPort;break;}}catch{}await wait(250);}
 assert.ok(port);if(process.env.VOLUME_GPU_QA==='1')await volumeBrowserGpu(port);const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});let id=0;const pending=new Map(),errors=[];
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);console.log('JSERROR',errors.at(-1));}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},60000).unref();});
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return "+expression+"})()");
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));return r.data;};
 const state=()=>get("({position:v.actor.position,frame:v.actor.frame,depth:v.world.radius-Math.hypot(...v.actor.position),yaw:v.yaw,camera:v.camera,travel:v.actor.travel,edits:v.world.edits.size,phase:s.snapshot?.phase,core:s.snapshot?.coreHealth,health:v.actor.health,units:s.units.map(p=>({kind:p.kind,x:p.x,y:p.y,powered:p.powered})),metrics:v.renderer.metrics,mode:s.volumeMode,status:document.querySelector('#game-status').textContent})");
 const until=async(fn,label,max=400)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};
 const press=async(code,down=true)=>call('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code:code.length===1?'Key'+code:code,key:code.length===1?code.toLowerCase():code,windowsVirtualKeyCode:code.length===1?code.charCodeAt(0):code==='Escape'?27:0});
 const tap=async(code)=>{await press(code);await wait(150);await press(code,false);await wait(130);};
 const pointer=async(p,type='mouseMoved',extra={})=>call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...extra});




 const replay=process.env.VOLUME_CRACK_REPLAY==='1'?{"position":[-432.6020314581979,-34.975328369487535,3080.5963184352017],"camera":{"eye":[-844.7304016804435,163.58569735965347,3454.296525285668],"view":[0.7069709124646224,-0.3426376060751744,-0.6187015434213919],"right":[-0.48966098309103023,-0.8683610198412485,-0.07862099502418246],"up":[0.5103177937004204,-0.3585367625827794,0.7816822495806047],"target":[-434.6872724509623,-35.14411416394777,3095.4496301012605],"width":1280,"height":800,"scale":770.6411368384298,"near":3,"far":4300,"yaw":-0.5235987755982988,"pitch":0.7853979799066575,"distance":580.0000000000002,"perspective":0.16}}:null;
 const seed=512,m=createMatch(0,seed,{volume:true}),p=addPlayer(m,'local'),n=vnorm([-.11,.07,1]),surface=planetSurfaceRadius(m.volumeWorld,n),frame=planetTangentBasis(vscale(n,surface));
 for(const [offset,radius] of [[45,28],[118,24]]){const normal=vnorm(vadd(vscale(n,surface),vscale(frame.right,offset)));for(const d of [0,12,24])excavateVolume(m.volumeWorld,vscale(normal,planetSurfaceRadius(m.volumeWorld,normal)-d),radius);}
 const hit=raycastVolume(m.volumeWorld,vscale(n,surface+60),vscale(n,-1),250),position=vadd(hit.point,vscale(n,2));
 const startPos=replay?.position??(process.env.VOLUME_CRACK_STATIC==='1'?[-444.81163447928543,118.0707210809208,3051.1477790405406]:position);assert.ok(volumeCanOccupy(m.volumeWorld,startPos));p.volumeActor=createVolumePlayer(m.volumeWorld,{position:startPos});m.solarClock=0;const raw=serializeVolumeMatch(m),world=m.volumeWorld;
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(location.origin===${JSON.stringify(base)})localStorage.setItem('ashfall.volume.v2.${seed}',${JSON.stringify(JSON.stringify(raw))});`});
 await call('Page.navigate',{url:base+'/?seed='+seed+(perfOnly?'':'&fog=off')});await until(()=>get('!!v.session&&!!s.snapshot&&v.renderer.metrics.chunks>=16'),'initial actual world',600);
 const read=()=>get('({position:[...v.actor.position],travel:v.actor.travel,depth:v.frameDepth,cut:v.camera.cutaway,camera:v.camera,chunks:v.renderer.metrics.chunks,foreground:v.renderer.metrics.foregroundChunks,ready:v.renderer.metrics.foregroundReady,gl:v.renderer.metrics.gl,health:v.actor.health})');
 const samples=[],baseTravel=(await read()).travel;
 async function probe(name){
 const r=await read();if(r.camera.interior||r.depth>30)return;
 const pix=await evaluate(`(()=>{const s=window.__ashTestGame.scene.getScenes(true)[0],v=s.volumePlanet,c=v.canvas,gl=c.getContext('webgl'),w=c.width,h=c.height,a=new Uint8Array(w*h*4);s.scene.pause();const fixed=${JSON.stringify(replay)},cam=JSON.parse(JSON.stringify({...v.camera,...(fixed?.camera??{})})),pos=fixed?.position??[...v.actor.position];v.renderer.update(pos,cam);v.renderer.render({...cam,starShadows:false},pos,[],[],null,[],null,[],null);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,a);window.__crackMeshes=v.renderer.surfaceDepthGeometry.meshes;
  const hits=[];for(const kind of ['non-ground','far-only']){const mask=new Uint8Array(w*h),queue=new Int32Array(w*h);
   for(let y=8;y<h-8;y++)for(let x=8;x<w-8;x++){const q=((h-1-y)*w+x)*4,g=a[q+1],b=a[q+2],red=a[q];if(kind==='non-ground'?!(g>180&&b<70):(g>180&&b<70&&red>65))mask[y*w+x]=1;}
   for(let i=0;i<mask.length;i++)if(mask[i]){let first=0,last=0,n=0,sx=0,sy=0,xx=0,yy=0,xy=0;mask[i]=0;queue[last++]=i;while(first<last){const q=queue[first++],x=q%w,y=Math.floor(q/w);n++;sx+=x;sy+=y;xx+=x*x;yy+=y*y;xy+=x*y;for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){const a=x+k,b=y+j;if(a<0||a>=w||b<0||b>=h)continue;const t=b*w+a;if(mask[t]){mask[t]=0;queue[last++]=t;}}}if(n<12||n>w*h*.08)continue;const u=xx/n-(sx/n)**2,v=yy/n-(sy/n)**2,z=xy/n-sx*sy/n**2,disc=Math.sqrt((u-v)**2+4*z*z),hi=(u+v+disc)/2,lo=(u+v-disc)/2,length=Math.sqrt(Math.max(0,hi)*12),aspect=Math.sqrt(hi/Math.max(1,lo));if(length<35||aspect<5)continue;const points=[];for(let j=0;j<last;j+=Math.max(1,Math.floor(last/10))){const q=queue[j];points.push([q%w,Math.floor(q/w)]);}hits.push({kind,pixels:n,length,aspect,points});}
  }const image=c.toDataURL();s.scene.resume();return {w,h,hits,image,cam,pos};})()`);
 const results=[];for(const h of pix.hits){let real=0;for(const [x,y] of h.points){const c=pix.cam,ray=planetScreenRay(c,x*c.width/pix.w,y*c.height/pix.h),near=vadd(ray.origin,vscale(ray.direction,c.near/Math.max(.001,vdot(ray.direction,c.view)))),hit=raycastVolume(world,near,ray.direction,1800);if(hit&&volumeDepth(world,hit.point)<18)real++;}if(real>=h.points.length*.6){const [x,y]=h.points[Math.floor(h.points.length/2)],c=pix.cam,ray=planetScreenRay(c,x*c.width/pix.w,y*c.height/pix.h),near=vadd(ray.origin,vscale(ray.direction,c.near/Math.max(.001,vdot(ray.direction,c.view)))),hit=raycastVolume(world,near,ray.direction,1800);results.push({...h,real,worldHit:hit?.point,ray:{o:near,d:ray.direction}});}}
 if(results.length){
 const rays=results.map(q=>q.ray);const matched=await evaluate(`(()=>{const meshes=window.__crackMeshes??[],rays=${JSON.stringify(rays)},dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],sub=(a,b)=>a.map((x,i)=>x-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];return rays.map(({o,d})=>{let nearest=[Infinity,Infinity,Infinity];for(const m of meshes){if(m.mode>2)continue;const p=m.positions,k=Math.round(m.mode);for(let i=0;i<p.length;i+=9){const a=[p[i],p[i+1],p[i+2]],b=[p[i+3],p[i+4],p[i+5]],c=[p[i+6],p[i+7],p[i+8]],e=sub(b,a),f=sub(c,a),h=cross(d,f),det=dot(e,h);if(Math.abs(det)<1e-8)continue;const q=sub(o,a),u=dot(q,h)/det;if(u<0||u>1)continue;const r=cross(q,e),v=dot(d,r)/det;if(v<0||u+v>1)continue;const t=dot(f,r)/det;if(t>0&&t<nearest[k])nearest[k]=t;}}return nearest.map(v=>Number.isFinite(v)?v:null);});})()`);
 for(let i=0;i<results.length;i++)results[i].renderedHits=matched[i];
 }
 const row={name,travel:r.travel-baseTravel,position:pix.pos,camera:pix.cam,depth:r.depth,chunks:r.chunks,gl:r.gl,results};samples.push(row);console.log('CRACK_FRAME',JSON.stringify(row));if(results.length)await writeFile(join(out,name+'.png'),Buffer.from(pix.image.split(',')[1],'base64'));
 }
 if(perfOnly){await wait(2500);await pointer({x:650,y:500},'mousePressed',{button:'middle',buttons:4,clickCount:1});await pointer({x:650,y:150},'mouseMoved',{button:'middle',buttons:4});await pointer({x:650,y:150},'mouseReleased',{button:'middle',buttons:0,clickCount:1});await until(()=>get('v.camera.pitch<.3'),'low-angle horizon');await evaluate(`(()=>{window.__perfFrames=[];window.__perfActive=true;let last=performance.now();function sample(t){if(!window.__perfActive)return;window.__perfFrames.push(t-last);last=t;requestAnimationFrame(sample);}requestAnimationFrame(sample);})()`);for(let turn=0;turn<8;turn++){await pointer({x:650,y:400},'mousePressed',{button:'middle',buttons:4,clickCount:1});for(let i=1;i<=16;i++){await pointer({x:650-i*15,y:400},'mouseMoved',{button:'middle',buttons:4});await wait(20);}await pointer({x:410,y:400},'mouseReleased',{button:'middle',buttons:0,clickCount:1});await wait(250);}const raw=await evaluate(`(()=>{window.__perfActive=false;return window.__perfFrames.slice(1);})()`),sorted=[...raw].sort((a,b)=>a-b),q=f=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*f))];const report={frames:raw.length,median:q(.5),p95:q(.95),p99:q(.99),max:q(1),over50:raw.filter(x=>x>50).length,over100:raw.filter(x=>x>100).length};console.log('ORBIT_PERF',JSON.stringify(report));await writeFile(join(out,'perf.json'),JSON.stringify(report));assert.deepEqual(errors,[]);}else{
 for(let i=0;i<6;i++){await probe('stationary-'+i);await wait(250);}
 if(process.env.VOLUME_CRACK_HORIZON!=='1'&&process.env.VOLUME_CRACK_STATIC!=='1'&&!replay)for(const key of ['W','W','D','D','S','S','A','A']){await press(key);for(let i=0;i<3;i++){await wait(500);await probe('walk-'+samples.length);}await press(key,false);await wait(100);}
 for(let i=0;i<4;i++){await probe('settled-'+i);await wait(350);}
 if(process.env.VOLUME_CRACK_HORIZON==='1'){
 await pointer({x:650,y:500},'mousePressed',{button:'middle',buttons:4,clickCount:1});await pointer({x:650,y:150},'mouseMoved',{button:'middle',buttons:4});await pointer({x:650,y:150},'mouseReleased',{button:'middle',buttons:0,clickCount:1});
 await until(()=>get('v.camera.pitch<.3'),'low-angle horizon');
 for(let i=0;i<5;i++){await pointer({x:650,y:400},'mousePressed',{button:'middle',buttons:4,clickCount:1});await pointer({x:420,y:400},'mouseMoved',{button:'middle',buttons:4});await pointer({x:420,y:400},'mouseReleased',{button:'middle',buttons:0,clickCount:1});for(let j=0;j<4;j++){await wait(100);await probe('horizon-'+i+'-'+j);}}
 }else if(replay){for(let i=0;i<10;i++){await wait(300);await probe('replay-'+i);}}else if(process.env.VOLUME_CRACK_STATIC==='1'){for(let i=0;i<4;i++){await pointer({x:650,y:420},'mousePressed',{button:'middle',buttons:4,clickCount:1});await pointer({x:840,y:420},'mouseMoved',{button:'middle',buttons:4});await pointer({x:840,y:420},'mouseReleased',{button:'middle',buttons:0,clickCount:1});await wait(1000);await probe('rotate-'+i);}}else assert.ok(samples.length>=12&&Math.max(...samples.map(q=>q.travel))>80);assert.deepEqual(errors,[]);await writeFile(join(out,'cracks.json'),JSON.stringify(samples));const result={frames:samples.length,travel:Math.max(...samples.map(q=>q.travel)),nonGround:samples.flatMap(s=>s.results).filter(q=>q.kind==='non-ground').length,farOnly:samples.flatMap(s=>s.results).filter(q=>q.kind==='far-only').length};console.log('CRACK_RESULT',JSON.stringify(result));if(process.env.VOLUME_CRACK_EXPECT_FIXED==='1')assert.equal(result.nonGround,0,'no visible elongated non-surface region over a real physical surface');}
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
