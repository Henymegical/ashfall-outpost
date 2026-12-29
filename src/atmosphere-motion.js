// A layer's phase is calculated from the actual projected camera centre.
// A zoom change preserves the sample at the centre, instead of sliding the texture.
export const wrapPhase=(value,period)=>((value%period)+period)%period;
export function atmosphereTransform(cx,cy,w,h,zoom,time,layer){
  const k=Math.pow(zoom,layer.zoomPower);
  const x=cx*layer.parallax-time*layer.vx;
  const y=cy*layer.parallax-time*layer.vy;
  return {k,x,y,scaleX:layer.scale[0]*k,scaleY:layer.scale[1]*k,
    phaseX:(x-w/(2*k))/layer.scale[0],phaseY:(y-h/(2*k))/layer.scale[1]};
}