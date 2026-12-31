import {vdot,vsub,vscale,vadd,vnorm} from '../shared/simulation/planet-volume.js';
import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';

// Model coordinates are chart units: +X is increasing chart x, +Y is
// increasing chart y, and +Z is outward from the actual support plane.
// This also retains the small intentional vertical exaggeration of the
// established industrial art. It is part of the world-space model, not an
// angle-dependent stretch of its silhouette.
export function volumeBuildingProjection(camera,point,axes,heightScale=Math.SQRT2){
 const q=projectPlanetPoint(camera,point);if(!q||!axes)return null;
 const blend=camera.perspective??1,denom=camera.distance*(1-blend)+q.z*blend;
 const at=vsub(point,camera.eye),cx=vdot(at,camera.right)/denom,cy=-vdot(at,camera.up)/denom;
 const vectors=[axes.chartX,axes.chartY,vscale(axes.up,heightScale)];
 const depth=vectors.map(v=>vdot(v,camera.view));
 return {x:vectors.map((v,i)=>vdot(v,camera.right)-cx*blend*depth[i]),y:vectors.map((v,i)=>-vdot(v,camera.up)-cy*blend*depth[i]),depth,w:depth.map(v=>v*blend/denom)};
}
export function volumeModelPoint(point,axes,vertex,heightScale=Math.SQRT2){return vadd(point,vadd(vadd(vscale(axes.chartX,vertex[0]),vscale(axes.chartY,vertex[1])),vscale(axes.up,vertex[2]*heightScale)));}
export function projectVolumeModelVertex(p,v){if(!p)return null;const w=1+vdot(p.w,v);return [vdot(p.x,v)/w,vdot(p.y,v)/w];}
export function sameVolumeBuildingProjection(a,b,epsilon=.00035){
 if(!a||!b)return a===b;
 return ['x','y','depth','w'].every(k=>a[k].every((v,i)=>Math.abs(v-b[k][i])<(k==='w'?epsilon/200:epsilon)));
}

// A belt is a shallow track. A single shared rasterized track can be mapped
// onto the precise local ground-plane axes by a two-axis affine transform.
// This saves hundreds of per-cell framebuffer draws in a factory. Only use
// it if the raised rail's projection stays close to the true local height.
export function volumeBeltWarp(reference,local){
 if(!reference||!local)return null;
 const [a,b]=reference.x,[c,d]=reference.y,det=a*d-b*c;
 if(Math.abs(det)<.21)return null;
 const [e,f]=local.x,[g,h]=local.y;
 const m=[(e*d-f*c)/det,(f*a-e*b)/det,(g*d-h*c)/det,(h*a-g*b)/det];
 const detM=m[0]*m[3]-m[1]*m[2];if(detM<.35||detM>2.7||m.some(x=>Math.abs(x)>2.0))return null;
 const [zx,zy]=warpVolumeBeltPoint(m,reference.x[2],reference.y[2]);
 if(Math.hypot(zx-local.x[2],zy-local.y[2])>.25)return null;
 // Projective interpolation across a single 32-unit tile is small; bound
 // the worst actual endpoint/corner discrepancy rather than assuming it.
 for(const v of [[-16,-16,0],[-16,16,0],[16,-16,0],[16,16,0]]){const [x,y]=projectVolumeModelVertex(reference,v),[xx,yy]=warpVolumeBeltPoint(m,x,y),[tx,ty]=projectVolumeModelVertex(local,v);if(Math.hypot(xx-tx,yy-ty)>.6)return null;}
 return m;
}
export function warpVolumeBeltPoint(m,x,y){return m?[m[0]*x+m[1]*y,m[2]*x+m[3]*y]:[x,y];}
export function unwarpVolumeBeltPoint(m,x,y){if(!m)return [x,y];const d=m[0]*m[3]-m[1]*m[2];return [(m[3]*x-m[1]*y)/d,(-m[2]*x+m[0]*y)/d];}

// A stable subgroup for a different cross-slope inside the same 128-unit
// patch. Quantize physical slopes, not camera angles, so the shared texture
// never jumps simply because the player walks or rotates their camera.
export function volumeBeltSlopeBand(reference,axes,step=.16){
 const radial=vnorm(reference.point),ix=Math.round(vdot(axes.chartX,radial)/step),iy=Math.round(vdot(axes.chartY,radial)/step);
 const axis=(v,n)=>vadd(vsub(v,vscale(radial,vdot(v,radial))),vscale(radial,n*step));
 const chartX=axis(reference.axes.chartX,ix),chartY=axis(reference.axes.chartY,iy),cross=[chartX[1]*chartY[2]-chartX[2]*chartY[1],chartX[2]*chartY[0]-chartX[0]*chartY[2],chartX[0]*chartY[1]-chartX[1]*chartY[0]];
 let up=vnorm(cross);if(vdot(up,radial)<0)up=vscale(up,-1);
 return {id:ix+':'+iy,point:reference.point,axes:{chartX,chartY,up,east:vnorm(chartX),south:vnorm(chartY)}};
}
