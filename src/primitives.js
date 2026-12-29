import { directions, outputs, items, outputCell } from './factory.js';
import { PixelBrush, pixelImage } from './pixel-brush.js';
import Phaser from 'phaser';
import { footprint, project } from './projection.js';

const C = {
  ink: 0x171421, shadow: 0x171528, dark: 0x362c43, side: 0x654758,
  metal: 0xa3696d, light: 0xd69882, edge: 0xffcf9e, steel: 0x797581,
  pale: 0xd9bfae, amber: 0xffb66e, lamp: 0xffe6a3, teal: 0x80e0cd,
};

const point = (x, y, z = 0) => {
  const p = project(x, y);
  return { x: p.x, y: p.y - z };
};
const xy = (x, y) => ({ x, y });
const poly = (g, color, pts, outline = false, alpha = 1) => {
  g.fillStyle(color, alpha).fillPoints(pts, true);
  if (outline) g.lineStyle(1.3, C.ink, 0.94).strokePoints(pts, true);
};
const path = (g, color, width, pts, alpha = 1) =>
  g.lineStyle(width, color, alpha).strokePoints(pts, false);
const line = (g, color, width, a, b, alpha = 1) =>
  g.lineStyle(width, color, alpha).lineBetween(a.x, a.y, b.x, b.y);
function ellipse(g, x, y, w, h, color, outline = false, alpha = 1) {
  g.fillStyle(color, alpha).fillEllipse(x, y, w, h);
  if (outline) g.lineStyle(1.3, C.ink).strokeEllipse(x, y, w, h);
}
function box(g, x, y, w, h, z, height, palette = [C.metal,C.side,C.dark]) {
  const b = [point(x,y,z),point(x+w,y,z),point(x+w,y+h,z),point(x,y+h,z)];
  const t = [point(x,y,z+height),point(x+w,y,z+height),point(x+w,y+h,z+height),point(x,y+h,z+height)];
  poly(g,palette[2],[b[0],t[0],t[3],b[3]],true);
  poly(g,palette[1],[b[3],t[3],t[2],b[2]],true);
  poly(g,palette[0],t,true);
  path(g,C.edge,1,[t[1],t[0],t[3]],0.55);
  return t;
}
// Panels are laid on the visible front face, not on screen-aligned rectangles.
function panel(g,x,y,w,z,h,color,outline=true) {
  poly(g,color,[point(x,y,z),point(x+w,y,z),point(x+w,y,z+h),point(x,y,z+h)],outline);
}
function bolt(g,x,y,z) {
  const p=point(x,y,z);
  ellipse(g,p.x,p.y,3.8,3.2,C.ink);
  ellipse(g,p.x-.45,p.y-.6,1.8,1.6,C.light);
}
function post(g,x,y,z,h,r=3,color=C.steel) {
  const p=point(x,y,z);
  g.fillStyle(C.ink).fillRect(p.x-r-1,p.y-h,r*2+2,h);
  g.fillStyle(color).fillRect(p.x-r,p.y-h,r*2,h);
  g.fillStyle(C.light,.7).fillRect(p.x-r,p.y-h,Math.max(1,r*.55),h);
  ellipse(g,p.x,p.y-h,r*2,r*1.35,color,true);
}
function shadow(g,w,h,extra=0) {
  ellipse(g,6+extra,5+extra*.25,w*1.12,h*.75,C.shadow,false,.55);
  ellipse(g,1,1,w*.88,h*.62,0x211a26,false,.48);
}
function rnd(seed) {
  let n=seed>>>0;
  return ()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
}
const pick=(rng,arr)=>arr[Math.floor(rng()*arr.length)];

export function ground(scene,width,height,indoors=false) {

  const corners=footprint(0,0,width,height);
  pixelImage(scene,'terrain-'+indoors,0,0,0,corners[1].y-2,corners[2].x+2,corners[3].y+2,
    g=>paintGround(g,width,height,indoors)).setDepth(-3);
}

function paintGround(g,width,height,indoors) {
  const random=rnd(indoors?1901:5617);
  poly(g,indoors?0x35313c:0x382d41,footprint(0,0,width,height));
  if (indoors) {
    for(let x=0;x<width;x+=80) for(let y=0;y<height;y+=80) {
      const w=Math.min(80,width-x), h=Math.min(80,height-y);
      poly(g,pick(random,[0x393540,0x403943,0x37333e,0x3d3641]),footprint(x+1,y+1,w-2,h-2));
      path(g,0x62545e,1,[point(x+2,y+h-2),point(x+2,y+2),point(x+w-2,y+2)],.5);
      if(random()<.18) {
        for(let i=8;i<56;i+=9) line(g,0x27232c,2,point(x+i,y+22),point(x+i,y+56));
      }
    }
    return;
  }
  // Pools of ash, scattered chips and small tufts leave open space between landmarks.
  for(let i=0;i<320;i++){
    const p=point(80+random()*(width-160),80+random()*(height-160));
    const radius=18+random()*54;
    const color=pick(random,[0x403145,0x332a3e,0x3e3044]);
    for(let j=0;j<4;j++){
      ellipse(g,p.x+(random()-.5)*radius,p.y+(random()-.5)*radius*.45,
        radius*(.5+random()),radius*(.12+random()*.23),color);
    }
  }
  for(let i=0;i<1450;i++){
    const p=point(16+random()*(width-32),16+random()*(height-32));
    const color=pick(random,[0x584054,0x2a2336,0x47374d]);
    for(let j=0;j<3;j++){
      const x=p.x+random()*14,y=p.y+random()*7;
      g.fillStyle(color).fillRect(x,y,2+random()*4,2);
      if(j===0 && random()<.24) g.fillStyle(0x795061).fillRect(x,y-2,2,2);
    }
  }
  for(let i=0;i<185;i++){
    const p=point(20+random()*(width-40),20+random()*(height-40));
    for(let j=-1;j<2;j++){
      const x=p.x+j*3,y=p.y-Math.round(random()*3)*2;
      line(g,0x271f33,2,xy(p.x+j*2,p.y),xy(x+j*2,y-3));
      g.fillStyle(0x895064).fillRect(x+j*2,y-4,2,2);
    }
  }
}

