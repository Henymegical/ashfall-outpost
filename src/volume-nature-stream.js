// Reserve a fully generated band outside the widest zoom, with a second
// guard band for moving/rotating camera and asynchronous worker latency.
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
export const VOLUME_NATURE_MIN_RADIUS=2450,VOLUME_NATURE_MAX_RADIUS=3400;
export function volumeNatureRange(width,height){
 const aspect=Math.max(1,Math.min(3.5,(width||1280)/(height||720))),halfHeight=1150*Math.tan(55*Math.PI/360);
 const diagonal=Math.hypot(halfHeight*aspect,halfHeight/Math.sin(Math.PI/4));
 const preload=Math.min(VOLUME_NATURE_MAX_RADIUS,Math.max(VOLUME_NATURE_MIN_RADIUS,Math.ceil((diagonal*1.22+850)/100)*100));
 return {preload,fadeStart:preload-760,fadeEnd:preload-350,prepare:preload-150};
}
export function volumeNatureRadius(width,height){return volumeNatureRange(width,height).preload;}
export function volumeHorizonFade(facing){return smooth((facing+20)/100);}
export function volumeDistanceFade(distance,start,end){return 1-smooth((distance-start)/Math.max(1,end-start));}
export function volumeNatureOpacity(age,distance,range=null){
 const birthDuration=180+300*smooth((distance-120)/380);return smooth(age/birthDuration)*(range?volumeDistanceFade(distance,range.fadeStart,range.fadeEnd):1);
}
export function volumeEaseVisibility(current,target,dt){return current+(target-current)*(1-Math.exp(-Math.max(0,dt)/115));}

// The same eased cross-section controls every surface presentation layer.
export const volumeSurfaceFade=cut=>1-smooth((cut-.08)/.86);
