// One static world-space triangle buffer per bounded spherical neighborhood.
// Camera pose changes are uniforms; no per-tile Canvas draw calls, readback,
// or projected mesh reconstruction on orbit. Canvas remains a real fallback.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function sphereStoneColor(cell,seed){
 const h=cell.h,[x,y,z]=cell.n,sl=(cell.corners[0].h-cell.corners[2].h)*.20;
 const macro=Math.sin(120*x+43*z+seed%71)*Math.cos(93*y-65*z)+Math.sin(211*y+82*x)*.48;
 const base=[62+macro*3.1,65+macro*2.7,76+macro*3.7],tone=clamp(h*.13+sl+(cell.hash%5)-2,-21,23);
 return base.map((v,i)=>Math.round(v+tone*(i===0?1:.66)));
}
export function buildSphereGroundMesh(cells,seed){
 const data=new Float32Array(cells.length*6*6);let o=0;
 for(const cell of cells){const color=sphereStoneColor(cell,seed).map(v=>v/255);
  for(const i of [0,1,2,0,2,3]){const p=cell.corners[i].p;data.set(p,o);o+=3;data.set(color,o);o+=3;}
 }
 return data;
}
const vertexSource=`
attribute vec3 aWorld;
attribute vec3 aColor;
uniform vec3 uCenter;
uniform vec3 uRight;
uniform vec3 uForward;
uniform vec3 uUp;
uniform vec2 uSize;
varying vec3 vColor;
varying vec3 vWorld;
void main(){
 vec3 d=aWorld-uCenter;float x=dot(d,uRight),y=dot(d,uForward),z=dot(d,uUp);
 float s=1.16*clamp(1.0/(1.0+y/2200.0),0.55,1.9);
 vec2 p=vec2(uSize.x*0.5+x*s,uSize.y*0.48-y*0.55*s-z*0.94*s);
 gl_Position=vec4(p.x/uSize.x*2.0-1.0,1.0-p.y/uSize.y*2.0,clamp((y-z*0.08)/2500.0,-0.99,0.99),1.0);
 vColor=aColor;vWorld=aWorld;
}`;
const fragmentSource=`
precision highp float;
varying vec3 vColor;
varying vec3 vWorld;
float noise3(vec3 p){p=fract(p*0.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
void main(){
 vec3 cell=floor(vWorld/3.2);float n=noise3(cell),macro=noise3(floor(vWorld/14.0));
 float grit=(n>0.94?0.035:n<0.08?-0.025:(n-0.5)*0.012)+(macro-0.5)*0.011;
 vec3 c=floor(clamp(vColor+grit,0.0,1.0)*96.0)/96.0;
 gl_FragColor=vec4(c,1.0);
}`;
function shader(gl,type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
export function createSphereGroundRenderer(canvas){
 let gl;try{
  gl=canvas.getContext('webgl',{alpha:false,antialias:false,preserveDrawingBuffer:false,powerPreference:'high-performance'});if(!gl)return null;
  const program=gl.createProgram(),vert=shader(gl,gl.VERTEX_SHADER,vertexSource),frag=shader(gl,gl.FRAGMENT_SHADER,fragmentSource);
  gl.attachShader(program,vert);gl.attachShader(program,frag);gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.deleteShader(vert);gl.deleteShader(frag);gl.useProgram(program);
  const buffer=gl.createBuffer(),loc=name=>gl.getUniformLocation(program,name),world=gl.getAttribLocation(program,'aWorld'),color=gl.getAttribLocation(program,'aColor');
  const locations={center:loc('uCenter'),right:loc('uRight'),forward:loc('uForward'),up:loc('uUp'),size:loc('uSize')};let count=0,bytes=0,lost=false;
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.enableVertexAttribArray(world);gl.enableVertexAttribArray(color);gl.vertexAttribPointer(world,3,gl.FLOAT,false,24,0);gl.vertexAttribPointer(color,3,gl.FLOAT,false,24,12);
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.clearColor(41/255,50/255,61/255,1);
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();lost=true;},{once:true});
  return {get bytes(){return bytes;},get count(){return count;},get lost(){return lost;},setMesh(data){if(lost)return;gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);count=data.length/6;bytes=data.byteLength;},draw(camera,center){
    if(lost)return false;gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);gl.uniform3fv(locations.center,center);gl.uniform3fv(locations.right,camera.right);gl.uniform3fv(locations.forward,camera.forward);gl.uniform3fv(locations.up,camera.up);gl.uniform2f(locations.size,canvas.width,canvas.height);gl.drawArrays(gl.TRIANGLES,0,count);return true;
  }};
 }catch(error){console.warn('Spherical terrain: Canvas fallback',error?.message);return null;}
}