function ore(g,w,h,r) {
  const outline=[];
  for(let i=0;i<20;i++){
    const a=i/20*Math.PI*2,s=.86+r()*.14;
    const cx=Math.cos(a),cy=Math.sin(a);
    outline.push(point(Math.sign(cx)*Math.pow(Math.abs(cx),.65)*w*.5*s,Math.sign(cy)*Math.pow(Math.abs(cy),.65)*h*.5*s));
  }
  poly(g,0x443446,outline);
  for(let i=0;i<24;i++){
    const a=r()*Math.PI*2, rr=Math.sqrt(r())*.78;
    const x=Math.cos(a)*w*.5*rr,y=Math.sin(a)*h*.5*rr;
    const p=point(x,y),s=5+r()*13;
    poly(g,pick(r,[0x554053,0x48384d,0x302a40,0x654957]),[
      xy(p.x-s,p.y),xy(p.x-s*.4,p.y-s*.55),xy(p.x+s*.65,p.y-s*.4),
      xy(p.x+s,p.y+s*.15),xy(p.x+s*.2,p.y+s*.53)],false,.9);
  }
  for(let i=0;i<4;i++){
    const cx=(i%2-.5)*w*.48, cy=(Math.floor(i/2)-.5)*h*.48;
    const seam=Array.from({length:7},(_,j)=>point(cx+(j-3)*8,cy+r()*12-6));
    path(g,0x29303c,3,seam);
    path(g,0x688887,1,seam,.65);
    for(let j=0;j<12;j++){
      const p=point(cx+r()*48-24,cy+r()*40-20), a=2+r()*4;
      ellipse(g,p.x,p.y,a*2,a,0x292635);
      ellipse(g,p.x-1,p.y-1,a*1.6,a*.8,pick(r,[0x596068,0x686273,0x467374]));
      line(g,j%3?0x88a59a:0xb4e3ca,1,xy(p.x-a*.6,p.y-2),xy(p.x,p.y-3));
    }
  }
}

