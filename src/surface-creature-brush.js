export const INK=0x20202b;
export function outline(g,p,color,width=1.6){g.fillStyle(color).fillPoints(p,true);g.lineStyle(width,INK).strokePoints(p,true);}
export const stroke=(g,a,b,color,width=1.6)=>g.lineStyle(width,color).lineBetween(a.x,a.y,b.x,b.y);
export function hull(g,p,u,v,z,w,h,color,light,side){
  const shape=[p(u-w*.5,v,z),p(u-w*.25,v-h*.5,z+2),p(u+w*.32,v-h*.45,z+2),p(u+w*.5,v,z),p(u+w*.28,v+h*.45,z),p(u-w*.28,v+h*.45,z)];
  outline(g,shape,color);g.fillStyle(side).fillPoints([shape[0],shape[5],shape[4],shape[3],p(u,v,z+3)],true);
  g.fillStyle(light).fillPoints([shape[0],shape[1],shape[2],p(u,v,z+4)],true);
}
