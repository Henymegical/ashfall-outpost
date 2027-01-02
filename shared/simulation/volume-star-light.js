import {vnorm,vdot} from './planet-volume.js';
import {volumeCachedRadial} from './volume-spatial-memo.js';

// One compressed visual day per 24 minutes of authoritative play, never wall
// clock or camera yaw. This is a fictional planet's presentation clock;
// it does not yet change heat, ecology, recipes or solar power.
export const VOLUME_SOLAR_PERIOD_MS=24*60*1000;
export const VOLUME_STAR_INITIAL=vnorm([-.3,-.5,.9]);
export const solarClock=value=>Number.isFinite(value)?((value%VOLUME_SOLAR_PERIOD_MS)+VOLUME_SOLAR_PERIOD_MS)%VOLUME_SOLAR_PERIOD_MS:0;
export const volumeSolarPhase=clock=>solarClock(clock)*2*Math.PI/VOLUME_SOLAR_PERIOD_MS;
export function volumeStarDirection(clock=0){
 const a=volumeSolarPhase(clock),c=Math.cos(a),s=Math.sin(a),[x,y,z]=VOLUME_STAR_INITIAL;
 return [x*c+z*s,y,z*c-x*s];
}
// Inverse of the rotating planet's photometric frame: distant background
// stars remain fixed relative to the primary star rather than the camera.
export function volumeCelestialDirection(direction,clock=0){const a=volumeSolarPhase(clock),c=Math.cos(a),s=Math.sin(a),[x,y,z]=direction;return [x*c-z*s,y,z*c+x*s];}
// Rotation is about the world's Y axis. Local apparent solar time is the
// hour angle on that equatorial plane, not the global preview phase. At
// either rotation pole longitude (and hence local solar time) is undefined.
export function volumeLocalSolarMinute(point,direction){
 const p=vnorm(point),star=vnorm(direction);if(Math.hypot(p[0],p[2])<1e-6||Math.hypot(star[0],star[2])<1e-6)return null;
 const angle=Math.atan2(star[0]*p[2]-star[2]*p[0],star[0]*p[0]+star[2]*p[2]);
 const minute=(720+angle*720/Math.PI+1440)%1440;return Math.floor(minute+1e-9)%1440;
}
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
// Surface daylight is radial, independent of the mesh's/camera's orientation.
// Direct illumination disappears below the physical horizon; diffuse sky
// light remains briefly through twilight and retains deliberately legible night.
export function volumeStarIllumination(point,direction,normal=null){
 const radial=volumeCachedRadial(point),horizon=vdot(radial,direction),day=smooth(-.19,.18,horizon),direct=smooth(-.025,.075,horizon)*Math.max(0,vdot(normal??radial,direction));
 const warmth=1-smooth(.06,.40,horizon);
 return {horizon,day,direct,warmth};
}
export function volumeStarObjectTint(point,direction,cut=0){return volumeStarTintFromIllumination(volumeStarIllumination(point,direction),cut);}
export function volumeStarTintFromIllumination({day,warmth},cut=0){
 const cave=smooth(.08,.75,cut);
 const rgb=[.43+day*.57,.53+day*(.47-.08*warmth),.66+day*(.34-.18*warmth)];
 return rgb.map(v=>v+(1-v)*cave);
}