function chassis(g,w,h) {
  shadow(g,(w+h)*.67,(w+h)*.38);
  box(g,-w*.44,-h*.43,w*.88,h*.86,0,6,[0x725964,0x42343e,0x332935]);
  for(const x of [-w*.39,w*.27]) for(const y of [-h*.37,h*.25])
    box(g,x,y,w*.12,h*.12,5,7,[0x9a7778,0x644953,0x473641]);
}
function relay(g,w,h) {
  chassis(g,w,h);
  const x=-w*.35,y=-h*.27,a=w*.7,b=h*.55;
  box(g,x,y,a,b,6,36);
  box(g,x-2,y-2,a+4,b+4,42,6,[C.light,C.side,C.dark]);
  box(g,x+5,y+5,a-10,b-10,48,4,[0x7d5965,0x604653,0x4d3948]);
  // Recessed maintenance hatch, oxide stripe and compressor slats.
  panel(g,x,y+b,a,27,8,0x9e4c52,false);
  for(let i=0;i<4;i++) {
    line(g,C.ink,3,point(x,y+8,15+i*5),point(x,y+27,15+i*5));
  }
  for(const u of [-31,24]){
    box(g,u,-24,7,48,52,2,[0xb58078,0x624456,C.dark]);
  }
  panel(g,-19,y+b+.2,38,7,30,C.dark);
  panel(g,-15,y+b+.5,30,9,24,0x72515d);
  panel(g,-12,y+b+.7,24,31,5,0x402d37);
  panel(g,-13,y+b+1,26,10,5,0x412f43,false);
  panel(g,-1,y+b+1,2,14,15,C.ink,false);
  for(const dx of [-28,32]) {
    panel(g,dx,y+b+.5,8,7,31,0xa27b7b);
    bolt(g,dx+4,y+b+1,32);
  }
  for(let i=0;i<4;i++) panel(g,x+.8,y+b+.6,10,12+i*5,2,0x2a2530,false);
  box(g,-w*.46,-h*.04,w*.17,h*.27,6,18,[0x80626b,0x51404d,0x392c39]);
  box(g,w*.27,h*.08,w*.18,h*.23,6,19,[0x8e5153,0x683c48,0x472d3a]);
  post(g,-w*.23,h*.05,52,30,3.5,0x9e7976);
  post(g,-w*.23,h*.05,82,12,1.7,C.steel);
  const p=point(w*.1,-h*.08,52);
  ellipse(g,p.x,p.y,32,14,C.dark,true);
  post(g,w*.1,-h*.08,52,19,4);
  const d=point(w*.1,-h*.08,72);
  poly(g,C.side,[xy(d.x-20,d.y-5),xy(d.x+10,d.y-15),xy(d.x+19,d.y-6),xy(d.x+3,d.y+9)],true);
  ellipse(g,d.x-1,d.y-5,34,19,0xdb9f89,true);
  ellipse(g,d.x-3,d.y-7,25,12,0x865567);
  line(g,C.edge,1.4,xy(d.x-14,d.y-9),xy(d.x+6,d.y-13));
  line(g,C.ink,3,xy(d.x,d.y-5),xy(d.x+8,d.y-19));
  ellipse(g,d.x+8,d.y-19,5,5,C.light,true);
}
function machine(g,w,h) {
  chassis(g,w,h);
  box(g,-23,-22,46,43,6,19,[0xad765e,0x81504b,C.dark]);
  box(g,-23,-20,32,36,25,5,[0x8a7074,0x614658,C.dark]);
  for(const x of [13,21]){
    post(g,x,-12,24,21,3);
    post(g,x,-12,43,4,4,C.dark);
  }
  for(let i=0;i<4;i++) panel(g,-19+i*6,22,3,10,10,C.ink,false);
  panel(g,8,22,12,10,10,C.dark);
  path(g,C.ink,6,[point(-24,-14,19),point(-28,-14,19),point(-28,12,19),point(-24,12,9)]);
  path(g,0xb47c66,3,[point(-24,-14,19),point(-28,-14,19),point(-28,12,19),point(-24,12,9)]);
  const p=point(-7,-2,31);
  ellipse(g,p.x,p.y,29,20,C.ink,true);
  ellipse(g,p.x,p.y,23,15,0x453747);
}
function furnace(g,w,h){
  chassis(g,w,h);
  box(g,-23,-23,46,46,5,26,[0x916267,0x764750,0x423243]);
  box(g,-25,-25,50,50,30,5,[0xb58071,0x68434c,C.dark]);
  for(const x of [-21,15]) panel(g,x,24,6,6,24,0x97706b);
  panel(g,-13,24,26,8,17,C.ink);
  for(let i=0;i<3;i++) panel(g,-10,25,20,10+i*5,2,0x754443,false);
  post(g,10,-10,35,23,8,0x644755);
  post(g,10,-10,52,6,10,0x98675d);
  const p=point(10,-10,59);
  ellipse(g,p.x,p.y,14,8,C.ink);
  for(let j=0;j<4;j++) line(g,C.ink,3,point(-18,-12+j*7,36),point(-5,-12+j*7,36));
}
function crate(g,w,h){
  chassis(g,w,h);
  const a=w*.39,b=h*.39;
  box(g,-a,-b,a*2,b*2,5,21,[0x80908c,0x506365,0x33404d]);
  box(g,-a-1,-b-1,a*2+2,b*2+2,26,4,[0x9ca49a,0x657578,0x525569]);
  for(const x of [-a*.65,a*.4]){
    box(g,x,-b-1,4,b*2+2,30,2,[0x544658,C.dark,C.ink]);
    panel(g,x,b+1,4,6,23,C.dark);
    panel(g,x,b+2,4,18,6,0xc89068);
  }
  panel(g,-5,b+2,10,12,8,C.ink);
  line(g,0x536064,2,point(-6,0,32),point(6,0,32));
}
function belt(g){
  box(g,-16,-16,32,32,0,3,[0x443c4a,0x292435,C.ink]);
}
function transport(g,p,t){
  const [dx,dy]=directions[p.dir];
  const at=(u,v,z)=>point(dx*u-dy*v,dy*u+dx*v,z);
  if(p.kind==='belt'){
    const [ix,iy]=directions[p.inDir??p.dir];
    const start=point(-ix*16,-iy*16,5), middle=point(0,0,5), end=at(16,0,5);
    path(g,C.ink,19,[start,middle,end]);
    path(g,0x62545c,15,[start,middle,end]);
    for(let i=0;i<8;i++){
      const u=(i*4+(p.powered?t%4:0))-16;
      const a=u<0?point(ix*u,iy*u,6):at(u,0,6);
      const n=u<0?point(-iy*5,ix*5):point(-dy*5,dx*5);
      line(g,0x9a8181,1.8,xy(a.x-n.x,a.y-n.y),xy(a.x+n.x,a.y+n.y));
    }
    if(p.metal||p.ore){
      const u=-14+28*p.elapsed/900;
      const a=u<0?point(ix*u,iy*u,8):at(u,0,8);
      ellipse(g,a.x,a.y,9,6,p.metal?0xe5a16f:0x79a89d,true);
      ellipse(g,a.x-1,a.y-1,4,2,0xe6d6b3);
    }
    path(g,C.ink,4,[at(3,-5,7),at(10,0,7),at(3,5,7)]);
    path(g,p.powered?0xffc483:0x94818a,1.7,[at(3,-5,7),at(10,0,7),at(3,5,7)]);
  }else{
    const out=outputCell(p);
    const x=out.x+(dx<0?32:dx>0?0:16)-p.x-p.w/2;
    const y=out.y+(dy<0?32:dy>0?0:16)-p.y-p.h/2;
    const atPort=(u,v)=>point(x+dx*u-dy*v,y+dy*u+dx*v,5);
    const arrow=[atPort(-9,-5),atPort(-2,0),atPort(-9,5)];
    path(g,C.ink,5,arrow);
    path(g,p.powered?0xffc483:0x94818a,2,arrow);
  }
}
function drill(g,w,h) {
  chassis(g,w,h);
  for(const x of [-w*.43,w*.29]) {
    box(g,x,-h*.39,w*.14,h*.78,3,11,[0x63505c,0x43333f,0x2d2731]);
    for(let i=0;i<5;i++) box(g,x-1,-h*.38+i*h*.15,w*.16,3,14,2,[0x9a7479,0x553e4b,0x44333e]);
  }
  box(g,-w*.29,-h*.33,w*.56,h*.45,8,24);
  box(g,-w*.23,-h*.27,w*.44,h*.29,32,5,[C.steel,0x544652,0x40333f]);
  for(let i=0;i<4;i++) {
    const xx=-w*.18+i*w*.1;
    line(g,C.ink,2.4,point(xx,-h*.23,38),point(xx,-h*.05,38));
  }
  // Twin rails and a central exposed auger over the mineral patch.
  for(const x of [-w*.25,w*.22]){
    post(g,x,h*.21,8,45,3.8,C.steel);
    box(g,x-5,h*.14,10,10,48,5,[C.light,C.side,C.dark]);
  }
  box(g,-w*.28,h*.10,w*.55,h*.23,47,10,[0x9c7275,0x6a4652,0x4b3544]);
  bolt(g,-w*.21,h*.34,55);
  bolt(g,w*.20,h*.34,55);
}
function auger(g,h,phase) {
  const p=point(0,h*.22,46), q=point(0,h*.22,5);
  line(g,C.ink,9,p,q);
  line(g,C.steel,6,p,q);
  for(let i=0;i<5;i++) {
    const cy=p.y+2+i*6+phase*2, rr=7-i*.6;
    line(g,C.ink,5,xy(p.x-rr,cy-2),xy(p.x+rr,cy+2));
    line(g,0xe0b7a0,2,xy(p.x-rr,cy-2),xy(p.x+rr,cy+2));
  }
  poly(g,C.steel,[xy(q.x-4,q.y-8),xy(q.x+4,q.y-8),xy(q.x,q.y+2)],true);
}
function turret(g,w,h) {
  chassis(g,w,h);
  for(const [x,y] of [[-w*.28,h*.24],[w*.28,h*.24],[0,-h*.32]]) {
    line(g,C.ink,10,point(x,y,5),point(0,0,18));
    line(g,C.steel,5,point(x,y,6),point(0,0,18));
    box(g,x-5,y-5,10,10,4,4);
  }
  const p=point(0,0,12);
  ellipse(g,p.x,p.y,30,17,C.dark,true);
  ellipse(g,p.x,p.y-5,26,15,C.metal,true);
}
function ruin(g,w,h) {
  shadow(g,(w+h)*.73,(w+h)*.38);
  const x=-w*.46,y=-h*.43,a=w*.92,b=h*.85;
  box(g,x,y,a,b,0,10,[0x71606a,0x483b49,0x3a303c]);
  box(g,x+8,y+7,a-16,b-12,10,48,[0x7a606b,0x59434f,0x483543]);
  box(g,x+13,y+12,a-26,b-22,58,8,[0x9a7880,0x65505a,0x4b3b48]);
  const fy=y+b-4;
  panel(g,-w*.21,fy,w*.42,9,43,0x2c2831);
  panel(g,-w*.18,fy+.5,w*.36,11,38,0x4d3e48);
  for(let i=0;i<7;i++) panel(g,-w*.17,fy+1,w*.34,13+i*5,2,0x302a34,false);
  for(const xx of [-w*.24,w*.19]) panel(g,xx,fy+1,w*.05,9,46,0x98767b);
  panel(g,-w*.055,fy+1,w*.11,50,5,0xe9a46e);
  for(const xx of [-w*.40,w*.29,w*.29+w*.55,w*.36]) {
    panel(g,xx,fy+.5,w*.055,17,25,0x342b36);
    for(let z=20;z<40;z+=5) panel(g,xx+2,fy+1,w*.055-4,z,1.5,0x8b7075,false);
  }
  for(let i=0;i<5;i++) {
    const xx=x+28+i*(a-56)/5;
    line(g,0x523e4b,1.5,point(xx,y+16,66),point(xx,y+b-16,66));
  }
  box(g,x+19,y+18,36,32,66,8,[C.steel,C.side,C.dark]);
  post(g,w*.28,-h*.22,66,24,3,C.steel);
  const antenna=point(w*.28,-h*.22,90);
  ellipse(g,antenna.x,antenna.y,25,13,0x9a7a7e,true);
  const stepY=fy+2;
  for(let i=0;i<3;i++) box(g,-w*.2,stepY+i*7,w*.4,7,0,8-i*2,[0x78616a,0x4f3e4a,0x382c38]);
}
function rock(g,w,h,r,crystal=false) {
  shadow(g,w*1.1,h*.85);
  const n=crystal?5:3;
  for(let i=0;i<n;i++){
    const p=point((r()-.5)*w*.6,(r()-.5)*h*.65);
    const s=w*(.16+r()*.16),z=crystal?(12+r()*21):(6+r()*10);
    const a=xy(p.x-s,p.y-2),b=xy(p.x-s*.4,p.y-z),c=xy(p.x+s*.31,p.y-z*.83),d=xy(p.x+s,p.y-3),e=xy(p.x+s*.26,p.y+s*.34),f=xy(p.x-s*.33,p.y+s*.39);
    if(crystal){
      poly(g,0x5c3249,[a,b,c,d,e,f],true);
      poly(g,0xb75772,[a,b,xy(p.x,p.y-z*.18),f],true);
      poly(g,0x823c5d,[b,c,d,e,xy(p.x,p.y-z*.18)],true);
      line(g,0xe79093,1.2,b,xy(p.x,p.y-z*.18));
    }else{
      poly(g,0x473744,[a,b,c,d,e,f],true);
      poly(g,0x82626d,[a,b,c,xy(p.x,p.y-z*.3)],true);
      poly(g,0x5e4856,[a,xy(p.x,p.y-z*.3),c,d,e,f],true);
      line(g,0xa27e84,1,a,b,.6);
    }
  }
}
function tree(g,w,h,r) {
  shadow(g,w*.88,h*.62);
  const height=w*(.65+r()*.62), lean=(r()-.5)*w*.36;
  const count=3+Math.floor(r()*3);
  for(let i=0;i<count;i++){
    const f=i/(count-1)*2-1;
    const x=lean+f*w*.44, y=-height*(1-.5*Math.abs(f))*(.8+r()*.35);
    const stem=[xy(0,0),xy(f*w*.12,y*.26),xy(x*.9,y*.54),xy(x,y)];
    path(g,C.ink,6,stem);
    path(g,0x87405c,3,stem);
    const side=f<0?-1:1;
    const bud=[xy(x-4,y+6),xy(x-5,y-2),xy(x+side*4,y-8),xy(x+5,y),xy(x+2,y+5)];
    poly(g,0xaf5068,bud,true);
    g.fillStyle(0xf28476).fillRect(x-2,y-3,4,4);
    if(i===1) g.fillStyle(0xffcd86).fillRect(x-2,y-3,2,2);
  }
  for(let j=-1;j<=1;j++){
    const x=j*w*.24;
    poly(g,0x64364e,[xy(0,2),xy(x-4,-3),xy(x+j*5,-10),xy(x+5,-3)],true);
  }
}
const heights = {relay:100,machine:52,crate:36,belt:5,furnace:70,drill:63,turret:34,ruin:99,rock:24,tree:54,crystal:35,deposit:0};
const equipment = new Set(Object.keys(items));
export function createProp(scene,prop) {
  const {x,y,w,h,kind}=prop;
  const center=project(x+w/2,y+h/2),base=footprint(-w/2,-h/2,w,h);
  const top=base.map(p=>xy(p.x,p.y-heights[kind]));
  const seed=Math.round(x*193+y*513);
  const variation=['tree','rock','crystal'].includes(kind)?seed%8:0;
  const margin=base[2].x+18;
  const view=pixelImage(scene,[kind,w,h,variation].join('-'),center.x,center.y,
    -margin,base[1].y-heights[kind]-18,margin,base[3].y+18,g=>{
      const r=rnd(w*431+variation*7919);
      if(kind==='deposit') ore(g,w,h,r);
      else if(kind==='rock'||kind==='crystal') rock(g,w,h,r,kind==='crystal');
      else if(kind==='tree') tree(g,w,h,r);
      else ({relay,machine,drill,turret,ruin,crate,belt,furnace})[kind](g,w,h);
    });
  prop.view=view;
  prop.front=center.y+base[3].y;
  prop.top=center.y-heights[kind];
  prop.halfWidth=base[2].x;
  view.setDepth(kind==='deposit'?-2:kind==='belt'?-1.5:10000+prop.front);
  if(equipment.has(kind)){
    const area=new Phaser.Geom.Polygon([top[0],top[1],top[2],base[2],base[3],base[0]]
      .map(p=>xy(p.x/view.scaleX+view.displayOriginX,p.y/view.scaleY+view.displayOriginY)));
    view.setInteractive(area,Phaser.Geom.Polygon.Contains);
  }
  return view;
}
function lamp(g,p,on,w=11,h=5){
  if(on) ellipse(g,p.x,p.y,w*2.6,h*3.1,C.amber,false,.12);
  g.fillStyle(C.ink).fillRect(p.x-w/2-1,p.y-h/2-1,w+2,h+2);
  g.fillStyle(on?C.amber:0x60404b).fillRect(p.x-w/2,p.y-h/2,w,h);
  if(on) g.fillStyle(C.lamp).fillRect(p.x-w/2+1,p.y-h/2+1,w-2,1.4);
}
function smoke(g,p,t){
  for(let i=0;i<3;i++){
    const v=(t+5*i)%15;
    ellipse(g,p.x+v*.65,p.y-v*1.7,4+v*.6,4+v*.45,0xc6abb0,false,.35-v*.022);
  }
}
function chips(g,p,t){
  for(let i=0;i<5;i++){
    const v=((t+2*i)%9)/9;
    g.fillStyle(i%2?0x95b5a2:0xc38d71,1-v).fillRect(p.x+(i%2?1:-1)*v*(12+i*2),p.y-Math.sin(v*Math.PI)*(5+i*2),3,3);
  }
}
export function paintEquipment(prop,angle=prop.aimAngle||0) {
  const {kind,view}=prop;
  prop.aimAngle=angle;
  const marker=prop.marker??=view.scene.add.graphics().setPosition(view.x,view.y-(kind==='turret'?18:0)).setDepth(view.depth+.1);
  drawMechanism(new PixelBrush(marker.clear()),prop,angle);
}

