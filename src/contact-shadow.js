// Contact shading belongs to the actual visible foot, not the broad cell.
export function stoneContactShadow(x,y,r){
 const cx=x,cy=y+r*.27,dx=Math.min(1.2,r*.16);
 return [
   {x:cx+dx,y:cy+.6,w:r*2.15,h:r*1.05,alpha:.16},
   {x:cx+dx*.5,y:cy+.35,w:r*1.75,h:r*.79,alpha:.25},
   {x:cx,y:cy,w:r*1.25,h:r*.48,alpha:.30},
 ];
}
// Keep a little directional soft shadow, but never let it exceed the foot.
export function anchoredShadowOffset(x,y,w,h){
 const limit=Math.max(0,Math.min(w*.18,h*.26,12)),len=Math.hypot(x,y);
 const scale=len>limit&&len>0?limit/len:1;return {x:x*scale,y:y*scale};
}

// The tiny shelf mushrooms have 3.2-unit stems; cap size only subtly affects
// the rooted shadow. No colony-wide ellipse detached from a stem.
export function stemContactShadow(x,y,capWidth){
 const w=4.4+Math.max(0,Math.min(11,capWidth))*.20;
 return [{x,y:y+.7,w,h:3.3,alpha:.22},{x,y:y+.4,w:w*.66,h:2.0,alpha:.37}];
}
