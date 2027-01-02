import {vdot,vadd,vsub,vscale,vnorm} from './planet-volume.js';
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export function planetTangentBasis(radial,heading=null){
 const up=vnorm(radial),north=heading??(Math.abs(up[2])>.93?[1,0,0]:[0,0,1]);let tangent=vsub(north,vscale(up,vdot(north,up)));
 if(Math.hypot(...tangent)<1e-6){const f=Math.abs(up[0])>.9?[0,1,0]:[1,0,0];tangent=vsub(f,vscale(up,vdot(f,up)));}
 const forward=vnorm(tangent),right=vnorm(cross(forward,up));return {up,forward,right};
}
export function carryPlanetHeading(previous,up){
 const a=vnorm(previous.up),b=vnorm(up),c=vdot(a,b);
 if(c<-.99999)return planetTangentBasis(b,previous.forward);
 return planetTangentBasis(b,vsub(previous.forward,vscale(vadd(a,b),vdot(previous.forward,b)/(1+c))));
}
// Perspective camera follows local radial up and a transported tangent basis.
// Far terrain actually bends away, never merely draws a flat circle overlay.
export function makePlanetCamera(position,frame,{yaw=0,pitch=.60,distance=420,fov=55,width=1280,height=800,far=4300,perspective=1,zoom=1,near=3}={}){
 const c=Math.cos(yaw),s=Math.sin(yaw),right=vadd(vscale(frame.right,c),vscale(frame.forward,s)),forward=vadd(vscale(frame.forward,c),vscale(frame.right,-s));
 const target=vadd(position,vscale(frame.up,15)),eye=vadd(target,vadd(vscale(frame.up,distance*Math.sin(pitch)),vscale(forward,-distance*Math.cos(pitch))));
 const view=vnorm(vsub(target,eye)),cameraUp=vnorm(cross(right,view)),scale=height/(2*Math.tan(fov*Math.PI/360))*zoom;
 // Hybrid orthographic projection has a virtual eye behind the nominal
 // camera. Its near plane may safely be negative as long as clip W stays positive.
 if(near<0&&perspective>0)near=Math.max(near,(1-distance*(1-perspective))/perspective);
 return {eye,view,right,up:cameraUp,target,width,height,scale,near,far,yaw,pitch,distance,perspective};
}
export function projectPlanetPoint(camera,p){
 // Same optical equation and multiplication order, without allocating a
 // temporary relative vector for every sprite, marker and model vertex.
 const x=p[0]-camera.eye[0],y=p[1]-camera.eye[1],z0=p[2]-camera.eye[2],v=camera.view,z=x*v[0]+y*v[1]+z0*v[2];if(z<=camera.near||z>camera.far)return null;
 const blend=camera.perspective??1,s=camera.scale/(camera.distance*(1-blend)+z*blend),r=camera.right,u=camera.up;return {x:camera.width/2+(x*r[0]+y*r[1]+z0*r[2])*s,y:camera.height/2-(x*u[0]+y*u[1]+z0*u[2])*s,z,scale:s};
}
// A fresh camera object is constructed each render frame. A stationary
// camera's exact rays are nevertheless identical, even as fog time changes.
// Compare only optical inputs, with no angular approximation or quantization.
export function samePlanetRayCamera(a,b){
 if(a===b)return Boolean(a);if(!a||!b)return false;
 for(const k of ['width','height','scale','distance','near','far','perspective'])if(a[k]!==b[k])return false;
 for(const k of ['eye','view','right','up']){if(a[k]?.length!==3||b[k]?.length!==3)return false;for(let i=0;i<3;i++)if(a[k][i]!==b[k][i])return false;}
 return true;
}
export function planetScreenRay(camera,x,y){
 const p=camera.perspective??1,offset=vadd(vscale(camera.right,(x-camera.width/2)/camera.scale),vscale(camera.up,(camera.height/2-y)/camera.scale));
 const origin=vadd(camera.eye,vscale(offset,camera.distance*(1-p))),direction=vnorm(vadd(camera.view,vscale(offset,p)));
 if(camera.near>=0)return {origin,direction};
 const shift=camera.near/Math.max(.001,vdot(direction,camera.view));
 return {origin:vadd(origin,vscale(direction,shift)),direction,distanceOffset:-shift};
}

// Keep the actual eye in traversable volume. The camera approaches the actor
// smoothly in a tight tunnel instead of jumping to a new scene or looking
// through the solid shell.
export function constrainPlanetCamera(world,camera,sample){
 const d=vsub(camera.eye,camera.target),length=Math.hypot(...d);
 let fraction=1;
 for(let traveled=8;traveled<=length;traveled+=8){const t=traveled/length,p=vadd(camera.target,vscale(d,t));if(sample(world,p)>-3){fraction=Math.max(.035,(traveled-10)/length);break;}}
 if(fraction>=1)return camera;
 const eye=vadd(camera.target,vscale(d,fraction)),view=vnorm(vsub(camera.target,eye)),up=vnorm(cross(camera.right,view));return {...camera,eye,view,up,distance:camera.distance*fraction};
}

// Project a persistent tangent heading from the actual body position.
export function projectPlanetFacing(camera,position,heading){const a=projectPlanetPoint(camera,position),b=projectPlanetPoint(camera,vadd(position,vscale(heading,24)));if(!a||!b)return {x:0,y:1};const dx=b.x-a.x,dy=b.y-a.y,n=Math.hypot(dx,dy)||1;return {x:dx/n,y:dy/n};}
