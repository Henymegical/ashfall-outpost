import {volumeClipDepthGLSL} from './volume-projection-depth.js';
import {caveHeadShadowGLSL,bindCaveHeadLighting,CAVE_HEAD_LIGHT_UNIFORMS} from './volume-cave-head-shadow.js';
import {vnorm,vscale,vadd,vsub,vdot,vlength} from '../shared/simulation/planet-volume.js';
import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';

// Every flora pixel uses the same depth buffer as the actual stone, including
// the cap of the connected cave. This is not a screen-space opacity mask;
// terrain in front wins the depth comparison even through the middle of art.
export const CAVE_ART_BOUNDS=Object.freeze({left:-26,right:26,top:-34,bottom:9});
export function volumeBillboardQuad(camera,p,bounds=CAVE_ART_BOUNDS){
 const radial=vnorm(p),anchor=vadd(p,vscale(radial,1.8));
 // A TRUE billboard is camera-facing in both axes, including the free
 // camera's almost overhead view. Keep the point of contact in the world
 // and keep depth testing against real rock, but never turn art edge-on
 // like a rigid upright picture.
 const at=(x,y)=>vadd(anchor,vadd(vscale(camera.right,x),vscale(camera.up,-y)));
 const a=at(bounds.left,bounds.top),b=at(bounds.right,bounds.top),c=at(bounds.left,bounds.bottom),d=at(bounds.right,bounds.bottom);
 return new Float32Array([...a,0,0,...c,0,1,...b,1,0,...b,1,0,...c,0,1,...d,1,1]);
}
// Keep the billboard facing the camera, but assign pixel depth to the
// physical rooted height instead of pushing its plane up to 64 world units
// across an unrelated cave wall. Only a tiny contact correction is allowed.
export const CAVE_SUPPORT_DEPTH_LIMIT=38;
// In a real close third-person cave view the plant is upright in the world:
// only its azimuth follows the eye. A spherical screen-facing card would
// otherwise slide across the eye plane as a giant flat foreground sheet.
export function volumePhysicalCaveBillboard(camera,p,bounds=CAVE_ART_BOUNDS){
 const radial=vnorm(p),anchor=vadd(p,vscale(radial,1.8));
 const towardsEye=vsub(camera.eye,p);
 let lateral=[radial[1]*towardsEye[2]-radial[2]*towardsEye[1],radial[2]*towardsEye[0]-radial[0]*towardsEye[2],radial[0]*towardsEye[1]-radial[1]*towardsEye[0]];
 if(vlength(lateral)<1e-5)lateral=vsub(camera.right,vscale(radial,vdot(camera.right,radial)));
 if(vlength(lateral)<1e-5){const axis=Math.abs(radial[2])<.9?[0,0,1]:[1,0,0];lateral=vsub(axis,vscale(radial,vdot(axis,radial)));}
 const right=vscale(vnorm(lateral),vdot(lateral,camera.right)<0?-1:1);
 const at=(x,y)=>[...vadd(anchor,vadd(vscale(right,x),vscale(radial,-y))),(x-bounds.left)/(bounds.right-bounds.left),(y-bounds.top)/(bounds.bottom-bounds.top),0];
 const xs=[bounds.left,(bounds.left+bounds.right)*.5,bounds.right],ys=[bounds.top,Math.max(bounds.top+1,Math.min(bounds.bottom-1,0)),bounds.bottom],nodes=ys.map(y=>xs.map(x=>at(x,y))),out=new Float32Array(24*6);let i=0;
 for(let y=0;y<2;y++)for(let x=0;x<2;x++){const a=nodes[y][x],b=nodes[y][x+1],c=nodes[y+1][x],d=nodes[y+1][x+1];for(const q of [a,c,b,b,c,d]){out.set(q,i);i+=6;}}
 return out;
}
// Fade only the decorative body when the tiny physical eye approaches it.
// A true nearby wall remains solid and participates in the terrain depth.
export function volumeCaveBillboardEyeFade(camera,p){
 if(!camera?.physicalDolly)return 1;
 const up=vnorm(p),delta=vsub(camera.eye,p),height=Math.max(0,Math.min(30,vdot(delta,up))),d=Math.hypot(...vsub(delta,vscale(up,height)));
 const f=Math.max(0,Math.min(1,(d-12)/32));return f*f*(3-2*f);
}
export function volumeCaveBillboardProjection(camera,p){
 if(!camera.physicalDolly)return projectPlanetPoint(camera,p);
 return projectPlanetPoint(camera,vadd(p,vscale(vnorm(p),14)))??projectPlanetPoint(camera,p);
}

