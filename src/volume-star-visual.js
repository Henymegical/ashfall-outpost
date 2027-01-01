import {sampleSurfaceLight} from './volume-surface-light-field.js';
import {volumeStarIllumination,volumeStarObjectTint,VOLUME_STAR_INITIAL} from '../shared/simulation/volume-star-light.js';
// One world-space optical palette. Day air remains close to the existing
// slate-blue fog; at night it is darker and cooler. Never tint emissive
// overlays, UI or cave art with the surface light.
export function volumeStarAir(point,direction=VOLUME_STAR_INITIAL){
 const {day,warmth}=volumeStarIllumination(point,direction);
 return [.072+day*(.151+.025*warmth),.092+day*.179,.145+day*(.169-.025*warmth)];
}
export function volumeStarTint(point,direction=VOLUME_STAR_INITIAL,cut=0,exposure=1,field=null){const tint=volumeStarObjectTint(point,direction,cut),day=volumeStarIllumination(point,direction).day,local=cut<.65&&field?.count?sampleSurfaceLight(field,point):null;return tint.map((v,i)=>{const a=v*(1-.23*(1-exposure)*day*(1-cut));return local?a+(1-a)*Math.min(.9,local[i]*2.6)*(1-cut):a;});}
export const starTintHex=rgb=>(Math.round(rgb[0]*255)<<16)|(Math.round(rgb[1]*255)<<8)|Math.round(rgb[2]*255);
export const multiplyStarColor=(color,rgb)=>rgb?((Math.round((color>>16&255)*rgb[0])<<16)|(Math.round((color>>8&255)*rgb[1])<<8)|Math.round((color&255)*rgb[2])):color;
export const volumeStarGLSL=()=>`
float starDay(vec3 radial,vec3 star){return smoothstep(-.19,.18,dot(radial,star));}
float starWarmth(vec3 radial,vec3 star){return 1.-smoothstep(.06,.40,dot(radial,star));}
float starDirect(vec3 radial,vec3 normal,vec3 star){return smoothstep(-.025,.075,dot(radial,star))*max(0.,dot(normal,star));}
vec3 starObjectTint(vec3 radial,vec3 star,float cut){float day=starDay(radial,star),warm=starWarmth(radial,star);return mix(vec3(.43,.53,.66)+day*vec3(.57,.47-.08*warm,.34-.18*warm),vec3(1.),smoothstep(.08,.75,cut));}
vec3 starTerrainLight(vec3 radial,vec3 normal,vec3 star,float visibility){float day=starDay(radial,star),warm=starWarmth(radial,star),direct=starDirect(radial,normal,star)*visibility;return vec3(.24,.32,.45)+day*vec3(.27,.29,.26)+floor(direct*20.)/20.*mix(vec3(.60,.54,.43),vec3(.72,.49,.30),warm);}
vec3 starAir(vec3 radial,vec3 star){float day=starDay(radial,star),warm=starWarmth(radial,star);return vec3(.072,.092,.145)+day*vec3(.151+.025*warm,.179,.169-.025*warm);}
`;
