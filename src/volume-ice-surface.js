import {volumeIceDistrict,volumeGeology,planetSurfaceRadius,vnorm,vscale,vadd,vdot} from '../shared/simulation/planet-volume.js';
// A direction-anchored local material map covers the exact same natural ice
// district on both the fine density mesh and the distant fallback shell.
// Its relief channel lets fine natural topsoil use the map without painting
// a roof/wall underground. Physical edited triangles retain their own material.
export const ICE_SURFACE_SPAN=160;
export function volumeIceSurfaceDirection(district,radius,x,y){
 const radial=Math.sqrt(Math.max(0,1-(x*x+y*y)/(radius*radius)));
 return vnorm(vadd(vscale(district.radial,radial),vadd(vscale(district.axes[0],x/radius),vscale(district.axes[1],y/radius))));
}
export function createVolumeIceSurfacePatch(world,size=128){
 const district=volumeIceDistrict(world),radius=world.radius,span=ICE_SURFACE_SPAN,data=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const u=(2*(x+.5)/size-1)*span,v=(2*(y+.5)/size-1)*span,n=volumeIceSurfaceDirection(district,radius,u,v),r=planetSurfaceRadius(world,n);
  const k=(y*size+x)*4,relief=Math.max(0,Math.min(65535,Math.round((r-radius+256)*8)));
  data[k]=volumeGeology(world,vscale(n,r-2))==='ice'?255:0;data[k+1]=relief>>8;data[k+2]=relief&255;data[k+3]=255;
 }
 return {data,size,span,radius,radial:district.radial,right:district.axes[0],forward:district.axes[1],minDot:district.minDot};
}
export function volumeIceSurfaceUV(patch,direction){
 const n=vnorm(direction);
 if(vdot(n,patch.radial)<patch.minDot)return null;
 return [.5+vdot(n,patch.right)*patch.radius/(2*patch.span),.5+vdot(n,patch.forward)*patch.radius/(2*patch.span)];
}
export const volumeIceSurfaceGLSL=()=>`
uniform sampler2D uIceSurface;uniform vec3 uIceRadial,uIceRight,uIceForward;uniform float uIceRadius,uIceSpan,uIceMinDot;
float volumeIceSurfaceMaterial(vec3 point,vec3 radial,vec3 normal,float triIce){
 if(uIceSpan<=0.||dot(radial,uIceRadial)<uIceMinDot||uMode>1.5)return triIce;
 vec2 uv=vec2(dot(radial,uIceRight),dot(radial,uIceForward))*uIceRadius/(2.*uIceSpan)+.5;
 if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return triIce;
 vec4 field=texture2D(uIceSurface,uv);
 // The low-detail sphere is deliberately inset. Do not compare its height
 // against fine geometry or turn the ice off when another mesh takes over.
 if(uMode>.5)return field.r;
 // Read actual material after terrain changes, including paid stone fill.
 for(int j=0;j<8;j++){vec4 low=uEditedChunks[j*2],high=uEditedChunks[j*2+1];if(low.w>.5&&all(greaterThanEqual(point,low.xyz))&&all(lessThanEqual(point,high.xyz)))return triIce;}
 float surface=uIceRadius-256.+(field.g*255.*256.+field.b*255.)/8.;
 float top=(1.-smoothstep(11.,23.,abs(length(point)-surface)))*smoothstep(.42,.72,dot(normal,radial));
 return mix(triIce,field.r,top);
}
`;