export function equipmentIcon(scene,p){
  const view=createProp(scene,p);
  const canvas=document.createElement('canvas');
  const size=p.kind==='relay'?190:p.kind==='belt'?48:102;
  canvas.width=canvas.height=96;
  const ctx=canvas.getContext('2d');
  ctx.imageSmoothingEnabled=false;
  ctx.translate(48,p.kind==='belt'?48:67);
  ctx.scale(96/size,96/size);
  ctx.drawImage(view.texture.getSourceImage(),-view.displayOriginX*view.scaleX,
    -view.displayOriginY*view.scaleY,view.displayWidth,view.displayHeight);
  view.destroy();
  if(p.kind==='turret')ctx.translate(0,-18);
  drawMechanism(new PixelBrush({
    fillStyle(color,alpha){ctx.fillStyle='#'+color.toString(16).padStart(6,'0');ctx.globalAlpha=alpha},
    fillRect(x,y,w,h){ctx.fillRect(x,y,w,h)},
  }),{...p,powered:true,ore:p.kind==='furnace'?1:0},-.35);
  return canvas.toDataURL();
}

function drawMechanism(g,prop,angle){
  const {kind,w,h}=prop;
  const t=prop.frame||0, on=prop.powered;
  if(outputs.includes(kind)) transport(g,prop,t);
  if(kind==='relay'){
    const beacon=point(-w*.23,h*.05,94);
    lamp(g,beacon,on && t%14<5,4,4);
    lamp(g,point(0,h*.28+1,33),prop.powered,19,5);
    lamp(g,point(-w*.23,h*.05,78),prop.powered,5,13);
  }else if(kind==='machine'){
    const p=point(-7,-2,31);
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2+(on?t*.32:0);
      line(g,0xaf958a,3,p,xy(p.x+10*Math.cos(a),p.y+6*Math.sin(a)));
    }
    ellipse(g,p.x,p.y,6,4,C.dark,true);
    lamp(g,point(14,22,15),on,7,4);
    if(on) smoke(g,point(18,-12,47),t);
  }else if(kind==='crate'){
    lamp(g,point(0,h*.39+2,17),on,8,4);
    if(on && prop.pulse>0) line(g,C.lamp,2,point(-7,0,34),point(7,0,34));
  }else if(kind==='furnace'){
    const hot=on && prop.ore>0 && prop.metal<8;
    for(let i=0;i<3;i++) panel(g,-10,25,20,10+i*5,2,hot?(i===t%3?0xffdf8b:0xef7848):0x754443,false);
    lamp(g,point(-18,24,25),on,4,4);
    if(hot) smoke(g,point(10,-10,60),t);
  }else if(kind==='drill'){
    const active=on && prop.ore<8;
    auger(g,h,active?t%3:0);
    if(active) chips(g,point(0,h*.22,4),t);
    lamp(g,point(-w*.19,-h*.08,39),on,8,8);
  }else if(kind==='turret'){
    const a=xy(Math.cos(angle),Math.sin(angle)), n=xy(-a.y,a.x);
    const kick=on && prop.nextShot && prop.nextShot-prop.view.scene.time.now>735?3:0;
    const p=(u,v)=>xy(a.x*(u-kick)+n.x*v,a.y*(u-kick)+n.y*v);
    if(kick)ellipse(g,a.x*29,a.y*29,10,8,C.lamp);
    poly(g,0x5d4655,[p(-12,-7),p(10,-7),p(13,6),p(-12,6)],true);
    poly(g,0xad7e7e,[p(-10,-6),p(9,-6),p(9,-2),p(-10,-2)],true);
    line(g,C.ink,8,p(7,0),p(27,0));
    line(g,C.steel,4,p(8,-.4),p(27,-.4));
    poly(g,C.dark,[p(22,-4),p(28,-4),p(28,4),p(22,4)],true);
    lamp(g,p(-8,0),prop.powered,5,4);
  }
}
// Actor components are independent of weapon aim, so later equipment can swap out
// just the weapon painter. Foot anchor and projectile muzzle remain unchanged.
function limb(g,a,b,width,color) {
  line(g,C.ink,width+2.8,a,b);
  line(g,color,width,a,b);
  ellipse(g,a.x,a.y,width,width,color);
  line(g,0xc5948b,1,xy(a.x-1,a.y-1),xy(b.x-1,b.y-1),.6);
}
// Equipment defines grip positions relative to a single local anchor.
const gear={
  carbine:{anchor:-23,grips:[[0,2],[13,1]],paint(g,p){
    poly(g,C.ink,[p(-9,-3),p(14,-4),p(17,-2),p(17,4),p(-9,4)],true);
    poly(g,0x856673,[p(-7,-3),p(14,-3),p(14,1),p(-7,1)],false);
    line(g,C.ink,5,p(15,0),p(22,0));line(g,C.steel,2,p(16,-1),p(22,-1));
    line(g,C.ink,5,p(0,3),p(-2,8));line(g,0x8e696e,3,p(8,3),p(7,7));
    line(g,C.amber,2,p(4,-2),p(8,-2));
  }},
  drill:{anchor:-18,grips:[[-5,4],[7,4]],paint(g,p,time){
    // Compact two-handle mining tool: motor, casing, collar and steel spiral.
    poly(g,C.ink,[p(-11,-6),p(8,-7),p(13,-3),p(13,5),p(-8,7),p(-12,3)],true);
    poly(g,0xc58b62,[p(-9,-5),p(7,-6),p(11,-2),p(8,1),p(-9,1)],true);
    poly(g,0x68505b,[p(-8,1),p(11,-2),p(11,5),p(-7,6)],true);
    line(g,0xdac0a0,2,p(-6,-4),p(2,-4));
    for(let i=0;i<3;i++)line(g,C.ink,2,p(-6+i*3,-1),p(-6+i*3,3));
    line(g,C.ink,6,p(9,0),p(24,0));line(g,C.steel,4,p(10,0),p(23,0));
    for(let i=0;i<4;i++){const u=12+i*3+(time/45)%3;line(g,C.pale,2,p(u,-2),p(u+2,2))}
    poly(g,C.steel,[p(22,-3),p(28,0),p(22,3)],true);
    line(g,C.ink,4,p(-6,3),p(-6,8));line(g,C.ink,4,p(7,3),p(7,8));
    line(g,C.amber,2,p(1,3),p(4,3));
  }}
};
function poseGear(facing,kind,aiming,mining,time,bob){
  const part=gear[kind];if(!part)return null;
  let a=facing,origin=xy(0,part.anchor-bob);
  if(kind==='drill'){
    const enter=Math.min(1,mining*7,(1-mining)*8);
    const angle=Math.atan2(facing.y,facing.x);
    a=xy(Math.cos(angle)*.64, .77+Math.sin(angle)*.19);
    const len=Math.hypot(a.x,a.y);a=xy(a.x/len,a.y/len);
    origin=xy(facing.x*(3+enter*4),-27+enter*7+Math.sin(time/17)*.7);
  }else if(!aiming){
    a=xy(facing.x*.82,facing.y*.82+.32);const n=Math.hypot(a.x,a.y);a=xy(a.x/n,a.y/n);
    origin=xy(facing.x*2,-20-bob);
  }
  const p=(u,v)=>xy(origin.x+a.x*u-a.y*v,origin.y+a.y*u+a.x*v);
  return {part,p,grips:part.grips.map(([u,v])=>p(u,v))};
}
// Each letter is a two-unit square. The helmet and pack turn independently of the stride.
const suit = {
  k:C.ink, d:0x413049, m:0x86576b, r:0xc27268, t:0xe9a183,
  w:0xffe6bc, p:0xd9a594, b:0x9b6b72, a:0xff9a49, y:0xffe38b,
};
const helmet = [
  '....kkkkkk....',
  '..kkwwwwppkk..',
  '.kwwwwwwpppbk.',
  '.kwwwppppppbk.',
  'kwwppkkkkkkkkk',
  'kwppkdaayyyydk',
  'kppbkdaaaayydk',
  'kbmbkddraaaadk',
  '.kbpbkkkkkkkk.',
  '..kbbpppppbk..',
  '...kkkkkkkk...',
];
const back = [
  '....kkkkkk....',
  '..kkwwwwppkk..',
  '.kwwwwwwpppbk.',
  '.kwwwppppppbk.',
  'kwwppppppppbbk',
  'kwpppppppppbbk',
  'kbbpppppppbbbk',
  'kmbbbbbbbbbbmk',
  '.kbkddddddkbk.',
  '..kkbbbbbbkk..',
  '...kkkkkkkk...',
];
function stamp(g,rows,x,y,flip=false) {
  for(const [j,row] of rows.entries()){
    for(let i=0;i<row.length;){
      const c=row[i];
      let end=i+1;
      while(row[end]===c) end++;
      if(c!=='.') g.fillStyle(suit[c]).fillRect(x+2*(flip?row.length-end:i),y+2*j,2*(end-i),2);
      i=end;
    }
  }
}
function explorer(g,facing,{moving=false,time=0,moveFacing=facing,mining=0,equipment='carbine',aiming=false}={}) {
  shadow(g,26,15);
  const gait=moving?Math.sin(time/83):0,bob=moving?Math.abs(gait)*2:0,
    rear=facing.y<-.45,side=facing.x<0,profile=Math.abs(facing.x);
  const shoulderSpan=8-profile*3;
  const walk=[];
  for(const v of [-1,1]){
    const stride=gait*v;
    const foot=xy(v*(6-profile*2)+moveFacing.x*stride*8,moveFacing.y*stride*5-Math.max(0,stride)*3);
    const knee=xy(v*(5-profile*2)+moveFacing.x*stride*5,-8-bob+moveFacing.y*stride*3);
    walk.push({v,foot,knee});
  }
  walk.sort((a,b)=>a.foot.y-b.foot.y);
  for(const {v,foot,knee} of walk){
    limb(g,xy(v*4,-16-bob),knee,7,suit.d);
    limb(g,knee,foot,6,suit.m);
    ellipse(g,knee.x,knee.y,6,5,suit.r,true);
    ellipse(g,foot.x+facing.x*2,foot.y,9,5,0x4b3549,true);
  }
  const held=poseGear(facing,equipment,aiming,mining,time,bob);
  const packX=-8-facing.x*6;
  const pack=['.kkkkkk.','krrrrrmk','kmddddmk','kmaaaamk','kmddddmk','kmaaaamk','kmdmdmdk','.kkkkkk.'];
  function arm(v,grip){
    const sh=xy(v*shoulderSpan,-26-bob);
    const swing=gait*v*6;
    const hand=grip||xy(sh.x+moveFacing.x*swing+v*1.5,-11-bob+moveFacing.y*swing-Math.abs(swing)*.3);
    const elbow=xy(sh.x*.64+hand.x*.36+v*(grip?3:2),sh.y*.5+hand.y*.5+3);
    limb(g,sh,elbow,6,0x8b5967);
    ellipse(g,sh.x,sh.y,8,7,suit.r,true);
    limb(g,elbow,hand,5,0x745264);
    ellipse(g,hand.x,hand.y,5,5,0x443440,true);
  }
  const grips=held?[...held.grips].sort((a,b)=>a.x-b.x):[];
  const far=side?1:-1,near=-far;
  arm(far,held?grips[far===-1?0:1]:null);
  if(!rear)stamp(g,pack,packX,-30-bob);
  stamp(g,['.kkkkkkkk.','ktttrrrrmk','krmmmmmmmk','kmdkkkdddk','kmdrrrdddk','kddddddddk','kkkktmkkkk','.kkkkkkkk.'],-10,-28-bob);
  if(held)held.part.paint(g,held.p,time);
  arm(near,held?grips[near===-1?0:1]:null);
  stamp(g,rear?back:helmet,-14,-46-bob,side);
  if(rear)stamp(g,pack,packX,-28-bob);
  if(held&&equipment==='drill'&&mining>.17&&mining<.9){
    const tip=held.p(28,0);
    chips(g,tip,Math.floor(time/45));
    ellipse(g,tip.x,tip.y+2,10,4,0xc1947b,false,.2);
  }
}
function creature(g,hit,{time=0,direction={x:-1,y:0},moving=true,attack=0}={}) {
  const dlen=Math.hypot(direction.x,direction.y)||1;
  const a=xy(direction.x/dlen,direction.y/dlen), n=xy(-a.y,a.x);
  const p=(u,v,z=0)=>xy(a.x*u+n.x*v*.84,a.y*u+n.y*v*.84-z);
  const walk=moving?time/87:0,lunge=Math.sin(Math.max(0,attack)*Math.PI)*6;
  const bob=moving?Math.abs(Math.sin(walk))*1.6:0;
  const shell=hit?0xe4c0af:0x77505f,edge=hit?0xffe6c6:0xb27576;
  shadow(g,49,22);
  // Tapered layered abdomen, six articulated legs and a low armored head.
  const tail=[p(-12,0,14),p(-23,0,10),p(-30,Math.sin(time/210)*5,6),p(-35,Math.sin(time/210)*8,10)];
  path(g,C.ink,8,tail);path(g,0x6a4056,4,tail);path(g,0xa36a73,1.5,tail);
  const legs=[];
  for(const v of [-1,1]) for(let i=0;i<3;i++){
    const u=-10+i*10,stride=moving?Math.sin(walk+i*Math.PI+v*Math.PI*.5)*6:0;
    const joint=p(u-4+stride*.3,v*(13+(i===1?3:0)),7+bob);
    const foot=p(u+stride+3,v*(19+(i===1?3:0)),Math.max(0,stride*.25));
    legs.push({hip:p(u,v*5,14+bob),joint,foot,far:joint.y<0});
  }
  function leg({hip,joint,foot}){
    limb(g,hip,joint,6,0x6b4357);limb(g,joint,foot,4,0x99636e);
    ellipse(g,joint.x,joint.y,5,5,C.dark,true);
    const claw=xy(foot.x+a.x*5,foot.y+a.y*5);
    line(g,C.ink,3,foot,claw);line(g,0xd4a69a,1.4,foot,claw);
  }
  legs.filter(l=>l.far).forEach(leg);
  for(let i=0;i<4;i++){
    const u=-19+i*9,r=7+i*.8,z=13+bob;
    const shape=[p(u-6,0,z+4),p(u-3,-r,z),p(u+5,-r,z-1),p(u+8,0,z-2),p(u+4,r,z-1),p(u-4,r,z)];
    poly(g,0x432d43,shape,true);
    poly(g,shell,[shape[0],shape[1],shape[2],p(u+4,0,z+6)],true);
    poly(g,0x6e4058,[shape[0],p(u+4,0,z+6),shape[3],shape[4],shape[5]],true);
    line(g,edge,2,shape[0],p(u+4,0,z+6));
    if(i>0)poly(g,edge,[p(u-2,0,z+4),p(u-7,0,z+13+i),p(u+5,0,z+5)],true);
  }
  legs.filter(l=>!l.far).forEach(leg);
  const h=13+lunge,z=11+bob;
  poly(g,C.dark,[p(h-4,-7,z+5),p(h+6,-8,z+4),p(h+13,-4,z),p(h+13,4,z),p(h+6,8,z+4),p(h-4,7,z+5)],true);
  poly(g,shell,[p(h-4,-6,z+5),p(h+6,-7,z+6),p(h+12,0,z+2),p(h-1,3,z+7)],true);
  for(const v of [-1,1]){
    const eye=p(h+7,v*4,z+3);ellipse(g,eye.x,eye.y,3.8,2.4,0xfacb88);
    path(g,C.ink,5,[p(h+9,v*4,z),p(h+15,v*(6+attack*3),z-3),p(h+19,v*2,z-4)]);
    path(g,edge,2,[p(h+9,v*4,z),p(h+15,v*(6+attack*3),z-3),p(h+19,v*2,z-4)]);
  }
}
export function placeActor(view,foot,facing,hit=false,options={}) {
  view.setPosition(foot.x,foot.y).setDepth(10000+foot.y+.01).clear();
  const brush=new PixelBrush(view,1.6);
  if(facing) explorer(brush,facing,options);
  else creature(brush,hit,options);
}
