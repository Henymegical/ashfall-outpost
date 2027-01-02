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
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-star-wedge-'+label),chrome=process.env.CHROME_PATH;
if(!chrome||!/^[-\w]+$/.test(label))throw Error('CHROME_PATH and safe label required');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'exostratum-volume-'));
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




 const seed=512,m=createMatch(0,seed,{volume:true}),p=addPlayer(m,'local'),n=vnorm([-.11,.07,1]),surface=planetSurfaceRadius(m.volumeWorld,n);
 if(process.env.VOLUME_WEDGE_SURFACE!=='1')for(const d of [0,12,28])assert.ok(excavateVolume(m.volumeWorld,vscale(n,surface-d),28).changed>0);
 const hit=raycastVolume(m.volumeWorld,vscale(n,surface+60),vscale(n,-1),250),position=vadd(hit.point,vscale(n,2));
 assert.ok(volumeCanOccupy(m.volumeWorld,position));p.volumeActor=createVolumePlayer(m.volumeWorld,{position});m.solarClock=21.3/24*1440000;const raw=serializeVolumeMatch(m);
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(location.origin===${JSON.stringify(base)})localStorage.setItem('ashfall.volume.v2.${seed}',${JSON.stringify(JSON.stringify(raw))});`});
 await call('Page.navigate',{url:base+'/?seed='+seed+'&fog=off'});await until(()=>get('!!v.session&&!!s.snapshot&&v.renderer.metrics.chunks>=28&&v.natureViews.size>80'),'prepared actual deep open excavation',800);
 await pointer({x:650,y:420},'mousePressed',{button:'middle',buttons:4,clickCount:1});await pointer({x:930,y:380},'mouseMoved',{button:'middle',buttons:4});await pointer({x:930,y:380},'mouseReleased',{button:'middle',buttons:0,clickCount:1});await wait(1700);
 const rows=[];
 for(const min of (process.env.VOLUME_WEDGE_QUICK==='1'?[1200,1320,0,120]:[1200,1260,1320,1380,0,60,120,180])){
  await evaluate(`(()=>{const n=document.querySelector('#volume-solar-phase');n.value=${min};n.dispatchEvent(new Event('input',{bubbles:true}));const r=document.querySelector('#volume-solar-rate');r.value=0;r.dispatchEvent(new Event('input',{bubbles:true}));})()`);await wait(1600);
  const a=await get('({depth:v.frameDepth,cut:v.camera.cutaway,interior:!!v.camera.interior,active:v.renderer.metrics.starShadow.active,receiver:v.phaserStarShadow?.metrics.active,position:v.actor.position,star:v.camera.starDirection,gl:v.renderer.metrics.gl,shadow:v.renderer.metrics.starShadow})');
  if(!a.active)continue;await shot('phase-'+min+'-game');
  const frames=await evaluate(`(async()=>{const s=window.__ashTestGame.scene.getScenes(true)[0],v=s.volumePlanet,c=v.camera,casters=v.renderer.shadowGeometry?.casters??null,position=[...v.actor.position],des=v.caveBillboards??[],field=v.surfaceLightField??null;s.scene.pause();const render=enabled=>{v.renderer.render({...c,starShadows:enabled},position,[],des,field,[],null,[],casters);return v.canvas.toDataURL();};const on=render(true),off=render(false);s.scene.resume();
   const decode=async data=>{const img=new Image();img.src=data;await img.decode();const cn=document.createElement('canvas');cn.width=img.width;cn.height=img.height;const g=cn.getContext('2d');g.drawImage(img,0,0);return {w:cn.width,h:cn.height,p:g.getImageData(0,0,cn.width,cn.height).data};};
   const a=await decode(on),b=await decode(off),w=a.w,h=a.h,mask=new Uint8Array(w*h),queue=new Int32Array(w*h);let dark=0;
   for(let i=0;i<mask.length;i++){const j=i*4,delta=b.p[j]+b.p[j+1]+b.p[j+2]-a.p[j]-a.p[j+1]-a.p[j+2];if(delta>18){mask[i]=1;dark++;}}
   const thin=[];for(let i=0;i<mask.length;i++)if(mask[i]){let first=0,last=0,n=0,sx=0,sy=0,xx=0,yy=0,xy=0;mask[i]=0;queue[last++]=i;while(first<last){const q=queue[first++],x=q%w,y=Math.floor(q/w);n++;sx+=x;sy+=y;xx+=x*x;yy+=y*y;xy+=x*y;for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){const a=x+k,b=y+j;if(a<0||a>=w||b<0||b>=h)continue;const t=b*w+a;if(mask[t]){mask[t]=0;queue[last++]=t;}}}if(n<=200)continue;const u=xx/n-(sx/n)**2,v=yy/n-(sy/n)**2,z=xy/n-sx*sy/n**2,disc=Math.sqrt((u-v)**2+4*z*z),hi=(u+v+disc)/2,lo=(u+v-disc)/2,length=Math.sqrt(Math.max(0,hi)*12),aspect=Math.sqrt(hi/Math.max(1,lo));if(length>=100&&aspect>=6)thin.push({pixels:n,length,aspect});}
   let stipple=0;const lum=(x,y)=>{const j=(y*w+x)*4;return (b.p[j]+b.p[j+1]+b.p[j+2])/3;};for(let y=Math.floor(h*.77);y<h-1;y++)for(let x=1;x<Math.floor(w*.216);x++){const vals=[];for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++)vals.push(lum(x+k,y+j));vals.sort((a,b)=>a-b);if(Math.abs(lum(x,y)-vals[4])>20)stipple++;}
   return {on,off,stats:{dark,thin,stipple,w,h}};})()`);
  for(const [name,data] of Object.entries({on:frames.on,off:frames.off}))await writeFile(join(out,'phase-'+min+'-'+name+'.png'),Buffer.from(data.split(',')[1],'base64'));
  const row={min,...a,...frames.stats};rows.push(row);console.log('WEDGE_PHASE',JSON.stringify(row));if(process.env.VOLUME_WEDGE_EXPECT_FIXED==='1'){assert.ok(row.dark>1000,'real stellar shadows still affect terrain');if(process.env.VOLUME_WEDGE_SURFACE!=='1'&&[1320,0,120].includes(min))assert.deepEqual(row.thin,[],'no elongated false wedge in the known deep excavation');}
 }
 assert.ok(rows.length>=4);assert.deepEqual(errors,[]);await writeFile(join(out,'wedge-metrics.json'),JSON.stringify(rows));console.log('WEDGE_PASS',rows.length);
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
