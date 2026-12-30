// Tall natural landmarks are coherent pixel billboards. Their footprint is
// the existing physical prop, so art never changes collision, resource ID or
// save geometry. No per-angle mesh, no detached glow.
const pt=(x,y)=>({x,y}),INK=0x171c27;
const poly=(g,color,points,outline=false,alpha=1)=>{g.fillStyle(color,alpha).fillPoints(points,true);if(outline)g.lineStyle(1.6,INK,.94).strokePoints(points,true);};
const line=(g,color,width,a,b,alpha=1)=>g.lineStyle(width,color,alpha).lineBetween(a.x,a.y,b.x,b.y);
const path=(g,color,width,points,alpha=1)=>g.lineStyle(width,color,alpha).strokePoints(points,false);
const ellipse=(g,color,x,y,w,h,alpha=1)=>g.fillStyle(color,alpha).fillEllipse(x,y,w,h);
export const landmarkStyle=style=>typeof style==='string'&&style.startsWith('landmark-');
export function landmarkArtHeight(style,w){return landmarkStyle(style)?Math.ceil(w*(style==='landmark-quartz'?1.29:1.16)+12):null;}
function shadow(g,w,h){
 ellipse(g,0x151925,1,3,w*.92,h*.42,.29);
 ellipse(g,0x101621,0,1,w*.70,h*.30,.23);
}
function fragments(g,w,r){
 for(let i=0;i<8;i++){
  const x=(r()-.5)*w*.86,y=4+r()*w*.10,s=2+r()*w*.065;
  poly(g,0x3e3542,[pt(x-s,y),pt(x-s*.45,y-s*.65),pt(x+s*.3,y-s*.54),pt(x+s,y),pt(x+s*.23,y+s*.36)],true);
  line(g,0x988078,1,pt(x-s*.43,y-s*.61),pt(x+s*.28,y-s*.50),.6);
 }
}
function column(g,x,y,w,z,r,palette){
 const s=w/2,lean=(r()-.5)*w*.21,a=pt(x-s,y),b=pt(x-s*.86+lean,y-z*.86),
  c=pt(x-s*.42+lean,y-z),d=pt(x+s*.34+lean,y-z*.94),e=pt(x+s*.74+lean,y-z*.83),
  f=pt(x+s,y-1),m=pt(x+s*.08,y+3),cap=pt(x+s*.02+lean,y-z*.87);
 poly(g,palette[3],[a,b,c,d,e,f,m],true);
 poly(g,palette[0],[a,b,c,cap,m],false);
 poly(g,palette[1],[cap,d,e,f,m],false);
 poly(g,palette[2],[b,c,d,e,cap],false);
 line(g,palette[4],1.3,b,c,.87);line(g,palette[4],1.1,c,cap,.66);
 const bands=3+Math.floor(r()*3);
 for(let i=1;i<=bands;i++){
  const q=(i/(bands+1))*.84+.06,yy=y-z*q,xx=x+lean*q;
  const u=pt(xx-s*(1-q*.14),yy+2),v=pt(xx-s*.18,yy+r()*3-1),p=pt(xx+s*.18,yy+1),t=pt(xx+s*.8,yy+4);
  path(g,palette[3],2,[u,v,p,t],.88);
  line(g,palette[4],1,pt(u.x+1,u.y-1),pt(v.x-2,v.y-1),.47);
 }
 for(let i=0;i<4;i++){
  const q=.2+r()*.65,xx=x+lean*q-s*(.47+r()*.31),yy=y-z*q;
  line(g,palette[2],1.1,pt(xx,yy),pt(xx+r()*3,yy-3-r()*6),.61);
 }
}
function basalt(g,w,h,r){
 shadow(g,w,h);
 const palette=[0x6e5967,0x423e4c,0x9d827d,0x2d2937,0xba9b90];
 const pieces=[{x:-w*.25,y:-h*.09,w:w*.31,z:w*(.60+r()*.14)},
  {x:w*.04,y:-h*.12,w:w*.35,z:w*(.94+r()*.13)},
  {x:w*.30,y:0,w:w*.27,z:w*(.48+r()*.21)},
  {x:-w*.36,y:h*.12,w:w*.18,z:w*.38},{x:w*.05,y:h*.15,w:w*.30,z:w*(.30+r()*.14)}];
 for(const p of pieces.sort((a,b)=>a.y-b.y))column(g,p.x,p.y,p.w,p.z,r,palette);
 fragments(g,w,r);
}
function quartz(g,w,h,r){
 shadow(g,w,h);
 const cool=r()<.5,p=cool?[0x7197a5,0x455b77,0x9cc4d0,0xc0e1e0,0x30414d]:[0x8c7fa9,0x584d73,0xb5a6c5,0xe3cbe4,0x493f60];
 const shards=[{x:-w*.31,y:2,s:w*.13,z:w*.57,lean:-w*.10},{x:w*.25,y:-5,s:w*.16,z:w*.75,lean:w*.11},{x:-w*.02,y:-6,s:w*.20,z:w*(1.09+r()*.10),lean:-w*.06},{x:w*.34,y:7,s:w*.11,z:w*.38,lean:w*.10},{x:-w*.13,y:8,s:w*.14,z:w*.42,lean:-w*.11}];
 for(const q of shards.sort((a,b)=>a.y-b.y)){
  const {x,y,s,z,lean}=q,A=pt(x-s,y),B=pt(x- s*.66+lean,y-z*.72),T=pt(x+lean,y-z),C=pt(x+s*.62+lean,y-z*.84),D=pt(x+s,y-1),F=pt(x+s*.12,y+5),G=pt(x-s*.12+lean,y-z*.24);
  poly(g,p[4],[A,B,T,C,D,F],true);
  poly(g,p[0],[A,B,T,G,F],false);poly(g,p[1],[T,C,D,F,G],false);
  poly(g,p[2],[B,T,G,pt(B.x+s*.19,B.y+s*.21)],false);
  line(g,p[3],1.5,T,G,.82);line(g,p[3],1.0,G,F,.50);
  for(let i=0;i<3;i++){const f=.3+r()*.47,x0=x+lean*f-s*.25,y0=y-z*f;path(g,p[4],1.5,[pt(x0-4,y0+1),pt(x0,y0-2),pt(x0+5,y0-1)],.59);}
 }
 fragments(g,w,r);
}
function fan(g,root,mid,tip,sign,w,p,r){
 const side=sign<0?-1:1,edge=pt(mid.x+side*w*.33,mid.y-w*.27),heel=pt(mid.x+side*w*.44,mid.y+w*.06),lower=pt(mid.x+side*w*.15,mid.y+w*.32);
 const cuts=[tip,pt((tip.x+edge.x)*.5+side*w*.045,(tip.y+edge.y)*.5+w*.035),edge,pt(edge.x+side*w*.045,edge.y+w*.105),pt((edge.x+heel.x)*.5-side*w*.040,(edge.y+heel.y)*.5),pt(heel.x+side*w*.02,heel.y-w*.035),heel,pt((heel.x+lower.x)*.5+side*w*.018,(heel.y+lower.y)*.5-w*.04),lower,mid];
 poly(g,p[0],cuts,true);poly(g,p[1],[tip,edge,heel,mid],false);
 poly(g,p[2],[tip,mid,lower],false);
 for(let k=1;k<=5;k++){
  const a=k/6,x=tip.x+(mid.x-tip.x)*a,y=tip.y+(mid.y-tip.y)*a;
  const t=k/6,target=pt(edge.x+(heel.x-edge.x)*t,edge.y+(heel.y-edge.y)*t);
  path(g,p[3],1.05,[pt(x,y),pt((x+target.x)/2,(y+target.y)/2-2),target],.53);
 }
 line(g,p[3],1.2,tip,mid,.82);
 path(g,0x253438,5,[root,mid,tip]);path(g,p[2],2.7,[root,mid,tip]);line(g,p[3],1,mid,tip,.8);
 for(let i=0;i<3;i++){const y=mid.y+(root.y-mid.y)*(.24+i*.20),x=mid.x+(root.x-mid.x)*(.24+i*.20);ellipse(g,p[4],x+side*(4+i),y,3.8,4.8,.80);}
}
function canopy(g,w,h,r,reed){
 shadow(g,w,h);
 const p=reed?[0x3e514d,0x657961,0x8b9b70,0xbcc39a,0xd1bb83]:[0x32484b,0x547b70,0x81a092,0xb6c8a9,0xc6aa8a];
 ellipse(g,0x303c40,0,1,w*.56,h*.28);ellipse(g,0x4f6056,-1,-2,w*.43,h*.19);
 const shift=(r()-.5)*w*.19;
 const branches=[{sign:-1,root:pt(-w*.1,5),mid:pt(-w*(.15+r()*.08),-w*(.37+r()*.16)),tip:pt(-w*(.24+r()*.08)+shift,-w*(.70+r()*.21))},
   {sign:1,root:pt(w*.09,4),mid:pt(w*(.17+r()*.08),-w*(.34+r()*.16)),tip:pt(w*(.29+r()*.08)+shift,-w*(.68+r()*.19))},
   {sign:r()<.5?-1:1,root:pt(0,0),mid:pt(shift,-w*(.47+r()*.10)),tip:pt(shift+(r()-.5)*w*.14,-w*(.92+r()*.15))}];
 for(const b of branches)fan(g,b.root,b.mid,b.tip,b.sign,w*(reed?.74:1),p,r);
 for(const sign of [-1,1]){
  const root=pt(sign*w*.09,4),joint=pt(sign*w*.24,-w*.15),tip=pt(sign*w*.40,-w*.29);
  path(g,INK,4.2,[root,joint,tip]);path(g,p[2],2.3,[root,joint,tip]);
  poly(g,p[0],[joint,pt(tip.x+sign*w*.13,tip.y-5),pt(tip.x+sign*w*.04,tip.y+6),tip],true);
  ellipse(g,p[4],tip.x,tip.y-1,w*.08,w*.12,.85);
 }
}
export function paintRemoteLandmark(g,w,h,r,style){
 if(style==='landmark-quartz')quartz(g,w,h,r);
 else if(style==='landmark-canopy'||style==='landmark-reed')canopy(g,w,h,r,style==='landmark-reed');
 else basalt(g,w,h,r);
}
