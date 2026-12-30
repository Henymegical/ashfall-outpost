// Occupied actor pixels, not a single touching pixel, decide whether a
// natural or constructed foreground prop needs to become translucent.
export function sampledActorCoverage(spans,covered,step=1.5){
 let total=0,hits=0;
 for(const [l,t,r,b] of spans??[[-8,-31,8,0]])for(let y=t;y<b;y+=step)for(let x=l;x<r;x+=step){total++;if(covered(x,y))hits++;}
 return total?hits/total:0;
}
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
export const surfaceOcclusionTarget=coverage=>1-.5*smooth((coverage-.10)/.24);
export function easeSurfaceOpacity(current,target,delta){
 if(!(delta>0)||Math.abs(current-target)<.004)return target;
 return current+(target-current)*(1-Math.exp(-Math.min(delta,80)/(target<current?62:95)));
}
