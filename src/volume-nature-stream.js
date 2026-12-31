// Preload against the widest *allowed* zoom, not the current camera scale.
// A generous guard covers the camera lead, worker latency and chart seams.
export const VOLUME_NATURE_MIN_RADIUS=1850,VOLUME_NATURE_MAX_RADIUS=2800;
export function volumeNatureRadius(width,height){
 const aspect=Math.max(1,Math.min(3.5,(width||1280)/(height||720))),halfHeight=1150*Math.tan(55*Math.PI/360);
 const diagonal=Math.hypot(halfHeight*aspect,halfHeight/Math.sin(Math.PI/4));
 return Math.min(VOLUME_NATURE_MAX_RADIUS,Math.max(VOLUME_NATURE_MIN_RADIUS,Math.ceil((diagonal*1.22+320)/100)*100));
}
export function volumeNatureOpacity(age, distance){
 if(distance<120)return 1;const t=Math.max(0,Math.min(1,age/280));return t*t*(3-2*t);
}
