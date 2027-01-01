import {createServer} from 'node:http';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {resolve,join,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const root=resolve('.'),chrome=process.env.CHROME_PATH;if(!chrome)throw Error('CHROME_PATH required');
const page=`<!doctype html><canvas id="c" width="1" height="1"></canvas><script type="module">
import {createVolumeCaveHeadShadow,createCaveHeadShadowFallback,caveHeadShadowGLSL,bindCaveHeadShadow,bindCaveHeadLighting,CAVE_HEAD_LIGHT_UNIFORMS,CAVE_POINT_SHADOW_FACES} from '/src/volume-cave-head-shadow.js';
try{
 const gl=document.getElementById('c').getContext('webgl',{antialias:false,preserveDrawingBuffer:true});
 const shadow=createVolumeCaveHeadShadow(gl),source=[0,0,0],buf=gl.createBuffer();
 const meshes=(first=40)=>CAVE_POINT_SHADOW_FACES.map((f,i)=>{
  const distance=i===0?first:40+i*8,center=f.dir.map(v=>v*distance),points=[];
  for(const [x,y] of [[-12,-12],[12,-12],[12,12],[-12,-12],[12,12],[-12,12]])points.push(...center.map((v,k)=>v+x*f.right[k]+y*f.up[k]));
  const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(points),gl.STATIC_DRAW);return {center,count:6,buffers:[b]};
 });
 let m=meshes();shadow.update(source,m,1,true);const firstMetrics=shadow.metrics;
 const compile=(t,s)=>{const a=gl.createShader(t);gl.shaderSource(a,s);gl.compileShader(a);if(!gl.getShaderParameter(a,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(a));return a;};
 const program=gl.createProgram();gl.attachShader(program,compile(gl.VERTEX_SHADER,'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,'precision highp float;uniform vec3 point,normal;uniform float irradiance;'+caveHeadShadowGLSL()+'void main(){float v=irradiance>.5?caveHeadIrradiance(point,normal,1.).x:caveHeadVisibility(point,normal);gl_FragColor=vec4(v,v,v,1.);}'));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 const u=Object.fromEntries(CAVE_HEAD_LIGHT_UNIFORMS.map(k=>[k,gl.getUniformLocation(program,'u'+k)])),a=gl.getAttribLocation(program,'a'),point=gl.getUniformLocation(program,'point'),normal=gl.getUniformLocation(program,'normal'),irradiance=gl.getUniformLocation(program,'irradiance');
 gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
 const sample=(map,p,n,actual=source,mode=false,heading=[1,0,0])=>{gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,1,1);gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.useProgram(program);gl.uniform1f(irradiance,mode?1:0);if(mode)bindCaveHeadLighting(gl,u,map,actual,heading);else bindCaveHeadShadow(gl,u,map,actual);gl.uniform3fv(point,p);gl.uniform3fv(normal,n);gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);gl.drawArrays(gl.TRIANGLES,0,3);const pix=new Uint8Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pix);gl.disableVertexAttribArray(a);return pix[0];};
 const results=CAVE_POINT_SHADOW_FACES.map((f,i)=>({before:sample(shadow,f.dir.map(v=>v*(22+i*8)),f.dir.map(v=>-v)),behind:sample(shadow,f.dir.map(v=>v*(68+i*8)),f.dir.map(v=>-v)),farFromCache:sample(shadow,f.dir.map(v=>v*(68+i*8)),f.dir.map(v=>-v),[0,0,40])}));
 const clear=sample(shadow,[80,80,80],[-1,-1,-1]);shadow.update(source,m,1,true);const cached=shadow.metrics;
 await new Promise(r=>setTimeout(r,700));shadow.update(source,[...m,{...m[0],center:[1000,0,0]}],2,true);const farStream=shadow.metrics;
 for(const q of m)gl.deleteBuffer(q.buffers[0]);m=meshes(100);shadow.update(source,m,3,true);const reopened=sample(shadow,[68,0,0],[-1,0,0]),updated=shadow.metrics;
 const fallback=createCaveHeadShadowFallback(gl),noMap=sample(fallback,[68,0,0],[-1,0,0]);const origin=[0,0,3072],front=[50,0,3060],back=[-50,0,3060],frontNormal=[-1,0,0];
 const material={front:sample(fallback,front,frontNormal,origin,true),back:sample(fallback,back,[1,0,0],origin,true),backFace:sample(fallback,front,[1,0,0],origin,true),turn:sample(fallback,back,[1,0,0],origin,true,[-1,0,0]),outside:sample(fallback,[300,0,3072],frontNormal,origin,true),off:sample(fallback,front,frontNormal,null,true)};
 fallback.destroy();shadow.destroy();for(const q of m)gl.deleteBuffer(q.buffers[0]);gl.deleteBuffer(buf);gl.deleteProgram(program);
 window.__result={results,clear,reopened,noMap,firstMetrics,cached,farStream,updated,material,gl:gl.getError()};
}catch(e){window.__result={error:String(e),stack:e.stack};}
</script>`;
const server=createServer(async(req,res)=>{try{if(req.url==='/'){res.setHeader('content-type','text/html');res.end(page);return;}const f=resolve(root,'.'+new URL(req.url,'http://local').pathname);if(![resolve(root,'src')+sep,resolve(root,'shared')+sep].some(p=>f.startsWith(p))||!f.endsWith('.js')){res.writeHead(404);res.end();return;}res.setHeader('content-type','text/javascript');res.end(await readFile(f));}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const profile=await mkdtemp(join(tmpdir(),'exostratum-cave-head-shadow-')),proc=spawn(chrome,['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});let ws;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
try{
 let port;for(let i=0;i<80;i++){try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];if(port)break;}catch{}await wait(250);}assert.ok(port);
 const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true});});
 let id=0;const pending=new Map();ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});ws.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},30000).unref();});
 await call('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});let r;
 for(let i=0;i<100;i++){r=(await call('Runtime.evaluate',{expression:'window.__result',returnByValue:true})).result.value;if(r)break;await wait(150);}
 assert.ok(r);assert.equal(r.error,undefined,r.error);assert.equal(r.gl,0);
 assert.ok(r.firstMetrics.active&&r.firstMetrics.supported&&r.firstMetrics.triangles>0);assert.equal(r.firstMetrics.updates,1);assert.equal(r.cached.updates,1);assert.equal(r.farStream.updates,1);assert.equal(r.updated.updates,2);
 assert.equal(r.results.length,6);assert.ok(r.results.every(x=>x.before>245&&x.behind<10&&x.farFromCache>245),JSON.stringify(r.results));assert.ok(r.clear>245&&r.reopened>245&&r.noMap>245);assert.ok(r.material.front>r.material.back*1.6&&r.material.front>r.material.backFace*1.6);assert.ok(Math.abs(r.material.front-r.material.turn)<3);assert.equal(r.material.outside,0);assert.equal(r.material.off,0);
 console.log('VOLUME_CAVE_HEAD_SHADOW_GPU_PASS',JSON.stringify(r));
}finally{ws?.close();proc.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true});}
