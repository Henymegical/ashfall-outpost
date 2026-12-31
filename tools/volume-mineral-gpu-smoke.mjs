import {createServer} from 'node:http';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {resolve,join,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const root=resolve('.'),chrome=process.env.CHROME_PATH;if(!chrome)throw Error('CHROME_PATH required');
const page=`<!doctype html><canvas id="c" width="512" height="64"></canvas><script type="module">
import {caveMineralGLSL,mineralSourceColor} from '/src/volume-mineral-art.js';
try{
 const c=document.getElementById('c'),gl=c.getContext('webgl',{antialias:false,preserveDrawingBuffer:true});
 const compile=(t,s)=>{const a=gl.createShader(t);gl.shaderSource(a,s);gl.compileShader(a);if(!gl.getShaderParameter(a,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(a));return a;};
 const program=gl.createProgram();gl.attachShader(program,compile(gl.VERTEX_SHADER,'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,'precision highp float;uniform vec3 source;'+caveMineralGLSL()+'void main(){vec3 p=vec3(gl_FragCoord.xy,123.);float detail=fract(dot(p,vec3(.11,.17,.23))),strata=smoothstep(.72,.95,fract(dot(p,vec3(.013,.031,.027)))),speckle=smoothstep(.55,.93,fract(dot(p,vec3(.37,.13,.71))));gl_FragColor=vec4(caveMineralTint(vec3(.25),source,p,1.,detail,strata,speckle),1.);}'));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 gl.useProgram(program);const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);const a=gl.getAttribLocation(program,'a');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
 const results={};
 for(const [i,name] of ['stone','ore','resonite','hematite','cuprite','cassiterite','sulfur','crystal'].entries()){
  gl.viewport(i*64,0,64,64);gl.uniform3fv(gl.getUniformLocation(program,'source'),mineralSourceColor(name));gl.drawArrays(gl.TRIANGLES,0,3);
  const bytes=new Uint8Array(64*64*4);gl.readPixels(i*64,0,64,64,gl.RGBA,gl.UNSIGNED_BYTE,bytes);const colors=new Set(),sum=[0,0,0];
  for(let k=0;k<bytes.length;k+=4){colors.add(bytes[k]+','+bytes[k+1]+','+bytes[k+2]);for(let j=0;j<3;j++)sum[j]+=bytes[k+j];}
  results[name]={colors:colors.size,mean:sum.map(n=>Math.round(n/4096))};
 }
 window.__result={results,gl:gl.getError()};
}catch(e){window.__result={error:String(e),stack:e.stack};}
</script>`;
const server=createServer(async(req,res)=>{try{if(req.url==='/'){res.setHeader('content-type','text/html');res.end(page);return;}const f=resolve(root,'.'+new URL(req.url,'http://local').pathname);if(!f.startsWith(root+sep)||!f.endsWith('.js')){res.writeHead(404);res.end();return;}res.setHeader('content-type','text/javascript');res.end(await readFile(f));}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const profile=await mkdtemp(join(tmpdir(),'ashfall-mineral-')),proc=spawn(chrome,['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});let ws;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
try{
 let port;for(let i=0;i<80;i++){try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];if(port)break;}catch{}await wait(250);}assert.ok(port);
 const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true});});
 let id=0;const pending=new Map();ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});ws.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},30000).unref();});
 await call('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});let r;
 for(let i=0;i<100;i++){r=(await call('Runtime.evaluate',{expression:'window.__result',returnByValue:true})).result.value;if(r)break;await wait(150);}
 assert.ok(r);assert.equal(r.error,undefined,r.error);assert.equal(r.gl,0);
 assert.deepEqual(r.results.stone,r.results.ore);assert.equal(r.results.stone.colors,1);const ores=['resonite','hematite','cuprite','cassiterite','sulfur','crystal'];assert.ok(ores.every(k=>r.results[k].colors>5));assert.equal(new Set(ores.map(k=>r.results[k].mean.join(','))).size,6);
 console.log('VOLUME_MINERAL_SHADER_GPU_PASS',JSON.stringify(r));
}finally{ws?.close();proc.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true});}
