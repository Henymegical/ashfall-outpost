import {VOLUME_RADIUS,planetSurfaceRadius,vnorm,vscale,vlength} from './planet-volume.js';
import {raycastVolume} from './planet-volume-mesh.js';
// Transitional adapter for the existing authored base's grid. The canonical
// physical position is XYZ; old grid coordinates retain identity for existing
// factory recipes, belts, inventories and saves within the initial district.
export const LEGACY_ORIGIN={x:1120,y:1010},VOLUME_BASE_CHART_LIMIT=1700;
export function legacyGridRadial(x,y){return vnorm([(x-LEGACY_ORIGIN.x)/VOLUME_RADIUS,(y-LEGACY_ORIGIN.y)/VOLUME_RADIUS,1]);}
export function legacyVolumeGrid(position){const n=vnorm(position);if(n[2]<.40)return null;return {x:LEGACY_ORIGIN.x+VOLUME_RADIUS*n[0]/n[2],y:LEGACY_ORIGIN.y+VOLUME_RADIUS*n[1]/n[2]};}
export function inVolumeBaseGrid(p){return !!p&&Math.hypot(p.x-LEGACY_ORIGIN.x,p.y-LEGACY_ORIGIN.y)<VOLUME_BASE_CHART_LIMIT;}
export function volumeGridGround(world,x,y,{accurate=false}={}){
 const n=legacyGridRadial(x,y),r=planetSurfaceRadius(world,n);
 if(accurate){const hit=raycastVolume(world,vscale(n,r+80),vscale(n,-1),360);if(hit)return hit.point;}
 return vscale(n,r);
}
export function volumeLevelFootprint(world,x,y,w,h,tolerance=5){
 const points=[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x+w/2,y+h/2]].map(([a,b])=>volumeGridGround(world,a,b,{accurate:true}));
 return Math.max(...points.map(vlength))-Math.min(...points.map(vlength))<=tolerance;
}
