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
export const volumeFogAt=(state,point)=>volumeFogAmount(vlength(vsub(point,state.actor.position)),state.camera.cutaway??0,state.camera.fog!==false);
export function volumeFogColor(color,fog){if(!(fog>0))return color;const a=1-fog,r=Math.round((color>>16&255)*a+channels[0]*fog),g=Math.round((color>>8&255)*a+channels[1]*fog),b=Math.round((color&255)*a+channels[2]*fog);return (r<<16)|(g<<8)|b;}
export const volumeFogGLSL=()=>`float worldFog(float distance, float cutaway){return (1.-exp(-pow(max(0.,(distance-${VOLUME_FOG_START}.0)/${VOLUME_FOG_LENGTH}.0),${VOLUME_FOG_EXPONENT})))*(1.-smoothstep(.08,.94,cutaway));}`;
// The graphics creatures and world decals already submit coloured vertices.
// Blend their authored colours directly into the same scattering colour;
// keep alpha as the independent streaming/occlusion channel.
export function applyVolumeGraphicsFog(view,amount){
 if(!view)return;view.volumeFog=amount;if(view.volumeFogBound)return;view.volumeFogBound=true;
 const fill=view.fillStyle,line=view.lineStyle;
 if(fill)view.fillStyle=function(color=0xffffff,alpha=1){return fill.call(this,volumeFogColor(color,this.volumeFog),alpha);};
 if(line)view.lineStyle=function(width=1,color=0xffffff,alpha=1){return line.call(this,width,volumeFogColor(color,this.volumeFog),alpha);};
}
