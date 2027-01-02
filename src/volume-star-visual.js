import {volumeDepth,vdot} from '../shared/simulation/planet-volume.js';
import {sampleSurfaceLight} from './volume-surface-light-field.js';
import {volumeCachedRadial} from '../shared/simulation/volume-spatial-memo.js';
import {volumeStarIllumination,volumeStarTintFromIllumination,VOLUME_STAR_INITIAL} from '../shared/simulation/volume-star-light.js';
// One world-space optical palette. Day air remains close to the existing
// slate-blue fog; at night it is darker and cooler. Never tint emissive
// overlays, UI or cave art with the surface light.
export function volumeStarAir(point,direction=VOLUME_STAR_INITIAL){
 const {day,warmth}=volumeStarIllumination(point,direction);
 return [.072+day*(.151+.025*warmth),.092+day*.179,.145+day*(.169-.025*warmth)];
}
// The observer crossing an entrance does not switch off the star for
// objects still outdoors. Use real local depth for reflected light, and
// retain the local shadow map while the nearby surface can be visible.
export function volumeLocalStarCut(world,point){return Math.max(0,Math.min(1,(volumeDepth(world,point)-15)/85));}
const ease=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
// Keep nearby exterior fully lit through all shallow cave states, then
// release the unused star map gradually rather than switching darkness off.
// One continuous solar handover for both WebGL contexts and CPU fallback.
// The previous GPU -0.02 and CPU +0.045 observer cutoffs produced distinct
// visible jumps when crossing the terminator. Keep full daylight and fade
// before retiring the map; local CPU rays separately fade at their horizon.
export function volumeStarObserverFade(position,star=VOLUME_STAR_INITIAL){return position?ease((vdot(volumeCachedRadial(position),star)+.10)/.125):1;}
export function volumeStarLocalShadowFade(point,star=VOLUME_STAR_INITIAL){return ease((vdot(volumeCachedRadial(point),star)-.035)/.04);}
export function volumeStarShadowStrength(camera,depth,position){if(camera?.starShadows===false||!Number.isFinite(depth)||depth>=180||(camera?.orbitBlend??0)>=.85)return 0;return (1-ease((depth-130)/50))*(1-ease(((camera?.orbitBlend??0)-.65)/.20))*volumeStarObserverFade(position,camera?.starDirection??VOLUME_STAR_INITIAL);}
export function volumeStarShadowNeeded(camera,depth,position){return volumeStarShadowStrength(camera,depth,position)>0;}
export function volumeStarTint(point,direction=VOLUME_STAR_INITIAL,cut=0,exposure=1,field=null){const illumination=volumeStarIllumination(point,direction),tint=volumeStarTintFromIllumination(illumination,cut),day=illumination.day,local=cut<.65&&field?.count?sampleSurfaceLight(field,point):null;return tint.map((v,i)=>{const a=v*(1-.23*(1-exposure)*day*(1-cut));return local?a+(1-a)*Math.min(.9,local[i]*2.6)*(1-cut):a;});}
export const starTintHex=rgb=>(Math.round(rgb[0]*255)<<16)|(Math.round(rgb[1]*255)<<8)|Math.round(rgb[2]*255);
export const multiplyStarColor=(color,rgb)=>rgb?((Math.round((color>>16&255)*rgb[0])<<16)|(Math.round((color>>8&255)*rgb[1])<<8)|Math.round((color&255)*rgb[2])):color;
export const VOLUME_STAR_DIRECT_LEVELS=20,VOLUME_STAR_DIRECT_MIN=1/VOLUME_STAR_DIRECT_LEVELS-1e-5;
export const volumeStarGLSL=()=>`
float starDay(vec3 radial,vec3 star){return smoothstep(-.19,.18,dot(radial,star));}
float starWarmth(vec3 radial,vec3 star){return 1.-smoothstep(.06,.40,dot(radial,star));}
float starDirect(vec3 radial,vec3 normal,vec3 star){return smoothstep(-.025,.075,dot(radial,star))*max(0.,dot(normal,star));}
vec3 starObjectTint(vec3 radial,vec3 star,float cut){float day=starDay(radial,star),warm=starWarmth(radial,star);return mix(vec3(.43,.53,.66)+day*vec3(.57,.47-.08*warm,.34-.18*warm),vec3(1.),smoothstep(.08,.75,cut));}
vec3 starTerrainLight(vec3 radial,vec3 star,float direct){float day=starDay(radial,star),warm=starWarmth(radial,star);return vec3(.24,.32,.45)+day*vec3(.27,.29,.26)+floor(direct*${VOLUME_STAR_DIRECT_LEVELS}.)/${VOLUME_STAR_DIRECT_LEVELS}.*mix(vec3(.60,.54,.43),vec3(.72,.49,.30),warm);}
vec3 starAir(vec3 radial,vec3 star){float day=starDay(radial,star),warm=starWarmth(radial,star);return vec3(.072,.092,.145)+day*vec3(.151+.025*warm,.179,.169-.025*warm);}
`;
