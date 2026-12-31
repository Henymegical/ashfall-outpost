import {vdot,vnorm,vsub,vscale,vadd,vlength} from '../shared/simulation/planet-volume.js';
import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';

// Every flora pixel uses the same depth buffer as the actual stone, including
// the cap of the connected cave. This is not a screen-space opacity mask;
// terrain in front wins the depth comparison even through the middle of art.
export const CAVE_ART_BOUNDS=Object.freeze({left:-26,right:26,top:-34,bottom:9});
export function volumeBillboardQuad(camera,p,bounds=CAVE_ART_BOUNDS){
 const radial=vnorm(p),side0=vsub(camera.right,vscale(radial,vdot(camera.right,radial))),side=vlength(side0)>.01?vnorm(side0):camera.right;
 // Keep the authored vertical silhouette readable, while the quad remains
 // physically upright. The oblique projection foreshortens the radial axis.
 const up=vscale(radial,1/Math.max(.45,Math.abs(vdot(radial,camera.up))));
 const anchor=vadd(p,vscale(radial,1.8));
 const at=(x,y)=>vadd(anchor,vadd(vscale(side,x),vscale(up,-y)));
 const a=at(bounds.left,bounds.top),b=at(bounds.right,bounds.top),c=at(bounds.left,bounds.bottom),d=at(bounds.right,bounds.bottom);
 return new Float32Array([...a,0,0,...c,0,1,...b,1,0,...b,1,0,...c,0,1,...d,1,1]);
}
export function rasterCaveBillboard(p,paint,bounds=CAVE_ART_BOUNDS){
 const canvas=document.createElement('canvas');canvas.width=bounds.right-bounds.left;canvas.height=bounds.bottom-bounds.top;
 const ctx=canvas.getContext('2d');ctx.translate(-bounds.left,-bounds.top);
 const target={fillStyle(color,alpha=1){ctx.fillStyle='rgba('+((color>>16)&255)+','+((color>>8)&255)+','+(color&255)+','+alpha+')';},fillRect(x,y,w,h){ctx.fillRect(x,y,w,h);}};
 paint(target,p);return canvas;
}
const vertex=`
attribute vec3 aPosition;attribute vec2 aUV;
uniform vec3 uEye,uView,uRight,uUp;
uniform vec2 uSize;uniform float uScale,uNear,uFar,uDistance,uPerspective;
varying vec2 vUV;
void main(){
 vec3 r=aPosition-uEye;float z=dot(r,uView),w=mix(uDistance,z,uPerspective);
 float depth=(2.*(z-uNear)/(uFar-uNear)-1.)*w;
 gl_Position=vec4(dot(r,uRight)*2.*uScale/uSize.x,dot(r,uUp)*2.*uScale/uSize.y,depth,w);vUV=aUV;
}`;
const fragment=`
precision mediump float;uniform sampler2D uTexture;uniform float uAlpha;varying vec2 vUV;
void main(){vec4 c=texture2D(uTexture,vUV);if(c.a<.025)discard;gl_FragColor=vec4(c.rgb,c.a*uAlpha);}
`;
function compile(gl,type,source){const sh=gl.createShader(type);gl.shaderSource(sh,source);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));return sh;}
export function createVolumeDepthBillboards(gl){
 const program=gl.createProgram(),vs=compile(gl,gl.VERTEX_SHADER,vertex),fs=compile(gl,gl.FRAGMENT_SHADER,fragment);gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);gl.deleteShader(vs);gl.deleteShader(fs);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 const pos=gl.getAttribLocation(program,'aPosition'),uv=gl.getAttribLocation(program,'aUV'),uniform=Object.fromEntries(['Eye','View','Right','Up','Size','Scale','Near','Far','Distance','Perspective','Texture','Alpha'].map(s=>[s,gl.getUniformLocation(program,'u'+s)])),buffer=gl.createBuffer(),textures=new Map();
 let frame=0,metrics={drawn:0,textures:0,uploads:0};
 return {
  render(camera,billboards=[]){
   frame++;let drawn=0,uploads=0;
   if(billboards.length){
    const visible=billboards.map(p=>({p,q:projectPlanetPoint(camera,p.point)})).filter(({p,q})=>q&&p.opacity>.012).sort((a,b)=>b.q.z-a.q.z);
    gl.useProgram(program);gl.uniform3fv(uniform.Eye,camera.eye);gl.uniform3fv(uniform.View,camera.view);gl.uniform3fv(uniform.Right,camera.right);gl.uniform3fv(uniform.Up,camera.up);gl.uniform2f(uniform.Size,camera.width,camera.height);gl.uniform1f(uniform.Scale,camera.scale);gl.uniform1f(uniform.Near,camera.near);gl.uniform1f(uniform.Far,camera.far);gl.uniform1f(uniform.Distance,camera.distance);gl.uniform1f(uniform.Perspective,camera.perspective??1);
    gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(false);gl.disable(gl.CULL_FACE);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0);gl.uniform1i(uniform.Texture,0);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,3,gl.FLOAT,false,20,0);gl.enableVertexAttribArray(uv);gl.vertexAttribPointer(uv,2,gl.FLOAT,false,20,12);
    for(const {p} of visible){
     const key=p.artKey;let rec=textures.get(key);
     if(!rec){const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,p.raster);for(const param of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,param,gl.NEAREST);for(const param of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,param,gl.CLAMP_TO_EDGE);rec={tex,last:frame};textures.set(key,rec);uploads++;}
     rec.last=frame;gl.bindTexture(gl.TEXTURE_2D,rec.tex);gl.uniform1f(uniform.Alpha,p.opacity);gl.bufferData(gl.ARRAY_BUFFER,volumeBillboardQuad(camera,p.point,p.bounds),gl.DYNAMIC_DRAW);gl.drawArrays(gl.TRIANGLES,0,6);drawn++;
    }
    gl.disableVertexAttribArray(pos);gl.disableVertexAttribArray(uv);gl.disable(gl.BLEND);gl.depthMask(true);
   }
   for(const [key,rec] of textures)if(frame-rec.last>180||textures.size>160&&frame-rec.last>1){gl.deleteTexture(rec.tex);textures.delete(key);}
   metrics={drawn,textures:textures.size,uploads};return metrics;
  },
  get metrics(){return metrics;},
  destroy(){for(const r of textures.values())gl.deleteTexture(r.tex);textures.clear();gl.deleteBuffer(buffer);gl.deleteProgram(program);}
 };
}
