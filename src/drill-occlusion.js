// The shaft is at world x=0, between two separated X-side runners.
// Positive screen depth on the X axis means the right runner is nearer.
export const drillForegroundSide=yaw=>Math.sin(yaw*Math.PI/180)>0?1:-1;
export function mergeRows(rows){
 const out=new Map();
 for(const [y,spans] of rows){
   const merged=[];for(const [a,b] of spans.slice().sort((x,y)=>x[0]-y[0])){
     const last=merged.at(-1);if(last&&a<=last[1])last[1]=Math.max(last[1],b);else merged.push([a,b]);
   }out.set(y,merged);
 }return out;
}
export function uncoveredSpans(left,right,blockers){
 const out=[];let x=left;
 for(const [a,b] of blockers??[]){if(b<=x)continue;if(a>=right)break;if(a>x)out.push([x,Math.min(a,right)]);x=Math.max(x,b);if(x>=right)break;}
 if(x<right)out.push([x,right]);return out;
}
// Clip animation scanlines against the exact opaque foreground artwork.
export function withDrillMask(brush,rows,paint){
 const original=brush.span;
 brush.span=function(x,y,w,h=1){
   if(w<=0)return;
   for(let row=y;row<y+h;row++){
     for(const [a,b] of uncoveredSpans(x,x+w,rows.get(row)))original.call(this,a,row,b-a,1);
   }
 };
 try{return paint();}finally{brush.span=original;}
}
