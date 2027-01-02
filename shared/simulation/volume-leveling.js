import {canonicalVolumeCell,physicalVolumeGridGround,volumeDistanceToFootprint} from './volume-grid.js';
import {planetTangentBasis} from './planet-camera.js';
import {raycastVolume} from './planet-volume-mesh.js';
import {VOLUME_DIG_REACH,VOLUME_BRUSH_MAX_DEPTH,volumeSurfaceBrushActor,volumeSurfaceBrushTarget,volumeBrushSurfaceRadius,planetSurfaceRadius,volumeDepth,vadd,vscale,vnorm,vlength,vsub,vdot,gradeVolumeSurface,terraformVolumeSurface,backfillVolumeCave} from './planet-volume.js';
export const VOLUME_LEVEL_RADIUS=48,VOLUME_LEVEL_COOLDOWN=950;
const groundAt=(world,point)=>{const n=vnorm(point),r=planetSurfaceRadius(world,n),hit=raycastVolume(world,vscale(n,r+80),vscale(n,-1),140);return hit&&volumeDepth(world,hit.point)<30?hit.point:null;};
export function volumeLevelPlan(world,hit){
 const cell=canonicalVolumeCell(hit),center=physicalVolumeGridGround(world,cell.x+16,cell.y+16,{accurate:true,faceHint:cell.face});
 if(!center||volumeDepth(world,center)>28)return null;
 const frame=planetTangentBasis(center),heights=[vlength(center)];
 for(let i=0;i<8;i++){const a=i*Math.PI/4,p=vadd(center,vadd(vscale(frame.right,Math.cos(a)*32),vscale(frame.forward,Math.sin(a)*32))),ground=groundAt(world,p);if(!ground)return null;heights.push(vlength(ground));}
 const high=Math.max(...heights),low=Math.min(...heights),targetRadius=Math.max(low,high-24);
 return {center,cell,high,low,targetRadius,radius:VOLUME_LEVEL_RADIUS};
}
export function volumeLevelGuard(world,plan,player,props=[],otherPlayers=[]){
 if(!plan||volumeDepth(world,player)>=30)return 'wrong-zone';
 const {center,radius,high,low}=plan,d=vlength(vsub(center,player));
 if(d>VOLUME_DIG_REACH)return 'out-of-range';
 if(d<radius+10||otherPlayers.some(p=>vlength(vsub(center,p))<radius+10))return 'player-blocking';
 if(world.entrances.some(m=>vlength(vsub(m.surface,center))<radius+90||vlength(vsub(m.tunnel[1],center))<radius+70))return 'protected-mouth';
 if(props.some(p=>p.kind!=='deposit'&&p.hp!==0&&volumeDistanceToFootprint(center,p,world.radius)<radius+8))return 'occupied';
 if(high-low<=7)return 'already-level';
 return null;
}
export function applyVolumeLevel(world,plan,player,props=[],otherPlayers=[]){
 const error=volumeLevelGuard(world,plan,player,props,otherPlayers);
 return error?{error,reward:{},dirty:[],changed:0}:gradeVolumeSurface(world,plan.center,plan.targetRadius,plan.radius);
}

