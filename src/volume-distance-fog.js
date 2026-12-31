import {vlength,vsub} from '../shared/simulation/planet-volume.js';
import {volumeSurfaceFade} from './volume-nature-stream.js';
// One optical profile for the planet's terrain, rigid models, natural art,
// creatures and their shadows. The range is physical world distance, never
// a screen radius, zoom level or the point at which streaming removes art.
export const VOLUME_FOG_COLOR=0x394550;
export const VOLUME_FOG_START=220,VOLUME_FOG_LENGTH=680,VOLUME_FOG_EXPONENT=1.35;
const channels=[VOLUME_FOG_COLOR>>16&255,VOLUME_FOG_COLOR>>8&255,VOLUME_FOG_COLOR&255];
export const VOLUME_FOG_GLSL_COLOR=`vec3(${channels.map(v=>(v/255).toFixed(8)).join(',')})`;
export const volumeFogOpticalDepth=distance=>Math.pow(Math.max(0,(distance-VOLUME_FOG_START)/VOLUME_FOG_LENGTH),VOLUME_FOG_EXPONENT);
export const volumeFogAmount=(distance,cut=0,enabled=true)=>enabled?(1-Math.exp(-volumeFogOpticalDepth(distance)))*volumeSurfaceFade(cut):0;
// Continuous cloud density, not painted translucent rectangles. It is defined
// in planet coordinates and advected slowly; terrain, sky and sprites agree.
// Two broad bands and a broken smaller-scale modulation avoid hard borders.
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
export function volumeMistDensity(p,t){
 const a=p[0]*.012+p[1]*.005+p[2]*.008+t*.08+Math.sin(p[0]*.004-p[1]*.012+p[2]*.003)*1.9;
 const b=p[0]*.005-p[1]*.009+p[2]*.014-t*.045;
 return smooth(.47,.90,.5+.5*Math.sin(a)*Math.cos(b));
}
export function volumeAtmosphereAmount(origin,point,cut=0,enabled=true,time=0){
 if(!enabled)return 0;
 const d=vlength(vsub(point,origin)),base=volumeFogAmount(d,cut,true);
 const mid=origin.map((v,i)=>v+(point[i]-v)*.55),far=origin.map((v,i)=>v+(point[i]-v)*.83);
 const density=volumeMistDensity(mid,time)*.62+volumeMistDensity(far,time)*.38;
 const extra=.17*smooth(155,590,d)*density*volumeSurfaceFade(cut);
 return base+(1-base)*extra;
}
export const volumeFogAt=(state,point)=>volumeAtmosphereAmount(state.actor.position,point,state.camera.cutaway??0,state.camera.fog!==false,state.camera.atmosphereTime??0);
export function volumeFogColor(color,fog){if(!(fog>0))return color;const a=1-fog,r=Math.round((color>>16&255)*a+channels[0]*fog),g=Math.round((color>>8&255)*a+channels[1]*fog),b=Math.round((color&255)*a+channels[2]*fog);return (r<<16)|(g<<8)|b;}
export const volumeFogGLSL=()=>`
float worldFog(float distance, float cutaway){return (1.-exp(-pow(max(0.,(distance-${VOLUME_FOG_START}.0)/${VOLUME_FOG_LENGTH}.0),${VOLUME_FOG_EXPONENT})))*(1.-smoothstep(.08,.94,cutaway));}
float worldMistDensity(vec3 p,float time){
 float a=dot(p,vec3(.012,.005,.008))+time*.08+sin(dot(p,vec3(.004,-.012,.003)))*1.9;
 float b=dot(p,vec3(.005,-.009,.014))-time*.045;
 return smoothstep(.47,.90,.5+.5*sin(a)*cos(b));
}
float worldAtmosphere(vec3 origin,vec3 point,float cutaway,float time){
 float d=distance(origin,point),base=worldFog(d,cutaway);
 float density=.62*worldMistDensity(mix(origin,point,.55),time)+.38*worldMistDensity(mix(origin,point,.83),time);
 float extra=.17*smoothstep(155.,590.,d)*density*(1.-smoothstep(.08,.94,cutaway));
 return base+(1.-base)*extra;
}`;
// The graphics creatures and world decals already submit coloured vertices.
// Blend their authored colours directly into the same scattering colour;
// keep alpha as the independent streaming/occlusion channel.
export function applyVolumeGraphicsFog(view,amount){
 if(!view)return;view.volumeFog=amount;if(view.volumeFogBound)return;view.volumeFogBound=true;
 const fill=view.fillStyle,line=view.lineStyle;
 if(fill)view.fillStyle=function(color=0xffffff,alpha=1){return fill.call(this,volumeFogColor(color,this.volumeFog),alpha);};
 if(line)view.lineStyle=function(width=1,color=0xffffff,alpha=1){return line.call(this,width,volumeFogColor(color,this.volumeFog),alpha);};
}
