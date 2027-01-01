import {VOLUME_STAR_INITIAL} from '../shared/simulation/volume-star-light.js';
import {planetSurfaceRadius,vadd,vscale,vsub,vnorm,vdot,vlength} from '../shared/simulation/planet-volume.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
// Initial stellar direction for legacy geometric tests; the live map uses
// the shared clock, and contact shapes do not depend on direction.
export const VOLUME_SUN=VOLUME_STAR_INITIAL;
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
export function volumeShadowGeometry(world,ground,width,height,objectHeight,light=VOLUME_SUN){
 const up=vnorm(ground),elevation=vdot(up,light),tangent=vsub(light,vscale(up,elevation)),away=vlength(tangent)>.001?vscale(vnorm(tangent),-1):planetTangentBasis(up).forward;
 const side=planetTangentBasis(up,away).right,baseRadius=vlength(ground)-planetSurfaceRadius(world,up);
 // Sample the continuous relief under each decal vertex. Its XYZ orientation
 // does not change when the player orbits, zooms or switches camera mode.
 const sample=(along,across)=>{const n=vnorm(vadd(ground,vadd(vscale(away,along),vscale(side,across))));return vscale(n,planetSurfaceRadius(world,n)+baseRadius+.45);};
 const ring=(center,major,minor,alpha)=>({alpha,points:Array.from({length:12},(_,i)=>{const a=i*Math.PI/6;return sample(center+major*Math.cos(a),minor*Math.sin(a));})});
 const r=Math.max(width,height)*.5,contact=ring(0,r*.78,r*.67,.17),soft=ring(0,r*1.04,r*.89,.065);
 if(elevation<=.15||objectHeight<8)return [soft,contact];
 const length=clamp(objectHeight*vlength(tangent)/Math.max(.15,elevation),0,100),fade=clamp(elevation*3,0,1);
 return [ring(length*.46,r*.75+length*.56,r*.62,.075*fade),ring(length*.42,r*.52+length*.44,r*.45,.09*fade),soft,contact];
}

// Hot contact-decal path: the same exact world-to-screen formula as
// projectPlanetPoint, but compute screen bounds in the same pass, avoiding
// temporary 3D deltas, projection objects and repeated array scans.
export function volumeShadowProjector(camera){
 const [ex,ey,ez]=camera.eye,[vx,vy,vz]=camera.view,[rx,ry,rz]=camera.right,[ux,uy,uz]=camera.up,w=camera.width,h=camera.height,blend=camera.perspective??1,base=camera.distance*(1-blend);
 return vertices=>{const points=[];let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;for(const p of vertices){const x=p[0]-ex,y=p[1]-ey,z=p[2]-ez,depth=x*vx+y*vy+z*vz;if(depth<=camera.near||depth>camera.far)return null;const scale=camera.scale/(base+depth*blend),sx=w/2+(x*rx+y*ry+z*rz)*scale,sy=h/2-(x*ux+y*uy+z*uz)*scale;points.push({x:sx,y:sy});minX=Math.min(minX,sx);minY=Math.min(minY,sy);maxX=Math.max(maxX,sx);maxY=Math.max(maxY,sy);}return maxX< -30||minX>w+30||maxY< -30||minY>h+30?null:points;};
}
