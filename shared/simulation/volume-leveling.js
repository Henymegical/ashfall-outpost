import {canonicalVolumeCell,physicalVolumeGridGround,volumeDistanceToFootprint} from './volume-grid.js';
import {planetTangentBasis} from './planet-camera.js';
import {raycastVolume} from './planet-volume-mesh.js';
import {VOLUME_DIG_REACH,planetSurfaceRadius,volumeDepth,vadd,vscale,vnorm,vlength,vsub,gradeVolumeSurface,terraformVolumeSurface} from './planet-volume.js';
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

export const VOLUME_BRUSH_RADII=Object.freeze([24,36,48]),VOLUME_BRUSH_INTERVAL=300;
export function volumeTerraformGuard(world,plan,player,props=[],otherPlayers=[]){
 if(!plan||volumeDepth(world,player)>=30)return 'wrong-zone';const {center,radius,targetRadius}=plan,d=vlength(vsub(center,player));
 if(d>VOLUME_DIG_REACH)return 'out-of-range';if(d<radius+10||otherPlayers.some(p=>vlength(vsub(center,p))<radius+10))return 'player-blocking';
 if(world.entrances.some(m=>vlength(vsub(m.surface,center))<radius+90||vlength(vsub(m.tunnel[1],center))<radius+70))return 'protected-mouth';
 if(props.some(p=>!p.volumeNatural&&p.kind!=='deposit'&&p.hp!==0&&volumeDistanceToFootprint(center,p,world.radius)<radius+8))return 'occupied';
 if(Math.abs(targetRadius-vlength(center))>60)return 'height-range';return null;
}
export function applyVolumeTerraform(world,plan,player,props=[],others=[],stone=0){const error=volumeTerraformGuard(world,plan,player,props,others);return error?{error,reward:{},dirty:[],changed:0,spent:0}:terraformVolumeSurface(world,plan.center,plan.targetRadius,plan.radius,stone);}