export const VOLUME_BRUSH_RADII=Object.freeze([24,36,48,56,72]),VOLUME_BRUSH_INTERVAL=400,VOLUME_BRUSH_REACH=150;
// A brush may overlap feet or foundations. Keep the actual protected
// columns intact rather than refusing the whole circle.
export function volumeTerraformMask(world,plan,player,props=[],otherPlayers=[]){
 const nearActors=[player,...otherPlayers].filter(p=>vlength(vsub(p,plan.center))<plan.radius+52),nearBuildings=props.filter(p=>!p.volumeNatural&&p.kind!=='deposit'&&p.hp!==0&&volumeDistanceToFootprint(plan.center,p,world.radius)<plan.radius+30);
 return point=>{
  const ground=vscale(vnorm(point),vlength(plan.center));
  if(nearActors.some(p=>vlength(vsub(ground,vscale(vnorm(p),vlength(plan.center))))<30))return false;
  return !nearBuildings.some(p=>volumeDistanceToFootprint(ground,p,world.radius)<20);
 };
}
export function volumeTerraformGuard(world,plan,player,props=[],otherPlayers=[]){
 if(!plan||!volumeSurfaceBrushActor(world,player))return 'wrong-zone';const {center,radius,targetRadius}=plan,d=vlength(vsub(center,player));
 if(d>VOLUME_BRUSH_REACH)return 'out-of-range';
 if(world.entrances.some(m=>vlength(vsub(m.surface,center))<radius+90||vlength(vsub(m.tunnel[1],center))<radius+70))return 'protected-mouth';
 if(!volumeSurfaceBrushTarget(world,center))return 'no-target';if(Math.abs(targetRadius-vlength(center))>VOLUME_BRUSH_MAX_DEPTH)return 'height-range';return null;
}
// A surface brush is aimed by the camera, not a ballistic tool ray. Verify
// the claimed cursor target against the first radial solid surface. An open
// pit floor may be visible from above but hidden by the near rim from the
// avatar's eye. Do not accept a cave floor, arbitrary height, or distant cell.
// Camera contact on a sloping rim can be several metres from the radial
// first surface. Snap only an already exposed nearby surface, not a hidden
// cavern floor or arbitrary claimed point.
export function volumeBrushPointerTarget(world,point){
 if(!Array.isArray(point)||point.length!==3||!point.every(Number.isFinite)||volumeDepth(world,point)>VOLUME_BRUSH_MAX_DEPTH)return null;
 const surface=volumeBrushSurfaceRadius(world,point);if(surface===null||Math.abs(surface-vlength(point))>=24)return null;return vscale(vnorm(point),surface);
}
export function volumeBrushAim(world,actor,point,direction){
 if(!Array.isArray(point)||point.length!==3||!point.every(Number.isFinite)||!volumeSurfaceBrushActor(world,actor.position))return null;
 const head=vadd(actor.position,vscale(actor.frame.up,16)),delta=vsub(point,head);
 if(vlength(vsub(point,actor.position))>VOLUME_BRUSH_REACH||vlength(delta)<1||vdot(vnorm(delta),direction)<.995)return null;
 const surface=volumeBrushSurfaceRadius(world,point);if(surface===null||Math.abs(surface-vlength(point))>8)return null;
 return {point:vscale(vnorm(point),surface)};
}
export function applyVolumeTerraform(world,plan,player,props=[],others=[],stone=0){
 const error=volumeTerraformGuard(world,plan,player,props,others);
 return error?{error,reward:{},dirty:[],changed:0,spent:0}:terraformVolumeSurface(world,plan.center,plan.targetRadius,plan.radius,stone,{canEdit:volumeTerraformMask(world,plan,player,props,others),regolith:true,restore:plan.restore===true});
}

// A small, fill-only brush in existing underground galleries. The target is
// the actual visible floor hit, not a projected surface cell or client height.
export const VOLUME_CAVE_FILL_RADII=Object.freeze([24,36,48]),VOLUME_CAVE_FILL_REACH=85,VOLUME_CAVE_FILL_INTERVAL=400;
const pointSegmentDistance=(p,a,b)=>{const d=vsub(b,a),den=vdot(d,d);if(!den)return vlength(vsub(p,a));const t=Math.max(0,Math.min(1,vdot(vsub(p,a),d)/den));return vlength(vsub(p,vadd(a,vscale(d,t))));};
export function volumeCaveFillGuard(world,hit,player,radius,haul=null){
 if(!hit?.point||!hit.normal||volumeDepth(world,player)<30||volumeDepth(world,hit.point)<30)return 'wrong-zone';
 if(!VOLUME_CAVE_FILL_RADII.includes(radius)||vlength(vsub(hit.point,player))>VOLUME_CAVE_FILL_REACH)return 'out-of-range';
 if(vdot(vnorm(hit.point),hit.normal)<.35)return 'cave-floor-required';
 if(world.entrances.some(m=>vlength(vsub(m.surface,hit.point))<radius+70||vlength(vsub(m.tunnel[1],hit.point))<radius+45))return 'protected-mouth';
 return null;
}
export function volumeCaveFillMask(hit,player,others=[],haul=null){
 const actors=[player,...others].map(p=>vadd(p,vscale(vnorm(p),12))).filter(p=>vlength(vsub(p,hit.point))<120),points=haul?.points??haul?.route?.points??[];
 const segments=[];for(let i=1;i<points.length;i++)if(pointSegmentDistance(hit.point,points[i-1],points[i])<120)segments.push([points[i-1],points[i]]);
 const base=haul?.head?.base;
 return p=>!actors.some(a=>vlength(vsub(p,a))<44)&&!(base&&vlength(vsub(p,base))<48)&&!segments.some(([a,b])=>pointSegmentDistance(p,a,b)<28);
}
export function applyVolumeCaveFill(world,hit,player,radius,others=[],haul=null,stone=0){
 const error=volumeCaveFillGuard(world,hit,player,radius,haul);
 return error?{error,reward:{},dirty:[],changed:0,spent:0}:backfillVolumeCave(world,hit.point,radius,stone,{canEdit:volumeCaveFillMask(hit,player,others,haul)});
}
