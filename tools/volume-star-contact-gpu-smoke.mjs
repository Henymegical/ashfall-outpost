import {createServer} from 'node:http';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {resolve,join,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const root=resolve('.'),chrome=process.env.CHROME_PATH;if(!chrome)throw Error('CHROME_PATH required');
const page=`<!doctype html><canvas id="c" width="1" height="1"></canvas><script type="module">
import {createVolumeStarShadowMap,starShadowGLSL,bindStarShadowUniforms} from '/src/volume-star-shadow-map.js';
import {volumeNaturalShadowHull} from '/src/volume-star-casters.js';
import {vnorm} from '/shared/simulation/planet-volume.js';
try{
 const gl=document.getElementById('c').getContext('webgl',{antialias:false,preserveDrawingBuffer:true});
 const shadow=createVolumeStarShadowMap(gl),origin=[0,0,3072],star=vnorm([.95,0,.31]),plane=gl.createBuffer();
 gl.bindBuffer(gl.ARRAY_BUFFER,plane);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-400,-400,3072,400,-400,3072,400,400,3072,-400,-400,3072,400,400,3072,-400,400,3072]),gl.STATIC_DRAW);
 const mesh=[{center:origin,count:6,buffers:[plane]}],caster={positions:new Float32Array(volumeNaturalShadowHull(origin,{kind:'tree',w:50,artHeight:48})),revision:1};shadow.update(origin,star,mesh,1,true,caster);
 const compile=(t,s)=>{const a=gl.createShader(t);gl.shaderSource(a,s);gl.compileShader(a);if(!gl.getShaderParameter(a,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(a));return a;};
 const program=gl.createProgram();gl.attachShader(program,compile(gl.VERTEX_SHADER,'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,'precision highp float;uniform vec3 point;'+starShadowGLSL()+'void main(){float v=starShadowVisibility(point,vec3(0.,0.,1.));gl_FragColor=vec4(v,v,v,1.);}'));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 const u=Object.fromEntries(['StarShadow','ShadowCenter','ShadowRight','ShadowUp','ShadowStar','ShadowActive'].map(k=>[k,gl.getUniformLocation(program,'u'+k)])),a=gl.getAttribLocation(program,'a'),point=gl.getUniformLocation(program,'point'),buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
 const sample=(x,y)=>{gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,1,1);gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.useProgram(program);bindStarShadowUniforms(gl,u,shadow);gl.uniform3fv(point,[x,y,3072]);gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);gl.drawArrays(gl.TRIANGLES,0,3);const pix=new Uint8Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pix);gl.disableVertexAttribArray(a);return pix[0];};
 const contact=[-3,-6,-10,-16,-24,-36,-60,-100].map(x=>[x,sample(x,0)]),sunward=sample(35,0),unrelated=sample(-40,80),farTerrain=sample(100,100),metrics=shadow.metrics;
 shadow.destroy();gl.deleteBuffer(plane);gl.deleteBuffer(buf);gl.deleteProgram(program);window.__result={contact,sunward,unrelated,farTerrain,metrics,gl:gl.getError()};
}catch(e){window.__result={error:String(e),stack:e.stack};}
</script>`;
const server=createServer(async(req,res)=>{try{if(req.url==='/'){res.setHeader('content-type','text/html');res.end(page);return;}const f=resolve(root,'.'+new URL(req.url,'http://local').pathname);if(![resolve(root,'src')+sep,resolve(root,'shared')+sep].some(p=>f.startsWith(p))||!f.endsWith('.js')){res.writeHead(404);res.end();return;}res.setHeader('content-type','text/javascript');res.end(await readFile(f));}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const profile=await mkdtemp(join(tmpdir(),'exostratum-star-contact-')),proc=spawn(chrome,['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});let ws;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
try{
 let port;for(let i=0;i<80;i++){try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];if(port)break;}catch{}await wait(250);}assert.ok(port);
 const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true});});
 let id=0;const pending=new Map();ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});ws.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},30000).unref();});
 await call('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});let r;
 for(let i=0;i<100;i++){r=(await call('Runtime.evaluate',{expression:'window.__result',returnByValue:true})).result.value;if(r)break;await wait(150);}
 assert.ok(r);assert.equal(r.error,undefined,r.error);assert.equal(r.gl,0);
 assert.ok(r.metrics.active&&r.metrics.supported&&r.metrics.triangles>2);assert.ok(r.contact.slice(0,5).every(([,v])=>v<240),JSON.stringify(r.contact));assert.ok(r.sunward>245&&r.unrelated>245&&r.farTerrain>245);
 console.log('VOLUME_STAR_CONTACT_GPU_PASS',JSON.stringify(r));
}finally{ws?.close();proc.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true});}