export function volumeRootedBillboard(camera,p,normal,bounds=CAVE_ART_BOUNDS){
 if(camera.physicalDolly)return volumePhysicalCaveBillboard(camera,p,bounds);
 const radial=vnorm(p),n=vnorm(normal??radial),anchor=vadd(p,vscale(radial,1.8)),relative=vsub(anchor,camera.eye),z=vdot(relative,camera.view),w=camera.distance*(1-(camera.perspective??1))+z*(camera.perspective??1),x0=vdot(relative,camera.right),y0=vdot(relative,camera.up),rn=vdot(camera.right,n),un=vdot(camera.up,n),vn=vdot(camera.view,n),base=1.8*vdot(radial,n),blend=(camera.perspective??1)/Math.max(1,w),vertical=vdot(radial,camera.view);
 const vertex=(x,y)=>{
  const pos=vadd(anchor,vadd(vscale(camera.right,x),vscale(camera.up,-y))),signed=base+x*rn-y*un,den=vn+blend*((x0+x)*rn+(y0-y)*un),need=2.1-signed;
  // Only proximity to the physical support is corrected, not an arbitrary
  // extrapolation of that plane across the whole cave.
  const contact=den<-.14&&need>0?Math.min(4,need/-den):0,height=Math.max(0,Math.min(30,-y));
  const bias=Math.max(-CAVE_SUPPORT_DEPTH_LIMIT,Math.min(CAVE_SUPPORT_DEPTH_LIMIT,-height*vertical+contact));
  return [...pos,(x-bounds.left)/(bounds.right-bounds.left),(y-bounds.top)/(bounds.bottom-bounds.top),bias];
 };
 const xs=[bounds.left,(bounds.left+bounds.right)*.5,bounds.right],ys=[bounds.top,Math.max(bounds.top+1,Math.min(bounds.bottom-1,0)),bounds.bottom],nodes=ys.map(y=>xs.map(x=>vertex(x,y))),out=new Float32Array(24*6);let i=0;
 for(let y=0;y<2;y++)for(let x=0;x<2;x++){const a=nodes[y][x],b=nodes[y][x+1],c=nodes[y+1][x],d=nodes[y+1][x+1];for(const q of [a,c,b,b,c,d]){out.set(q,i);i+=6;}}
 return out;
}
export function rasterCaveBillboard(p,paint,bounds=CAVE_ART_BOUNDS){
 const canvas=document.createElement('canvas');canvas.width=bounds.right-bounds.left;canvas.height=bounds.bottom-bounds.top;
 const ctx=canvas.getContext('2d');ctx.translate(-bounds.left,-bounds.top);
 const target={fillStyle(color,alpha=1){ctx.fillStyle='rgba('+((color>>16)&255)+','+((color>>8)&255)+','+(color&255)+','+alpha+')';},fillRect(x,y,w,h){ctx.fillRect(x,y,w,h);}};
 paint(target,p);return canvas;
}
const vertex=`
attribute vec3 aPosition;attribute vec2 aUV;attribute float aOpacity;attribute float aSupportBias;
uniform vec3 uEye,uView,uRight,uUp;
uniform vec2 uSize;uniform float uScale,uNear,uFar,uDistance,uPerspective;
varying vec2 vUV;varying float vOpacity;varying vec3 vWorld;
${volumeClipDepthGLSL}
void main(){
 vec3 r=aPosition-uEye;float z=dot(r,uView),w=mix(uDistance,z,uPerspective);
 float depth=volumeBiasedClipZ(z,w,uNear,uFar,uDistance,uPerspective,-aSupportBias);
 gl_Position=vec4(dot(r,uRight)*2.*uScale/uSize.x,dot(r,uUp)*2.*uScale/uSize.y,depth,w);vUV=aUV;vOpacity=aOpacity;vWorld=aPosition;
}`;
const fragment=`
precision highp float;uniform sampler2D uTexture;varying vec2 vUV;varying float vOpacity;varying vec3 vWorld;
${caveHeadShadowGLSL()}
void main(){vec4 c=texture2D(uTexture,vUV);if(c.a<.025)discard;if(uHeadActive>.5){float fall=caveHeadIrradiance(vWorld,normalize(vWorld),.2).x;c.rgb=min(vec3(1.),c.rgb*(1.+.20*fall)+vec3(.047,.031,.016)*fall);}gl_FragColor=vec4(c.rgb,c.a*vOpacity);}
`;
export function volumeDepthBillboardShaderSources(){return {vertex,fragment};}
function compile(gl,type,source){const sh=gl.createShader(type);gl.shaderSource(sh,source);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));return sh;}
// The maximum live decor pool is below this fixed atlas. Each authored image
// is smaller than one tile, with a transparent guard pixel. A single batch
// is sorted by the same world depth as the previous individual submissions.
const TILE=64,ATLAS_SIZE=1024,ATLAS_COLS=ATLAS_SIZE/TILE,ATLAS_SLOTS=ATLAS_COLS**2;
export function createVolumeDepthBillboards(gl){
 const program=gl.createProgram(),vs=compile(gl,gl.VERTEX_SHADER,vertex),fs=compile(gl,gl.FRAGMENT_SHADER,fragment);gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);gl.deleteShader(vs);gl.deleteShader(fs);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 const pos=gl.getAttribLocation(program,'aPosition'),uv=gl.getAttribLocation(program,'aUV'),opacity=gl.getAttribLocation(program,'aOpacity'),supportBias=gl.getAttribLocation(program,'aSupportBias'),uniform=Object.fromEntries(['Eye','View','Right','Up','Size','Scale','Near','Far','Distance','Perspective','Texture',...CAVE_HEAD_LIGHT_UNIFORMS].map(s=>[s,gl.getUniformLocation(program,'u'+s)])),buffer=gl.createBuffer(),textures=new Map();
 const vertices=new Float32Array(ATLAS_SLOTS*24*7),free=Array.from({length:ATLAS_SLOTS},(_,i)=>ATLAS_SLOTS-1-i);
 // Zero the atlas on creation and whenever a reused slot is filled, so
 // transparent and padded texels cannot bleed from a former occupant.
 const blankTile=new Uint8Array(TILE*TILE*4);let atlas=null,frame=0,metrics={drawn:0,textures:0,uploads:0,drawCalls:0};
 function initAtlas(){
  if(atlas)return;
  atlas=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,atlas);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,ATLAS_SIZE,ATLAS_SIZE,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  for(const param of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,param,gl.NEAREST);
  for(const param of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,param,gl.CLAMP_TO_EDGE);
 }
 function evict(key,record){textures.delete(key);free.push(record.slot);}
 function tileFor(p,keys){
  let record=textures.get(p.artKey);if(record)return {record,uploaded:false};
  if(!free.length){for(const [key,r] of textures)if(!keys.has(key)){evict(key,r);break;}}
  if(!free.length)return {record:null,uploaded:false};
  const width=p.raster.width,height=p.raster.height;
  if(width<1||height<1||width>TILE-2||height>TILE-2)throw Error('Cave billboard exceeds bounded atlas tile');
  const slot=free.pop(),x=slot%ATLAS_COLS*TILE,y=Math.floor(slot/ATLAS_COLS)*TILE;
  gl.texSubImage2D(gl.TEXTURE_2D,0,x,y,TILE,TILE,gl.RGBA,gl.UNSIGNED_BYTE,blankTile);
  gl.texSubImage2D(gl.TEXTURE_2D,0,x+1,y+1,gl.RGBA,gl.UNSIGNED_BYTE,p.raster);
  record={slot,last:frame,x:x+1,y:y+1,width,height};textures.set(p.artKey,record);return {record,uploaded:true};
 }
 return {
  render(camera,billboards=[],headSource=null,caveShadow=null){
   frame++;let drawn=0,uploads=0,drawCalls=0,verticesUsed=0,grounded=0,maxSupportBias=0;
   const visible=billboards.map(p=>({p,q:volumeCaveBillboardProjection(camera,p.point),opacity:p.opacity*volumeCaveBillboardEyeFade(camera,p.point)})).filter(({q,opacity})=>q&&opacity>.012).sort((a,b)=>b.q.z-a.q.z).slice(0,ATLAS_SLOTS),keys=new Set(visible.map(v=>v.p.artKey));
   for(const [key,r] of textures)if(!keys.has(key)&&(frame-r.last>180||textures.size>160&&frame-r.last>1))evict(key,r);
   if(visible.length){
    initAtlas();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,atlas);
    for(const {p,opacity} of visible){
     const {record,uploaded}=tileFor(p,keys);if(!record)continue;record.last=frame;if(uploaded)uploads++;
     const quad=volumeRootedBillboard(camera,p.point,p.normal,p.bounds);let adjusted=false;
     for(let j=0;j<quad.length;j+=6){const k=verticesUsed++*7;vertices[k]=quad[j];vertices[k+1]=quad[j+1];vertices[k+2]=quad[j+2];
      vertices[k+3]=(record.x+quad[j+3]*record.width)/ATLAS_SIZE;vertices[k+4]=(record.y+quad[j+4]*record.height)/ATLAS_SIZE;vertices[k+5]=opacity;vertices[k+6]=quad[j+5];if(quad[j+5]>.01)adjusted=true;maxSupportBias=Math.max(maxSupportBias,quad[j+5]);}
     if(adjusted)grounded++;drawn++;
    }
    if(drawn){
     gl.useProgram(program);bindCaveHeadLighting(gl,uniform,caveShadow,headSource,camera.headForward);gl.uniform3fv(uniform.Eye,camera.eye);gl.uniform3fv(uniform.View,camera.view);gl.uniform3fv(uniform.Right,camera.right);gl.uniform3fv(uniform.Up,camera.up);gl.uniform2f(uniform.Size,camera.width,camera.height);gl.uniform1f(uniform.Scale,camera.scale);gl.uniform1f(uniform.Near,camera.near);gl.uniform1f(uniform.Far,camera.far);gl.uniform1f(uniform.Distance,camera.distance);gl.uniform1f(uniform.Perspective,camera.perspective??1);
     gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(false);gl.disable(gl.CULL_FACE);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
     gl.uniform1i(uniform.Texture,0);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,vertices.subarray(0,verticesUsed*7),gl.DYNAMIC_DRAW);
     gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,3,gl.FLOAT,false,28,0);gl.enableVertexAttribArray(uv);gl.vertexAttribPointer(uv,2,gl.FLOAT,false,28,12);gl.enableVertexAttribArray(opacity);gl.vertexAttribPointer(opacity,1,gl.FLOAT,false,28,20);gl.enableVertexAttribArray(supportBias);gl.vertexAttribPointer(supportBias,1,gl.FLOAT,false,28,24);
     gl.drawArrays(gl.TRIANGLES,0,verticesUsed);drawCalls=1;
     gl.disableVertexAttribArray(pos);gl.disableVertexAttribArray(uv);gl.disableVertexAttribArray(opacity);gl.disableVertexAttribArray(supportBias);gl.disable(gl.BLEND);gl.depthMask(true);
    }
   }
   metrics={drawn,textures:textures.size,uploads,drawCalls,grounded,maxSupportBias};return metrics;
  },
  get metrics(){return metrics;},
  destroy(){if(atlas)gl.deleteTexture(atlas);textures.clear();gl.deleteBuffer(buffer);gl.deleteProgram(program);}
 };
}
