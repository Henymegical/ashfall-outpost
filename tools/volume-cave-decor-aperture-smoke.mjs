import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'ore',out=resolve('.dot-reports/volume-cave-decor-aperture-'+label),chrome=process.env.CHROME_PATH;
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


 const raw=JSON.parse(await readFile(process.argv[4],'utf8'));
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('notesFixture')){localStorage.setItem('ashfall.volume.v2.${raw.seed}',${JSON.stringify(JSON.stringify(raw))});sessionStorage.setItem('notesFixture','1');}`});await call('Page.navigate',{url:base+'/?seed='+raw.seed+'&caveCamera=cut'});
 const get=expression=>evaluate("(()=>{const s=window.__ashTestGame?.scene.getScenes(true)[0],v=s?.volumePlanet;if(!v)return null;return "+expression+"})()");
 const metrics=()=>get('({position:[...v.actor.position],grounded:v.actor.grounded,depth:v.frameDepth,notes:v.caveMapMetrics?.notes,gl:v.renderer.metrics.gl})');
 const ready=async()=>await until(async()=>{const r=await metrics();return r?.grounded&&r.depth>100&&r;},'actual deep notebook and grounded actor',400);
 const pre=await ready();await until(()=>get('v.caveDecorMetrics?.visible>0&&v.renderer.aperture'),'connected cave',400);
 const probe=()=>get(`({cut:v.camera.cutaway,entries:v.caveBillboards.map(p=>{const c=v.camera,rel=p.point.map((a,i)=>a-c.eye[i]),dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0),z=dot(rel,c.view),w=c.distance*(1-c.perspective)+z*c.perspective;return {id:p.id,type:p.type,x:Math.round(c.width/2+dot(rel,c.right)*c.scale/w),y:Math.round(c.height/2-dot(rel,c.up)*c.scale/w),opacity:p.opacity,ray:v.renderer.isSectionVisible(p.point,c,true),depth:Math.round(Math.hypot(...p.point))};})})`);
 const frames=[];
 for(let rotate=0;rotate<4;rotate++){
  if(rotate){await call('Input.dispatchKeyEvent',{type:'keyDown',key:'q',code:'KeyQ',windowsVirtualKeyCode:81});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'q',code:'KeyQ',windowsVirtualKeyCode:81});await until(()=>get('Math.abs(v.orbit.yaw-v.orbit.target)<.1'),'real 90 degree orbit',400);}
  await until(()=>get('v.camera.cutaway>.98&&v.renderer.aperture?.mask&&v.caveDecorMetrics?.visible>0'),'fully open physical cave cut',400);
  const a=await probe(),m=await get('({yaw:v.orbit.yaw,metrics:v.caveDecorMetrics,gl:v.renderer.metrics.gl})');assert.ok(a.entries.length>=3);assert.equal(a.entries.filter(e=>!e.ray).length,0,'no visible art in sealed cutaway pockets');assert.equal(m.gl,0);frames.push({yaw:m.yaw,drawn:a.entries.length,rejected:m.metrics.rejectedBySection});await shot('angle-'+rotate);
 }
 assert.equal(new Set(frames.map(f=>f.yaw)).size,4);assert.ok(frames.some(f=>f.rejected>0));assert.equal(errors.length,0);console.log('CAVE_DECOR_APERTURE_BROWSER_PASS',JSON.stringify({frames,errors}));

}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
