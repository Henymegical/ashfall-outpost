import {volumeBrowserGpu} from './volume-browser-gpu.mjs';
import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',out=resolve('.dot-reports/volume-glow-mist-'+label),chrome=process.env.CHROME_PATH;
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
 const until=async(fn,label,max=400)=>{for(let i=0;i<max;i++){if(errors.length)throw Error(errors[0]);const a=await fn();if(a)return a;await wait(120);}throw Error('Timeout '+label);};

 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await call('Page.navigate',{url:base+'/?seed=117167442&fog=on'});
 await until(()=>get("v.mistMetrics?.visible>0&&v.lightMetrics?.crystals>2&&s.children.list.some(o=>o.name==='volume-emitter-glow'&&o.visible&&o.texture.key.startsWith('exostratum-emissive-'))"),'actual atmosphere and source textures',600);
 // Isolated controlled composite using the live mist and luminous atlas
 // objects and their original WebGL pipelines; no production state changes.
 const fixture=await evaluate(`(()=>{const s=window.__ashTestGame.scene.getScenes(true)[0],m=s.children.list.find(o=>o.name==='volume-world-mist'&&o.visible),g=s.children.list.find(o=>o.name==='volume-emitter-glow'&&o.visible&&o.texture.key.startsWith('exostratum-emissive-'));window.__m=m;window.__g=g;s.scene.pause();const mode=g.blendMode;for(const o of s.children.list)if(o!==m&&o!==g)o.setVisible(false);
 m.setPosition(640,350).setDepth(10).setAlpha(.8).setVisible(true);m.mistDepthFlag=()=>0;m.volumeStarTint=null;m.mistQuad=[{x:-200,y:-130,u:0,v:0,z:100},{x:200,y:-130,u:1,v:0,z:100},{x:-200,y:130,u:0,v:1,z:100},{x:200,y:130,u:1,v:1,z:100}];g.volumeSurfaceDepthInput=null;g.setPosition(640,350).setOrigin(.5).setDisplaySize(140,140).setRotation(0).setAlpha(.85).setDepth(11).setVisible(false);return {mode,source:g.texture.key,mist:m.texture.key,gl:s.game.renderer.gl.getError()}})()`);
 console.log('GLOW_MIST_FIXTURE',JSON.stringify(fixture));assert.equal(fixture.mode,0);assert.equal(fixture.gl,0);
 await wait(350);const background=await shot('01-mist-only');
 await evaluate('window.__g.setBlendMode(1).setVisible(true);true');await wait(350);const old=await shot('02-old-additive-cutout');
 await evaluate('window.__g.setBlendMode(0);true');await wait(350);const normal=await shot('03-corrected-source-over');
 const result=await evaluate(`(async()=>{const read=async s=>{const i=new Image();i.src='data:image/png;base64,'+s;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);return x.getImageData(0,0,c.width,c.height).data};const a=await read('${background}'),b=await read('${old}'),c=await read('${normal}'),lum=(d,i)=>(d[i]*.2126+d[i+1]*.7152+d[i+2]*.0722);let oldDark=0,newDark=0,newBright=0,recovered=0;for(let y=280;y<420;y++)for(let x=570;x<710;x++){const i=(y*1280+x)*4,p=lum(a,i),o=lum(b,i),n=lum(c,i);if(o<p-5){oldDark++;if(n>=p-3)recovered++;}if(n<p-5)newDark++;if(n>p+10)newBright++;}return {oldDark,newDark,newBright,recovered};})()`);
 console.log('GLOW_MIST_COMPARE',JSON.stringify(result));assert.ok(result.oldDark>30,'old blend creates dark cutout on translucent mist');assert.ok(result.recovered>result.oldDark*.9,'new blend preserves the translucent background');assert.ok(result.newBright>30,'real emissive atlas still illuminates');assert.ok(result.newDark<result.oldDark*.1);assert.deepEqual(errors,[]);console.log('GLOW_MIST_PASS');
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
