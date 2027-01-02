import {densityNode,VOLUME_VOXEL,vnorm,vlength,vdot,vsub,volumeDepth} from '../shared/simulation/planet-volume.js';
// Use exactly the same camera-local rock removal for world colour and
// sprite depth. No simulation density, ore, collision or other cave changes.
export const volumeLocalCameraApertureGLSL=()=>`
uniform vec4 uCameraAperture,uCameraApertureAxis,uCameraMask;uniform sampler2D uCameraMaskTexture;
float volumeCameraConnected(vec3 p){
 if(uCameraMask.w<1.)return 1.;
 vec3 q=floor(p/16.+vec3(.5))-uCameraMask.xyz;float s=uCameraMask.w;
 if(any(lessThan(q,vec3(0.)))||any(greaterThanEqual(q,vec3(s))))return 0.;
 return texture2D(uCameraMaskTexture,vec2((q.x+.5)/s,(q.y+q.z*s+.5)/(s*s))).r;
}

float volumeLocalCameraAperture(vec3 p){
 if(uCameraAperture.w<=0.)return 0.;
 vec3 delta=p-uCameraAperture.xyz;
 float along=dot(delta,uCameraApertureAxis.xyz);
 if(along<0.||along>uCameraApertureAxis.w)return 0.;
 float radius=length(delta-uCameraApertureAxis.xyz*along);
 // A small bounded cylinder ahead of the explorer; keep the passage behind
 // them and the rest of the planet completely physical and opaque.
 return 1.-smoothstep(uCameraAperture.w-5.,uCameraAperture.w,radius);
}
`;
export function volumeLocalCameraApertureUniforms(camera){const a=camera?.interior?camera.localAperture:null;return {center:a?[...a.center,a.radius]:[0,0,0,0],axis:a?[...a.axis,a.length]:[0,0,1,0]};}

// A small connected volume around the player, sampled from the authoritative
// density lattice. Only the walls of this connected air are exposed by the
// camera cut: independent chambers and the distant surface remain hidden.
export function createVolumeCameraMask(world,point,side=19){
 const half=side>>1,origin=point.map(x=>Math.round(x/VOLUME_VOXEL)-half),n=side**3,air=new Uint8Array(n),visited=new Uint8Array(n),queue=new Int32Array(n),pixels=new Uint8Array(n*4),id=(x,y,z)=>x+side*(y+side*z),inside=(x,y,z)=>x>=0&&y>=0&&z>=0&&x<side&&y<side&&z<side;
 // Do not flood back out to the exterior just because the entrance is
 // geographically connected. The local observation volume follows the
 // explorer, with a tighter ceiling and no far-out branches.
 const radial=vnorm(point),depth=world.radius?volumeDepth(world,point):100,above=Math.max(16,Math.min(48,depth-12));
 let start=-1,best=Infinity;for(let z=0;z<side;z++)for(let y=0;y<side;y++)for(let x=0;x<side;x++){const i=id(x,y,z),at=[(origin[0]+x)*16,(origin[1]+y)*16,(origin[2]+z)*16],delta=vsub(at,point),height=vdot(delta,radial);if(vlength(delta)>128||height>above||height< -80)continue;const d=densityNode(world,origin[0]+x,origin[1]+y,origin[2]+z);if(d>=0)continue;air[i]=1;const l=(x-half)**2+(y-half)**2+(z-half)**2;if(l<best){best=l;start=i;}}
 if(start<0||best>9)return {origin,side,pixels,connected:0};
 let head=0,tail=0;queue[tail++]=start;visited[start]=1;while(head<tail){const i=queue[head++],x=i%side,y=Math.floor(i/side)%side,z=Math.floor(i/(side*side));for(const [dx,dy,dz] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]){const a=x+dx,b=y+dy,c=z+dz;if(!inside(a,b,c))continue;const j=id(a,b,c);if(air[j]&&!visited[j]){visited[j]=1;queue[tail++]=j;}}}
 for(let k=0;k<tail;k++){const i=queue[k],x=i%side,y=Math.floor(i/side)%side,z=Math.floor(i/(side*side));for(let dz=-1;dz<=1;dz++)for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const a=x+dx,b=y+dy,c=z+dz;if(inside(a,b,c)){const at=[(origin[0]+a)*16,(origin[1]+b)*16,(origin[2]+c)*16],delta=vsub(at,point),height=vdot(delta,radial);if(vlength(delta)>146||height>above+12||height< -96)continue;const j=id(a,b,c)*4;pixels[j]=255;pixels[j+3]=255;}}}
 return {origin,side,pixels,connected:tail};
}
export function volumeCameraMaskContains(mask,point){if(!mask)return true;const q=point.map((v,i)=>Math.round(v/VOLUME_VOXEL)-mask.origin[i]),s=mask.side;if(q.some(v=>v<0||v>=s))return false;return mask.pixels[(q[0]+s*(q[1]+s*q[2]))*4]>0;}
export function createVolumeCameraMaskTexture(gl){
 const unit=7,texture=gl.createTexture();let source=null;
 gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,texture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0,255]));gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.activeTexture(gl.TEXTURE0);
 return {bind(mask,loc,sampler){gl.uniform1i(sampler,unit);gl.uniform4fv(loc,mask?[...mask.origin,mask.side]:[0,0,0,0]);gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,texture);if(mask&&source!==mask){gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,mask.side,mask.side*mask.side,0,gl.RGBA,gl.UNSIGNED_BYTE,mask.pixels);source=mask;}gl.activeTexture(gl.TEXTURE0);},destroy(){gl.deleteTexture(texture);}};
}
