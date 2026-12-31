import {createServer} from 'node:http';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {resolve,join,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const root=resolve('.'),chrome=process.env.CHROME_PATH;if(!chrome)throw Error('CHROME_PATH required');
const page=`<!doctype html><canvas id="c" width="240" height="180"></canvas><script type="module">
import {createVolumeDepthBillboards,volumeBillboardQuad} from '/src/volume-depth-billboards.js';
import {projectPlanetPoint,makePlanetCamera,planetTangentBasis} from '/shared/simulation/planet-camera.js';
try{
 const c=document.getElementById('c'),gl=c.getContext('webgl',{antialias:false,preserveDrawingBuffer:true}),p=[0,0,3000],cam=makePlanetCamera(p,planetTangentBasis(p),{pitch:.8,width:240,height:180,distance:85,perspective:.16,far:300});
 const art=document.createElement('canvas');art.width=52;art.height=43;const ctx=art.getContext('2d');ctx.fillStyle='#22cc44';ctx.fillRect(0,0,52,43);ctx.clearRect(34,12,8,7);
 const q=projectPlanetPoint(cam,p),quad=volumeBillboardQuad(cam,p),pts=Array.from({length:6},(_,i)=>projectPlanetPoint(cam,Array.from(quad.subarray(i*5,i*5+3))));
 const minX=Math.ceil(Math.min(...pts.map(v=>v.x))),maxX=Math.floor(Math.max(...pts.map(v=>v.x))),minY=Math.ceil(Math.min(...pts.map(v=>v.y))),maxY=Math.floor(Math.max(...pts.map(v=>v.y)));
 const compile=(t,s)=>{const a=gl.createShader(t);gl.shaderSource(a,s);gl.compileShader(a);if(!gl.getShaderParameter(a,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(a));return a;};
 const program=gl.createProgram();gl.attachShader(program,compile(gl.VERTEX_SHADER,'attribute vec3 a;void main(){gl_Position=vec4(a,1.);}'));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,'precision mediump float;void main(){gl_FragColor=vec4(.8,.12,.1,1.);}'));gl.linkProgram(program);
 gl.viewport(0,0,240,180);gl.clearColor(.03,.04,.05,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.useProgram(program);
 const boundary=2*q.x/240-1,depth=2*(Math.min(...pts.map(v=>v.z))-5-cam.near)/(cam.far-cam.near)-1;
 const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,depth,boundary,-1,depth,-1,1,depth,-1,1,depth,boundary,-1,depth,boundary,1,depth]),gl.STATIC_DRAW);const a=gl.getAttribLocation(program,'a');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,3,gl.FLOAT,false,0,0);gl.drawArrays(gl.TRIANGLES,0,6);gl.disableVertexAttribArray(a);
 const layer=createVolumeDepthBillboards(gl);const metrics=layer.render(cam,[{point:p,raster:art,artKey:'test',opacity:1}]);let masked=0,visible=0,leak=0,transparent=0;
 const pixels=new Uint8Array(240*180*4);gl.readPixels(0,0,240,180,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
 for(let y=minY+5;y<maxY-5;y++)for(let x=minX+5;x<maxX-5;x++){const i=((179-y)*240+x)*4,r=pixels[i],g=pixels[i+1];if(x<q.x-4){if(r>150&&g<80)masked++;if(g>120&&r<100)leak++;}else if(x>q.x+4){if(g>120&&r<100)visible++;if(r<30&&g<30)transparent++;}}
 // Real atlas batch, not a theoretical number: preserve the initial
 // depth fixture, then submit 32 distinct cached tile identities in one
 // draw and re-submit them without re-uploading art.
 const list=Array.from({length:32},(_,i)=>({point:[p[0]+(i%8-3.5)*9,p[1]+(Math.floor(i/8)-1.5)*10,p[2]],raster:art,artKey:i===0?'test':'batch:'+i,opacity:.35+((i%3)*.2)}));
 const batch=layer.render(cam,list),cached=layer.render(cam,list);
 window.__result={masked,visible,leak,transparent,metrics,batch,cached,gl:gl.getError()};}catch(e){window.__result={error:String(e),stack:e.stack};}
</script>`;
const server=createServer(async(req,res)=>{try{if(req.url==='/'){res.setHeader('content-type','text/html');res.end(page);return;}const f=resolve(root,'.'+new URL(req.url,'http://local').pathname);if(!f.startsWith(root+sep)||!f.endsWith('.js')){res.writeHead(404);res.end();return;}res.setHeader('content-type','text/javascript');res.end(await readFile(f));}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const profile=await mkdtemp(join(tmpdir(),'ashfall-depth-')),proc=spawn(chrome,['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});let ws;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
try{
 let port;for(let i=0;i<80;i++){try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];if(port)break;}catch{}await wait(250);}assert.ok(port);
 const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true});});
 let id=0;const pending=new Map();ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});ws.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},30000).unref();});
 await call('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});let result;
 for(let i=0;i<100;i++){const r=await call('Runtime.evaluate',{expression:'window.__result',returnByValue:true});result=r.result.value;if(result)break;await wait(150);}
 assert.ok(result);assert.equal(result.error,undefined,result.error);assert.equal(result.gl,0);assert.equal(result.metrics.drawn,1);
 assert.ok(result.masked>100&&result.visible>100,'same billboard partially occluded');assert.equal(result.leak,0,'no visible vegetation pixels behind nearer rock');
 assert.ok(result.transparent>5,'alpha cutouts are not painted as rectangles');assert.equal(result.batch.drawn,32);assert.equal(result.batch.drawCalls,1);assert.equal(result.batch.uploads,31);assert.equal(result.cached.drawCalls,1);assert.equal(result.cached.uploads,0);console.log('VOLUME_DEPTH_BILLBOARD_GPU_PASS',JSON.stringify(result));
}finally{ws?.close();proc.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true});}
