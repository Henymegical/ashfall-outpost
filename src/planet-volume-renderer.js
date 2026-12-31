import {VOLUME_CHUNK,VOLUME_RADIUS,planetSurfaceRadius,volumeDepth,volumeChunkKey,serializePlanetVolume,vnorm,vscale,vsub,vlength} from '../shared/simulation/planet-volume.js';
import {meshVolumeChunk,meshVolumeSection} from '../shared/simulation/planet-volume-mesh.js';
import {PLANET_FACES,chartRadial} from '../shared/simulation/planet-sphere.js';
const MAX_MESHES=48;
const vertex=`
attribute vec3 aPosition;attribute vec3 aNormal;attribute vec3 aColor;
uniform vec3 uEye;uniform vec3 uView;uniform vec3 uRight;uniform vec3 uUp;
uniform vec2 uSize;uniform float uScale;uniform float uFarClip;uniform float uPerspective;uniform float uCameraDistance;
varying vec3 vWorld;varying vec3 vNormal;varying vec3 vColor;varying float vDistance;
void main(){
 vec3 rel=aPosition-uEye;float z=dot(rel,uView),near=3.0;
 float w=mix(uCameraDistance,z,uPerspective);
 float depth=(2.0*(z-near)/(uFarClip-near)-1.0)*w;
 gl_Position=vec4(dot(rel,uRight)*2.0*uScale/uSize.x,dot(rel,uUp)*2.0*uScale/uSize.y,depth,w);
 vWorld=aPosition;vNormal=aNormal;vColor=aColor;vDistance=z;
}`;
const fragment=`
precision highp float;varying vec3 vWorld;varying vec3 vNormal;varying vec3 vColor;varying float vDistance;
uniform vec3 uPlayer;uniform float uCut;uniform float uMode;uniform float uDepth;uniform float uCutaway;uniform vec3 uView;uniform vec3 uCutSlope;
float h(vec3 p){p=fract(p*0.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
void main(){
 if(uMode>0.5&&uMode<1.5&&distance(vWorld,uPlayer)<uCut)discard;
 vec3 n=normalize(vNormal),radial=normalize(vWorld);
 // In the same continuous camera the portion of the roof that would
 // cover the character is opened as a visual section, not as excavated rock.
 // Keep the rear and lower walls, so the passage is readable in all yaws.
 float height=length(vWorld)-length(uPlayer)-dot(vWorld-uPlayer,uCutSlope);
 float front=clamp(-dot(vWorld-uPlayer,uView)/100.0,0.0,1.0);
 float roof=mix(430.0,35.0,uCutaway);
 float fade=smoothstep(roof-4.0,roof+8.0,height)*smoothstep(.06,.68,uCutaway);
 if(uMode<1.5&&fade>h(floor(vWorld/3.2)))discard;
 float radialLight=0.72+0.28*max(0.0,dot(n,radial));
 float diffuse=0.62+0.38*max(0.0,dot(n,normalize(vec3(-0.3,-0.5,0.9))));
 float shade=floor(diffuse*18.0)/18.0;
 float grain=(h(floor(vWorld/3.2))-0.5)*0.040+(h(floor(vWorld/20.0))-0.5)*0.025;
 float depth=max(0.0,3072.0-length(vWorld));
 float underground=smoothstep(35.0,190.0,depth);
 vec3 surface=vec3(0.23,0.202,0.28),rock=vec3(0.245,0.225,0.275);
 vec3 base=mix(surface,rock,underground);base=mix(base,vColor,0.035+0.22*underground);
 float broad=h(floor(vWorld/130.0)+vec3(3.0,7.0,11.0));base+=vec3(.026,.017,.024)*(broad-.5);
 float playerLight=0.72+0.28*exp(-distance(vWorld,uPlayer)/190.0);
 vec3 color=base*shade*radialLight*mix(1.0,playerLight,underground)+grain;
 if(uMode>1.5){
  float edge=smoothstep(330.0,500.0,distance(vWorld,uPlayer));
  if(edge>h(floor(vWorld/3.2)))discard;
  color=mix(vec3(.135,.119,.152),vec3(.20,.178,.217),h(floor(vWorld/34.0))*.36)+grain*.7;
  color*=mix(.67,1.0,exp(-distance(vWorld,uPlayer)/190.0));
 }
 float atmosphere=clamp((vDistance-500.0)/1900.0,0.0,0.64)*(1.0-underground);
 color=mix(color,vec3(0.115,0.125,0.16),atmosphere);
 gl_FragColor=vec4(floor(clamp(color,0.0,1.0)*96.0)/96.0,1.0);
}`;
const skyVertex=`attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0.9999,1.0);}`;
const skyFragment=`precision mediump float;varying vec2 v;uniform float underground;void main(){float y=(v.y+1.0)*.5;vec3 zenith=vec3(.085,.091,.133),horizon=vec3(.205,.172,.226);float haze=exp(-pow((y-.60)*4.0,2.0));vec3 c=mix(zenith,horizon,haze*.72);float d=smoothstep(.15,.95,underground);c=mix(c,vec3(.054,.049,.075),d);gl_FragColor=vec4(floor(c*96.0)/96.0,1.0);}`;
function shader(gl,t,s){const a=gl.createShader(t);gl.shaderSource(a,s);gl.compileShader(a);if(!gl.getShaderParameter(a,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(a));return a;}
export function farPlanetMesh(world,steps=40){
 const positions=[],normals=[],colors=[];
 for(const face of PLANET_FACES)for(let y=0;y<steps;y++)for(let x=0;x<steps;x++){
  const p=[[x,y],[x+1,y],[x+1,y+1],[x,y+1]].map(([i,j])=>{const n=chartRadial(face.id,i,j,steps);return {n,p:vscale(n,planetSurfaceRadius(world,n)-2)};});
  for(const i of [0,1,2,0,2,3]){positions.push(...p[i].p);normals.push(...p[i].n);colors.push(88,78,101);}
 }
 return {positions:Float32Array.from(positions),normals:Float32Array.from(normals),colors:Uint8Array.from(colors),triangles:positions.length/9};
}
export function localVolumeChunkIds(position,radius=1){
 const center=position.map(v=>Math.floor(v/VOLUME_CHUNK)),ids=[];
 for(let z=-radius;z<=radius;z++)for(let y=-radius;y<=radius;y++)for(let x=-radius;x<=radius;x++){
  const a=[center[0]+x,center[1]+y,center[2]+z],p=a.map(v=>(v+.5)*VOLUME_CHUNK);ids.push({id:a.join(':'),distance:vlength(vsub(p,position))});
 }
 return ids.sort((a,b)=>a.distance-b.distance).slice(0,MAX_MESHES).map(v=>v.id);
}
export function createVolumeTerrainRenderer(canvas,world){
 const gl=canvas.getContext('webgl',{alpha:false,antialias:false,powerPreference:'high-performance'});if(!gl)throw Error('Для объёмного мира нужен WebGL');
 const program=gl.createProgram(),v=shader(gl,gl.VERTEX_SHADER,vertex),f=shader(gl,gl.FRAGMENT_SHADER,fragment);gl.attachShader(program,v);gl.attachShader(program,f);gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.deleteShader(v);gl.deleteShader(f);gl.useProgram(program);
 const sky=gl.createProgram(),sv=shader(gl,gl.VERTEX_SHADER,skyVertex),sf=shader(gl,gl.FRAGMENT_SHADER,skyFragment);gl.attachShader(sky,sv);gl.attachShader(sky,sf);gl.linkProgram(sky);gl.deleteShader(sv);gl.deleteShader(sf);const skyLoc=gl.getAttribLocation(sky,'a'),skyDepth=gl.getUniformLocation(sky,'underground'),skyBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,skyBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
 const names=['Eye','View','Right','Up','Size','Scale','FarClip','Perspective','CameraDistance','Player','Cut','Mode','Depth','Cutaway','CutSlope'],u=Object.fromEntries(names.map(k=>[k,gl.getUniformLocation(program,'u'+k)]));
 const attrs=['Position','Normal','Color'].map(k=>gl.getAttribLocation(program,'a'+k));
 const buffer=(data)=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);return b;};
 const upload=m=>({count:m.positions.length/3,bytes:m.positions.byteLength+m.normals.byteLength+m.colors.byteLength,buffers:[buffer(m.positions),buffer(m.normals),buffer(m.colors)],revision:m.revision??0});
 const release=m=>{for(const b of m?.buffers??[])gl.deleteBuffer(b);};
 const draw=m=>{if(!m||!m.count)return;for(let i=0;i<3;i++){gl.bindBuffer(gl.ARRAY_BUFFER,m.buffers[i]);gl.enableVertexAttribArray(attrs[i]);gl.vertexAttribPointer(attrs[i],3,i===2?gl.UNSIGNED_BYTE:gl.FLOAT,i===2,0,0);}gl.drawArrays(gl.TRIANGLES,0,m.count);};
 gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.clearColor(.115,.125,.16,1);
 const far=upload(farPlanetMesh(world)),mesh=new Map(),desired=new Set();let worker=null,pending=null,token=0,epoch=0,closed=false,lastCenter='',serialized=serializePlanetVolume(world),requested=0,received=0,section=null,sectionPosition=null,sectionHeight=null,sectionEpoch=-1,sectionSlope=null;
 function install(id,result){release(mesh.get(id));mesh.set(id,upload(result));}
 function start(){
  if(closed||pending)return;const id=[...desired].find(k=>!mesh.has(k)||mesh.get(k).revision!==(world.revisions.get(k)??0));if(!id)return;
  if(typeof Worker==='undefined'){install(id,meshVolumeChunk(world,id));return;}
  if(!worker){try{worker=new Worker(new URL('./planet-volume-worker.js',import.meta.url),{type:'module'});worker.onmessage=({data})=>{if(!pending||data.token!==pending.token)return;const old=pending;pending=null;if(data.mesh&&old.epoch===epoch&&desired.has(data.id)){data.mesh.revision=world.revisions.get(data.id)??0;install(data.id,data.mesh);received++;}else if(data.error)console.warn('Volume chunk preparation',data.error);start();};worker.onerror=()=>{worker?.terminate();worker=null;pending=null;};}catch{install(id,meshVolumeChunk(world,id));return;}}
  pending={id,token:++token,epoch};requested++;worker.postMessage({token,epoch,id,seed:world.seed,raw:serialized});
 }
 function safeFarCut(position){
  const center=position.map(v=>Math.floor(v/VOLUME_CHUNK));let radius=230;
  // A circular hole in the far LOD was previously larger than the fully
  // loaded near volume. Clip only inside a proven fully covered ball.
  for(let dz=-2;dz<=2;dz++)for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
   const cell=[center[0]+dx,center[1]+dy,center[2]+dz],id=cell.join(':');
   if(mesh.has(id))continue;
   const d=Math.hypot(...cell.map((n,i)=>Math.max(0,n*VOLUME_CHUNK-position[i],position[i]-(n+1)*VOLUME_CHUNK)));
   radius=Math.min(radius,Math.max(0,d-12));
  }
  return radius;
 }
 function update(position){
  const center=volumeChunkKey(position);
  if(center!==lastCenter){lastCenter=center;desired.clear();for(const id of localVolumeChunkIds(position))desired.add(id);
   for(const [id,m] of mesh)if(!desired.has(id)){release(m);mesh.delete(id);}
  }
  // The actual occupied chunk is immediately present: a worker's delay must
  // never turn a reachable cave into invisible solid rock.
  if(!mesh.has(center))install(center,meshVolumeChunk(world,center));
  start();
 }
 return {
  update,
  excavated(ids){
   epoch++;serialized=serializePlanetVolume(world);
   for(const id of ids)if(desired.has(id)){release(mesh.get(id));mesh.delete(id);}
   if(lastCenter&&desired.has(lastCenter))install(lastCenter,meshVolumeChunk(world,lastCenter));start();
  },
  render(camera,position){
   if(closed)return;gl.viewport(0,0,canvas.width,canvas.height);const depth=volumeDepth(world,position);
   gl.clearColor(depth>80?.055:.115,depth>80?.052:.125,depth>80?.078:.16,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.disable(gl.DEPTH_TEST);gl.useProgram(sky);gl.bindBuffer(gl.ARRAY_BUFFER,skyBuffer);gl.enableVertexAttribArray(skyLoc);gl.vertexAttribPointer(skyLoc,2,gl.FLOAT,false,0,0);gl.uniform1f(skyDepth,Math.max(0,Math.min(1,depth/100)));gl.drawArrays(gl.TRIANGLES,0,3);gl.enable(gl.DEPTH_TEST);gl.useProgram(program);
   gl.uniform3fv(u.Eye,camera.eye);gl.uniform3fv(u.View,camera.view);gl.uniform3fv(u.Right,camera.right);gl.uniform3fv(u.Up,camera.up);gl.uniform2f(u.Size,camera.width,camera.height);gl.uniform1f(u.Scale,camera.scale);gl.uniform1f(u.FarClip,camera.far);gl.uniform1f(u.Perspective,camera.perspective??1);gl.uniform1f(u.CameraDistance,camera.distance);gl.uniform3fv(u.Player,position);gl.uniform1f(u.Depth,depth);gl.uniform1f(u.Cutaway,camera.cutaway??0);gl.uniform3fv(u.CutSlope,camera.cutSlope??[0,0,0]);
   if(depth<100){gl.uniform1f(u.Mode,1);gl.uniform1f(u.Cut,safeFarCut(position));draw(far);}
   gl.uniform1f(u.Mode,0);for(const m of mesh.values())draw(m);
   const cut=camera.cutaway??0;
   if(cut>.70){
    const height=430+(35-430)*cut;
    if(!section||sectionEpoch!==epoch||Math.abs(height-sectionHeight)>7||vlength(vsub(sectionPosition,position))>16||vlength(vsub(sectionSlope,camera.cutSlope??[0,0,0]))>.055){
     release(section);section=upload(meshVolumeSection(world,position,height,{radius:512,step:16,slope:camera.cutSlope??[0,0,0]}));sectionPosition=[...position];sectionHeight=height;sectionEpoch=epoch;sectionSlope=[...(camera.cutSlope??[0,0,0])];
    }
    gl.uniform1f(u.Mode,2);draw(section);
   }else if(section){release(section);section=null;}

  },
  get metrics(){return {chunks:mesh.size,requested,received,triangles:[...mesh.values()].reduce((n,m)=>n+m.count/3,0),bytes:[...mesh.values()].reduce((n,m)=>n+m.bytes,far.bytes),gl:gl.getError()};},
  destroy(){closed=true;worker?.terminate();for(const m of mesh.values())release(m);release(far);release(section);gl.deleteBuffer(skyBuffer);gl.deleteProgram(sky);gl.deleteProgram(program);}
 };
}
