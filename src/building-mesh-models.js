import {beltTrackPoint} from './belt-track-geometry.js';
// Rigid low-poly visual bodies. Coordinates are in the same world units as
// the existing sprite artists; no simulation or placement fields are changed.
export const MESH_KINDS=Object.freeze(['relay','drill','furnace','machine','turret','dock','belt','crate','lamp','freight','feeder','battery','cooler','assembler','medbay','repairbay','missionyard']);
export const isMeshKind=kind=>MESH_KINDS.includes(kind);
// Design rule, not a list of arbitrary exceptions: a rigid modeled object
// must occupy strictly more than four construction-grid cells.
export const meshFootprintEligible=(w,h,cell=32)=>Number.isFinite(w*h)&&w>0&&h>0&&w*h>4*cell*cell;
export const buildingMeshEligible=(kind,w,h,cell=32)=>isMeshKind(kind)&&meshFootprintEligible(w,h,cell);
export const volumeBuildingMeshEligible=(kind,w,h)=>isMeshKind(kind)&&kind!=='dock'&&w>0&&h>0;
const C={ink:0x151926,dark:0x303541,side:0x56515c,metal:0xa37866,light:0xdbab88,edge:0xffd69f,steel:0x829394};
class Model {
  constructor(){this.vertices=[];this.shadow=[];this.lines=[];}
  line(a,b,color,alpha=1){const rgb=[(color>>16&255)/255,(color>>8&255)/255,(color&255)/255];for(const p of [a,b])this.lines.push(...p,...rgb,alpha);}
  tri(a,b,c,color,alpha=1,shadow=false){const rgb=[(color>>16&255)/255,(color>>8&255)/255,(color&255)/255],v=shadow?this.shadow:this.vertices;for(const p of [a,b,c])v.push(...p,...rgb,alpha);}
  quad(a,b,c,d,co,alpha=1,shadow=false){this.tri(a,b,c,co,alpha,shadow);this.tri(a,c,d,co,alpha,shadow);}
  box(x,y,w,h,z,H,p=[C.metal,C.side,C.dark]){
    const a=[x,y,z],b=[x+w,y,z],c=[x+w,y+h,z],d=[x,y+h,z],A=[x,y,z+H],B=[x+w,y,z+H],Cc=[x+w,y+h,z+H],D=[x,y+h,z+H];
    this.quad(a,b,B,A,p[1]);this.quad(b,c,Cc,B,p[2]);this.quad(c,d,D,Cc,p[1]);this.quad(d,a,A,D,p[2]);this.quad(A,B,Cc,D,p[0]);this.quad(a,d,c,b,p[2]);
    // Inked structural edges and restrained lit top bevels, like PixelBrush.
    // Thin cladding plates get details of their own, not a heavy outline.
    if(w>=3&&h>=3&&H>=2){
      const bottom=[a,b,c,d],top=[A,B,Cc,D];
      for(let i=0;i<4;i++){const j=(i+1)%4;this.line(bottom[i],bottom[j],C.ink);this.line(bottom[i],top[i],C.ink);this.line(top[i],top[j],C.ink);}
      if(w>6&&h>6){const inset=Math.min(1.6,w*.12,h*.12),Z=z+H+.12;
        this.line([x+inset,y+inset,Z],[x+w-inset,y+inset,Z],C.edge,.65);
        this.line([x+inset,y+inset,Z],[x+inset,y+h-inset,Z],C.edge,.65);
      }
    }
    // Same industrial service seams, vents and rivets as the original box painter.
    if(H>14&&h>17&&w>16){
      for(const side of [x-.12,x+w+.12]){
        for(const v of [.14,.78]){
          this.line([side,y+v*h,z+H*.12],[side,y+v*h,z+H*.88],C.ink);
          this.line([side,y+v*h+1.6,z+H*.16],[side,y+v*h+1.6,z+H*.82],C.steel,.65);
        }
        for(let i=0;i<4;i++){const Z=z+H*(.24+i*.12);this.line([side,y+h*.24,Z],[side,y+h*.64,Z],0x211d2b);this.line([side,y+h*.24,Z+1.3],[side,y+h*.64,Z+1.3],C.steel,.38);}
        this.line([side,y+h*.24,z+H*.76],[side,y+h*.46,z+H*.76],0xffb66e,.85);
      }
      const Y=y-.12;
      for(let i=0;i<4;i++){const Z=z+H*(.26+i*.13);this.line([x+w*.16,Y,Z],[x+w*.65,Y,Z],C.ink);this.line([x+w*.16,Y,Z+1.3],[x+w*.65,Y,Z+1.3],C.steel,.45);}
      for(const v of [.25,.72]){this.line([x+w*.85-1.6,Y,z+H*v],[x+w*.85+1.6,Y,z+H*v],C.ink);this.line([x+w*.85-.4,Y,z+H*v+.6],[x+w*.85+.8,Y,z+H*v+.6],C.light);}
    }
  }
  cylinder(x,y,z,r,h,top,side,n=10,r2=r){
    for(let i=0;i<n;i++){const a=i*2*Math.PI/n,b=(i+1)*2*Math.PI/n;
      const P=[x+r*Math.cos(a),y+r*Math.sin(a),z],Q=[x+r*Math.cos(b),y+r*Math.sin(b),z],A=[x+r2*Math.cos(a),y+r2*Math.sin(a),z+h],B=[x+r2*Math.cos(b),y+r2*Math.sin(b),z+h];
      const k=.82+.18*(.5+.5*Math.cos(a+.6)),shade=((side>>16&255)*k<<16)|((side>>8&255)*k<<8)|(side&255)*k;
      this.quad(P,Q,B,A,shade);this.tri([x,y,z+h],A,B,top);
      if(r2>=3){this.line(A,B,C.ink);if(i<n/2)this.line([x+(r2-.8)*Math.cos(a),y+(r2-.8)*Math.sin(a),z+h+.15],[x+(r2-.8)*Math.cos(b),y+(r2-.8)*Math.sin(b),z+h+.15],C.edge,.38);}
      if(r>=3&&h>3)this.line(P,Q,C.ink);
    }
  }
  panels(x,y,w,z,h,color){this.box(x,y,w,.65,z,h,[color,color,color]);if(w>5&&h>4){const Y=y+.69;this.line([x,Y,z],[x+w,Y,z],C.ink);this.line([x+w,Y,z],[x+w,Y,z+h],C.ink);this.line([x,Y,z+h],[x+w,Y,z+h],C.ink);this.line([x,Y,z],[x,Y,z+h],C.ink);}}
  dish(x,y,z){
    // Sculpted shallow receiver, pale rim, dark recessed bowl and feed support.
    const n=16,point=(r,a,h)=>[x+r*Math.cos(a),y+r*Math.sin(a),z+h+Math.cos(a)*r*.18];
    for(let i=0;i<n;i++){
      const a=i*2*Math.PI/n,b=(i+1)*2*Math.PI/n,oa=point(17,a,4),ob=point(17,b,4),ia=point(12,a,3),ib=point(12,b,3);
      this.quad(point(11,a,0),point(11,b,0),ob,oa,0x6a4b5a);
      this.quad(oa,ob,ib,ia,0xdb9f89);this.tri([x,y,z+1],ia,ib,i<8?0x865567:0x9e6d75);
      this.line(oa,ob,C.ink);this.line(ia,ib,0xb77e72);if(i<7)this.line(point(15,a,4.2),point(15,b,4.2),C.edge,.85);
    }
    this.beam([x,y,z+3],[x+7,y-4,z+17],1.4,C.ink);this.cylinder(x+7,y-4,z+16,2.4,2,C.light,C.ink,8);
  }
  beam(a,b,r,color){ // rectangular support with true depth, not a projected line
    const dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy)||1,nx=-dy/l*r,ny=dx/l*r;
    const A=[a[0]+nx,a[1]+ny,a[2]-r],B=[a[0]-nx,a[1]-ny,a[2]-r],C=[b[0]-nx,b[1]-ny,b[2]-r],D=[b[0]+nx,b[1]+ny,b[2]-r],E=[A[0],A[1],A[2]+2*r],F=[B[0],B[1],B[2]+2*r],G=[C[0],C[1],C[2]+2*r],H=[D[0],D[1],D[2]+2*r];
    this.quad(A,B,F,E,C.dark);this.quad(B,C,G,F,C.side);this.quad(C,D,H,G,C.dark);this.quad(D,A,E,H,C.side);this.quad(E,F,G,H,color);
  }
  shade(w,h){for(const [scale,alpha] of [[1.1,.12],[.94,.18],[.78,.24]]){for(let i=0;i<20;i++){const a=i*Math.PI/10,b=(i+1)*Math.PI/10;this.tri([6,8,0],[6+w*scale*.55*Math.cos(a),8+h*scale*.55*Math.sin(a),0],[6+w*scale*.55*Math.cos(b),8+h*scale*.55*Math.sin(b),0],0x121520,alpha,true);}}}
  chassis(w,h){
    this.shade(w,h);this.box(-w*.44,-h*.43,w*.88,h*.86,0,6,[0x725964,0x42343e,0x332935]);
    for(const x of [-w*.39,w*.27])for(const y of [-h*.37,h*.25]){this.box(x,y,w*.12,h*.12,5,7,[0x9a7778,0x644953,0x473641]);this.cylinder(x+w*.06,y+h*.06,12,1.1,.8,C.light,C.ink,6);}
    for(let i=0;i<5;i++)this.panels(-w*.28+i*w*.115,h*.43+.4,w*.045,2,2,i%2?0x584b48:0xcb9b65);
  }
  relay(w,h){
    this.chassis(w,h);const x=-w*.35,y=-h*.27,a=w*.7,b=h*.55;
    this.box(x,y,a,b,6,36);this.box(x-2,y-2,a+4,b+4,42,6,[C.light,C.side,C.dark]);this.box(x+5,y+5,a-10,b-10,48,4,[0x7d5965,0x604653,0x4d3948]);
    this.box(-w*.46,-h*.04,w*.11,h*.27,6,18,[0x80626b,0x51404d,0x392c39]);this.box(w*.35,h*.08,w*.10,h*.23,6,19,[0x8e5153,0x683c48,0x472d3a]);
    this.panels(x,y+b,a,27,8,0x9e4c52);this.panels(-19,y+b+.9,38,7,30,C.dark);this.panels(-15,y+b+1.8,30,9,24,0x72515d);this.panels(-12,y+b+2.7,24,31,5,0x402d37);this.panels(-13,y+b+3.6,26,10,5,0x412f43);this.panels(-1,y+b+3.6,2,14,15,C.ink);
    for(const u of [-28,32]){this.panels(u,y+b+.8,8,7,31,0xa27b7b);this.cylinder(u+4,y+b+2,32,1,.6,C.light,C.ink,6);}
    for(let i=0;i<4;i++){this.panels(x+.8,y+b+.8,10,12+i*5,2,0x2a2530);this.box(x-.8,y+8,.9,19,15+i*5,2,[C.ink,C.ink,C.ink]);this.box(x+a+.1,y+8,.9,19,15+i*5,2,[C.ink,C.ink,C.ink]);}
    for(const u of [-31,24])this.box(u,-24,7,48,52,2,[0xb58078,0x624456,C.dark]);
    this.cylinder(-w*.23,h*.05,52,3.5,30,0x9e7976,0x755a56,8);
    // The warning lamp is a real mounted lens housing, not a floating icon.
    const bx=-w*.23,by=h*.05;
    this.cylinder(bx,by,82,1.7,7,C.steel,C.side,8);
    this.cylinder(bx,by,89,2.7,2,0x62545b,C.ink,8);
    this.box(bx-3.6,by-3.6,7.2,7.2,91,6,[0x51404a,0x302a35,0x242530]);
    this.box(bx-3.8,by-3.8,7.6,7.6,97,1.4,[0x76565b,0x302a35,C.ink]);
    this.cylinder(w*.1,-h*.08,52,16,2,C.dark,C.ink);this.cylinder(w*.1,-h*.08,54,4,19,C.steel,C.side,8);
    this.dish(w*.1,-h*.08,73);
  }
  drill(w,h){
    this.shade(w*.82,h*.72);
    for(const x of [-w*.43,w*.29]){this.box(x,-h*.39,w*.14,h*.78,3,11,[0x63505c,0x43333f,0x2d2731]);for(let i=0;i<5;i++)this.box(x-1,-h*.38+i*h*.15,w*.16,3,14,2,[0x9a7479,0x553e4b,0x44333e]);}
    this.box(-w*.43,-h*.37,w*.18,h*.26,14,14,[0x9d7770,0x694e56,0x493b48]);this.box(-w*.43,-h*.37,w*.18,h*.17,28,3,[C.steel,0x544652,0x40333f]);
    for(const x of [-w*.36,w*.36]){this.box(x-5,-5,10,10,14,31,[0x9b8585,0x66505e,0x493b48]);this.box(x-6,-6,12,12,12,5,[0x9a7778,0x69515a,0x41343e]);this.box(x-6,-6,12,12,42,5,[C.light,C.side,C.dark]);}
    this.box(-w*.43,-6,w*.86,12,45,7,[0xa68b82,0x73535b,0x4b3544]);this.box(-9,-9,18,18,50,11,[0xbb8b76,0x785457,0x4b3544]);this.box(-7,-7,14,14,61,3,[0x8c8586,0x61555e,0x40343e]);
    for(let i=0;i<3;i++)this.box(-4+i*4,-5,1.2,10,64,.8,[0x4e3d48,0x4e3d48,0x4e3d48]);
    // The existing animated auger remains a separate effects layer.
  }
  furnace(w,h){
    this.chassis(w,h);this.box(-23,-23,46,46,5,26,[0x916267,0x764750,0x423243]);this.box(-25,-25,50,50,30,5,[0xb58071,0x68434c,C.dark]);
    for(const x of [-21,15])this.panels(x,24,6,6,24,0x97706b);
    this.panels(-13,24,26,8,17,C.ink);for(let i=0;i<3;i++)this.panels(-10,25,20,10+i*5,2,0x754443);
    this.cylinder(10,-10,35,8,23,0x644755,0x513b4b,12);this.cylinder(10,-10,52,10,6,0x98675d,0x644755,12);this.cylinder(10,-10,58,7,1,C.ink,C.ink,12);
    for(let j=0;j<4;j++)this.box(-18,-12+j*7,13,2,35,.9,[C.ink,C.ink,C.ink]);
  }
  machine(w,h){
    this.chassis(w,h);this.box(-23,-22,46,43,6,19,[0xad765e,0x81504b,C.dark]);this.box(-23,-20,32,36,25,5,[0x8a7074,0x614658,C.dark]);
    for(const x of [13,21]){this.cylinder(x,-12,24,3,21,C.steel,C.side,8);this.cylinder(x,-12,43,4,4,C.dark,C.side,8);}
    for(let i=0;i<4;i++)this.panels(-19+i*6,22,3,10,10,C.ink);this.panels(8,22,12,10,10,C.dark);
    const pipe=0xb47c66;this.beam([-24,-14,19],[-28,-14,19],2,pipe);this.beam([-28,-14,19],[-28,12,19],2,pipe);this.beam([-28,12,19],[-24,12,9],2,pipe);
    this.cylinder(-7,-2,31,14,1,C.ink,C.ink,12);this.cylinder(-7,-2,32,11.5,.5,0x453747,0x453747,12);
  }
  dock(w,h){
    this.shade(w,h);this.box(-w*.46,-h*.43,w*.92,h*.86,0,6,[0x777079,0x4b4352,0x30313e]);
    // Flat receiving cradle remains open above; the control cabinet and
    // slender guidance masts are actual depth-tested rigid geometry.
    this.box(-w*.40,-h*.33,w*.56,h*.66,6,6,[0x586e73,0x3c4b57,0x293640]);
    this.cylinder(-w*.12,0,12,17,1.8,0x384f59,0x2d3d47,16);
    this.cylinder(-w*.12,0,13.8,13.2,.7,0x657d7e,0x43545b,16);
    this.cylinder(-w*.12,0,14.5,9.5,.5,0x2a414b,0x2a414b,14);
    for(const sign of [-1,1]){
      const x=-w*.12+sign*21;this.box(x-3,-h*.31,6,6,12,9,[0xb19a84,0x6a5a58,0x413d46]);
      this.cylinder(x,-h*.31+3,21,1.9,22,C.steel,0x4b5964,7);
      this.box(x-3,-h*.31,6,6,43,3,[0xb4c9c4,0x536e71,C.dark]);
      this.box(x-2,h*.33-3,4,6,12,5,[0xd3ac70,0x6e6250,C.dark]);
    }
    const bx=w*.25,by=-h*.31;
    this.box(bx-11,by,22,h*.62,6,25,[0xa08676,0x6b575b,0x433e49]);
    this.box(bx-9,by+2,18,h*.62-4,31,3,[0x8c9793,0x54676b,C.dark]);
    this.panels(bx-7,by+h*.62+.4,14,12,13,0x344c55);
    for(let i=0;i<3;i++)this.panels(bx-8+i*6,by+h*.62+.8,4,27,2,0x9caf9e);
    this.beam([bx-7,by+2,34],[bx-7,by+2,47],1.6,C.steel);
    this.cylinder(bx-7,by+2,47,3,2,0xb7d2c3,0x6d8784,8);
  }
  feeder(w,h){
    // One-cell filtered transfer head: open intake to +X (adjacent crate),
    // low delivery chute to -X, solid depth-tested machinery, no fake particles.
    this.shade(w,h);this.box(-14,-13,28,26,0,4,[0x777079,0x514853,0x34323d]);
    this.box(-13,-7,26,14,4,3,[0x464c50,0x343c47,0x262b35]);
    for(const y of [-10,7])this.box(-14,y,28,3,7,3,[0xa8a194,0x746e6c,0x454451]);
    for(const y of [-12,7])this.box(-3,y,13,5,4,12,[0xa9a292,0x686966,0x474b54]);
    this.box(-3,-12,13,24,16,5,[0x899c91,0x516b68,0x3e4d54]);
    this.box(-1,-9,9,18,21,2,[0x5b7976,0x43575d,0x36454f]);
    for(let i=0;i<3;i++)this.box(0,-7+i*5,7,1,23,.5,[0x344c51,0x344c51,0x344c51]);
    this.panels(-13,10.1,8,7,2,0xa37e60);this.panels(-1,12.1,10,8,6,0x304c52);
    // Narrow steel intake mouth and safety bands, physically over the feed track.
    for(const y of [-8,5])this.box(10,y,5,3,7,4,[0xb19c79,0x837057,0x574b47]);
    for(let i=0;i<4;i++)this.box(-13+i*2,-6,1,12,7.02,.35,[0x706b6b,0x706b6b,0x706b6b]);
  }
  medbay(w,h){
    // Compact sterile treatment cabinet: glazed recessed display and an
    // actual cartridge drawer. No unnecessary emitters or opaque FX cards.
    this.chassis(w,h);this.box(-25,-22,50,44,6,24,[0x738a89,0x4b6065,0x33404e]);
    this.box(-26,-23,52,46,30,4,[0xb0afa1,0x697b7e,0x4b5964]);
    this.box(-19,-13,28,23,34,4,[0x36505b,0x293844,0x222b37]);
    this.box(13,-13,8,25,34,7,[0x8c9996,0x54636e,0x343b4a]);
    for(const y of [-9,-3,3])this.box(14,y,6,2,41,1,[0xa2b4a8,0x5d6668,0x394751]);
    this.panels(-18,22.8,18,11,13,0x303744);this.panels(-16,23.5,14,13,9,0x5e7977);this.panels(8,22.8,13,12,12,0x374957);
    this.panels(13,23.5,3,14,8,0xdcbd89);this.panels(10,24.25,9,17,3,0xdcbd89);
  }
  repairbay(w,h){
    this.chassis(w,h);this.box(-25,-23,50,46,6,16,[0x826b63,0x64504f,0x463b43]);
    this.box(-24,-22,48,44,22,4,[0xaaa18d,0x6e625d,0x4c494c]);
    this.box(-21,-19,20,34,26,13,[0x6e7472,0x505c5e,0x33404a]);
    this.box(1,-17,20,30,26,7,[0x997c69,0x755855,0x4e3e49]);
    for(const y of [-10,9])this.cylinder(10,y,33,4,8,0x8c817b,0x615c5a,8);
    for(const z of [8,12,16,20])this.panels(-18,23.2,15,z,2,0x2d303a);
    for(const x of [3,11,19])this.panels(x,23.3,3,11,12,0xc38d61);
  }
  missionyard(w,h){
    // Broad, weathered civil gantry. The expedition silhouette lives in the
    // bounded stage-detail mesh, so the pad itself never changes collision.
    this.chassis(w,h);this.box(-w*.36,-h*.35,w*.72,h*.70,6,6,[0x777e81,0x444c57,0x373d48]);
    this.cylinder(0,0,12,25,4,0x677988,0x404a56,12);
    for(const x of [-w*.39,w*.31]){this.box(x,-h*.36,w*.08,h*.72,12,6,[0xab8b72,0x66505b,0x493d48]);this.box(x,h*.22,w*.08,10,18,59,[0x86969a,0x4c5c67,0x344351]);this.box(x,-h*.29,w*.08,10,18,59,[0x86969a,0x4c5c67,0x344351]);this.box(x,-h*.30,w*.08,h*.61,77,5,[0xb19a84,0x6d6467,0x4a4b51]);
      for(const y of [-h*.28,h*.28])for(let z=25;z<76;z+=13)this.beam([x+3,y,z],[x+3,y+(y>0?-10:10),z+8],1.2,0x727d83);}
    this.box(-w*.32,h*.27,w*.64,7,77,5,[0xbca18a,0x6e6264,0x47474e]);
    this.box(-w*.32,-h*.33,w*.64,7,77,5,[0x9ca5a1,0x59666c,0x3e4c57]);
    this.box(-w*.29,h*.31,25,11,12,17,[0xac9380,0x68585c,0x46525b]);this.panels(-w*.29+5,h*.31+11.1,14,18,6,0x324952);
    for(let i=0;i<8;i++)this.panels(-w*.31+i*w*.083,h*.35+.5,w*.035,8,2,i%2?0x66575b:0xc9a475);
  }
  assembler(w,h){
    // Low open assembly bench: tray, separate copper feed spool and mounted
    // traversing head. The same geometry is reused across all camera angles.
    this.chassis(w,h);this.box(-26,-23,52,46,6,14,[0x777e81,0x535f69,0x333e4b]);
    this.box(-25,-22,50,44,20,5,[0x9ca6a2,0x66767b,0x424e56]);
    this.box(-21,-17,30,34,25,3,[0x536b72,0x3e555d,0x303b45]);
    for(let y=-13;y<=13;y+=8)this.box(-19,y,26,2,28,2,[0x80999b,0x455b61,0x39464d]);
    this.box(11,-18,11,36,25,30,[0x6d8287,0x475f68,0x354751]);
    this.box(-20,-17,41,9,47,10,[0x8c9795,0x596c73,0x394a54]);
    for(const x of [-16,4])this.cylinder(x,-12,28,2.4,19,0xc0a086,0x796259,8);
    this.cylinder(-18,10,28,7,8,0xe0b68a,0x985e45,10);
    this.cylinder(-18,10,36,7.8,1.8,0xb0a491,0x6b6661,10);
    this.cylinder(-18,10,37.8,2.2,1.4,0x63514b,0x433941,8);
    this.panels(10,23.2,12,10,9,0x435762);this.panels(-19,22.9,12,13,3,0x32424b);
  }
  cooler(w,h){
    // Open radiator bank, copper manifolds, ceramic pump housing and
    // shaded gaps through the fins. No decorative particle emitters.
    this.chassis(w,h);this.box(-26,-23,52,46,6,9,[0x777e81,0x535f69,0x333e4b]);
    this.box(-25,-22,50,5,15,34,[0x8c9996,0x4e6268,0x3c4651]);this.box(-25,7,50,5,15,34,[0x8c9996,0x4e6268,0x3c4651]);
    for(let i=0;i<7;i++){const x=-23+i*7.5;this.box(x,-17,2.4,24,16,30,[0x9caeaa,0x627b7c,0x414f5d]);this.line([x+1,-16,46.2],[x+1,6,46.2],0xc6d4c7,.85);}
    this.box(-25,-20,50,4,47,3,[0xb7bbb0,0x637b7b,0x4a5b65]);this.box(-25,7,50,4,47,3,[0xb7bbb0,0x637b7b,0x4a5b65]);
    for(const z of [21,38]){this.box(-25,12,50,3,z,3,[0xca9b77,0x8e665c,0x614957]);this.box(24,7,3,7,z,3,[0xdaac83,0x996c58,0x654a54]);}
    this.box(-24,17,20,10,15,14,[0x9badaa,0x50696e,0x3c535e]);this.box(3,17,20,10,15,11,[0xbab5a3,0x777b76,0x49535a]);this.panels(-21,27.1,14,20,6,0x263e48);
    this.cylinder(11,21,26,4,2,0xa69179,0x624f53,8);
    for(const sign of [-1,1])for(const offset of [-9,9]){this.box(sign<0?-31:27,offset-2,4,4,11,4,[0xc3916e,0x845d53,0x4f424b]);this.box(offset-2,sign<0?-31:27,4,4,11,4,[0xc3916e,0x845d53,0x4f424b]);}
  }
  battery(w,h){
    // Squat modular landed accumulator: three steel cassettes on a common
    // frame, ceramic insulators and protected busbar, pixel-inked geometry.
    this.chassis(w,h);this.box(-26,-23,52,46,6,15,[0x777e81,0x535f69,0x333e4b]);
    this.box(-25,-22,50,44,21,4,[0xb0a595,0x746e6c,0x50515c]);
    for(const x of [-18,-1,16]){
      this.box(x-6,-18,12,30,25,13,[0x7d8c88,0x475c63,0x384651]);
      this.box(x-7,-19,14,32,38,3,[0xa4a99e,0x717e7e,0x4c5a62]);
      for(const y of [-12,7])this.cylinder(x,y,41,2.2,2,0xa69b85,0x62545b,6);
      this.panels(x-5,23.2,10,9,10,0x26323d);
      this.box(x-4,-22,8,1,16,3,[0x8e8070,0x5e6363,0x5e6363]);
    }
    this.box(-23,-3,46,5,43,3,[0xa18b72,0x735f5b,0x4d444b]);
    this.box(-26,-5,4,9,40,5,[0x7e8d89,0x4e5e61,0x42464e]);
  }
  freight(w,h){
    // Temporary cable winch: an open gantry, reinforced loading floor and real cable drum.
    this.chassis(w,h);this.box(-w*.39,-h*.35,w*.78,h*.7,6,6,[0x777e81,0x535f69,0x333e4b]);
    this.box(-w*.31,-h*.25,w*.62,h*.5,12,4,[0x4c575c,0x3e474e,0x242c38]);
    for(const x of [-w*.36,w*.26])for(const y of [-h*.31,h*.21])this.box(x,y,6,6,12,37,[0xa48d76,0x68636a,0x46454e]);
    for(const y of [-h*.31,h*.21])this.box(-w*.36,y,w*.72,6,49,6,[0xb19a83,0x756861,0x514b50]);
    this.box(-10,-h*.32,20,h*.23,18,24,[0x9b8270,0x665a5d,0x363941]);
    this.beam([-13,-h*.23,37],[13,-h*.23,37],6,0x83918e);
    this.beam([-17,-h*.23,37],[-12,-h*.23,37],9,0x424e57);this.beam([12,-h*.23,37],[17,-h*.23,37],9,0x424e57);
    for(let i=0;i<5;i++)this.beam([-10+i*5,-h*.23,37],[-9+i*5,-h*.23,37],6.3,0x9c9b8a);
    for(const x of [-19,-7,5,17])this.box(x,h*.27,5,4,13,2,[0xe2ac72,0x81624e,0x464752]);
    this.panels(-8,h*.27+.2,16,14,9,0x304951);
  }
  belt(w,h,{dir=0,inDir=dir,bodyOnly=false}={}){
    const sample=(u,v,z)=>beltTrackPoint(dir,inDir,u,v,z),segments=dir===inDir?1:12;
    // Segmented low-profile steel carrier bed, continuous inner belt and
    // real raised rails. Geometry follows the original 2.5D curve.
    for(let i=0;i<segments;i++){
      const a=i/segments,b=(i+1)/segments;
      const strip=(lo,hi,z,color)=>this.quad(sample(a,lo,z),sample(b,lo,z),sample(b,hi,z),sample(a,hi,z),color);
      strip(-12.8,12.8,0,0x211c29);
      strip(-12,12,4,0x86736e);
      strip(-9,9,4.5,0x34313b);
      for(const v of [-12,12])this.quad(sample(a,v,0),sample(b,v,0),sample(b,v,4),sample(a,v,4),0x453944);
      for(const sign of [-1,1]){
        strip(sign*9.8,sign*12,6,sign<0?0xbaa098:0x81706e);
        for(const v of [sign*9.8,sign*12])this.quad(sample(a,v,4),sample(b,v,4),sample(b,v,6),sample(a,v,6),0x302a35);
        this.line(sample(a,sign*12,6.1),sample(b,sign*12,6.1),C.ink);
      }
    }
    // Clear permanent amber outlet chevron, visible even with a stopped belt.
    for(const offset of [-1,1])this.quad(sample(.66,offset*6.5,6.6),sample(.85,0,6.6),sample(.97,0,6.6),sample(.78,offset*6.5,6.6),0xf1c38a);
    if(!bodyOnly)for(let i=0;i<7;i++){const u=i/7;this.line(sample(u,-8.5,5),sample(u,8.5,5),0x5f5960);if(i%2===0)this.line(sample(u,-7,5.4),sample(u,7,5.4),0x827575);}
    for(const a of [0,1])this.quad(sample(a,-12,0),sample(a,12,0),sample(a,12,4),sample(a,-12,4),0x453944);
  }
  crate(w,h){
    this.chassis(w,h);const a=w*.39,b=h*.39;
    this.box(-a,-b,a*2,b*2,5,21,[0x80908c,0x506365,0x33404d]);
    this.box(-a-1,-b-1,a*2+2,b*2+2,26,4,[0x9ca49a,0x657578,0x525569]);
    for(const x of [-a*.65,a*.4]){this.box(x,-b-1,4,b*2+2,30,2,[0x544658,C.dark,C.ink]);this.panels(x,b+1,4,6,23,C.dark);this.panels(x,b+2,4,18,6,0xc89068);}
    this.panels(-5,b+2,10,12,8,C.ink);this.line([-6,0,32.2],[6,0,32.2],0x536064);
  }
  lamp(w,h){
    this.shade(25,15);this.box(-9,-9,18,18,0,4,[0x71646e,0x443746,0x332935]);
    this.box(-4,-4,8,8,4,5,[0x91817b,0x574b55,C.dark]);
    this.cylinder(0,0,9,2.4,20,0x84737a,0x60515b,8);
    this.box(-5,-5,10,10,29,11,[0x63535b,0x3e3341,0x302a37]);
    for(const x of [-5,3])this.box(x,-5,2,10,31,8,[0x9a8072,0x584650,0x3f3340]);
    this.box(-6,-6,12,12,40,3,[0x988075,0x594a50,0x453944]);
  }
  turret(w,h){
    this.chassis(w,h);
    for(const [x,y] of [[-w*.28,h*.24],[w*.28,h*.24],[0,-h*.32]]){this.beam([x,y,6],[0,0,18],3,C.steel);this.box(x-5,y-5,10,10,4,4);}
    this.cylinder(0,0,12,15,2,C.dark,C.ink,12);this.cylinder(0,0,14,13,5,C.metal,C.side,12);
    // Keep the existing animated head art and effects above the base.
  }
}
export function buildingMeshModel(kind,w,h,options={}){
 if(!isMeshKind(kind))return null;const m=new Model(),dir=kind==='belt'?2:options.bodyDir??2,quarter=((dir-2)%4+4)%4,swap=quarter%2===1;
 m[kind](swap?h:w,swap?w:h,options);
 const rotate=data=>{const out=new Float32Array(data);if(quarter)for(let i=0;i<out.length;i+=7){const x=out[i],y=out[i+1];switch(quarter){case 1:out[i]=-y;out[i+1]=x;break;case 2:out[i]=-x;out[i+1]=-y;break;case 3:out[i]=y;out[i+1]=-x;break;}}return out;};
 return {vertices:rotate(m.vertices),shadow:rotate(m.shadow),lines:rotate(m.lines)};
}

// Animated details are authored in the same XYZ coordinates as the casing.
// They are submitted to its depth buffer, not painted as detached 2D layers.
// The shader projects these vertices with exactly the casing's yaw and pitch.
export function buildingMechanismModel(kind,w,h,bodyDir=2,state={}){
 if(kind==='belt'||!isMeshKind(kind))return null;
 const m=new Model(),q=((bodyDir-2)%4+4)%4,swap=q%2===1;if(swap)[w,h]=[h,w];
 const on=!!state.powered,active=!!state.active,amber=on?0xe9aa72:0x60404b,light=on?0xffe6b3:0x76626a,phase=Number(state.phase)||0;
 const lens=(x,y,z,ww,hh,color=amber)=>{m.panels(x,y,ww,z,hh,color);if(on)m.panels(x+ww*.14,y+.7,ww*.72,z+hh*.44,hh*.28,light);};
 if(kind==='relay'){
  const bx=-w*.23,by=h*.05,blink=!!state.beacon;
  m.box(bx-3.1,by-3.1,6.2,6.2,92.1,4.6,[blink?0xffe5b3:0x60404b,blink?0xe89e56:0x60404b,blink?0xe89e56:0x60404b]);
  // Thin mounted perimeter trim on all four real plinth faces.
  for(const s of [-1,1])for(const [a,b] of [[-.76,-.10],[.10,.76]]){
   const x=s*w*.442,y=s*h*.432,c=on?0xd7a36d:0x303540;
   m.quad([x,a*h*.43,3.2],[x,b*h*.43,3.2],[x,b*h*.43,4.6],[x,a*h*.43,4.6],c);
   m.quad([a*w*.44,y,3.2],[b*w*.44,y,3.2],[b*w*.44,y,4.6],[a*w*.44,y,4.6],c);
  }
  lens(-11,h*.28+1.25,32,22,4);
 }else if(kind==='machine'){
  // Four physical horizontal fan blades over the circular recess.
  const a=on?phase:0,x=-7,y=-2,z=33.2;
  for(let i=0;i<4;i++){const t=a+i*Math.PI/2,pt=(r,s)=>[x+r*Math.cos(t+s),y+r*Math.sin(t+s),z];
   m.quad(pt(2,-.18),pt(10,-.3),pt(11,.26),pt(3,.35),0xaf958a);
  }m.cylinder(x,y,z,3.3,1.2,0x897575,C.ink,8);
  lens(10,22.75,13,8,4);
 }else if(kind==='drill'){
  const lift=Math.max(0,Math.min(19,state.lift??19)),bottom=1+lift,top=42;
  m.cylinder(0,0,bottom,3.25,top-bottom,0x9eada9,0x70858a,9);
  const a=(state.spin??0)*2*Math.PI/3,n=32;
  // One continuous helical flight, with real front/back intersections.
  for(let i=0;i<n;i++){const u=i/n,v=(i+1)/n,at=(t,r,d=0)=>[Math.cos(a+t*Math.PI*7)*r,Math.sin(a+t*Math.PI*7)*r,bottom+1+(top-bottom-3)*t+d];
   m.quad(at(u,3),at(u,7),at(v,7),at(v,3),i%4<2?0xb7b9ac:0x819493);
   m.quad(at(u,7,-.9),at(u,7),at(v,7),at(v,7,-.9),0x526167);
   m.line(at(u,7,.1),at(v,7,.1),C.ink);
  }
  m.cylinder(0,0,bottom,4,3,0x879a99,C.ink,8,1.2);
  m.box(-5,-5,10,10,40,5,[0x9e8d86,0x685760,0x433742]);lens(-w*.40,-h*.11+.8,21,w*.12,4);
 }else if(kind==='furnace'){
  for(let i=0;i<3;i++)m.panels(-10,25.9,20,10+i*5,2,active?(i===Math.floor(phase)%3?0xffdf8b:0xef7848):0x754443);
  lens(-20,25.2,23,4,4,state.heatAlert?0xe27562:amber);
 }else if(kind==='feeder'){
  lens(0,12.6,9,7,3,on&&active?0x9fe5c2:amber);
  const t=active?Math.max(0,Math.min(1,phase)):0;
  m.box(5-t*12,-4,3.8,8,7.5,2,[on?0x95b6a6:0x647677,0x596d6a,0x3c474d]);
 }else if(kind==='repairbay'){
  const charge=Math.max(0,Math.min(3,Number(state.charge)||0));for(let i=0;i<3;i++)m.panels(3+8*i,23.5,4,11,11,i<charge?(active?0xbfe0bc:0xb6ac8b):0x554d4b);
  m.box(-20,-8,17,14,39,2,[active?0x9cad97:0x717e7a,0x586967,0x39464d]);lens(-17,23.6,15,12,4,active?0xa9d9b2:amber);
 }else if(kind==='medbay'){
  const charge=Math.max(0,Math.min(3,Number(state.charge)||0));for(let i=0;i<3;i++)m.panels(-16+i*4,24.5,3,14+i*.6,5,i<charge&&on?0xa9d9b2:0x435b61);
  lens(8,24.6,10,6,3,on&&charge===3?0xa9d9b2:amber);
 }else if(kind==='missionyard'){
  const stage=Math.max(0,Math.min(4,Math.floor(Number(state.stage)||0))),active=on&&['working','qualifying','departing'].includes(state.mode);const visible=state.visible!==false&&state.mode!=='departed';const lift=Math.max(0,Math.min(320,Number(state.lift)||0));
  // Deliberately stylized civic survey-vehicle art, not a real vehicle plan.
  if(visible&&stage>=1){m.cylinder(0,0,16,19,17,0x8c9797,0x647780,12);m.box(-17,-15,34,30,17,9,[0x9b8272,0x665762,0x474856]);}
  if(visible&&stage>=2){m.cylinder(0,0,32,17,29,0xe3d5bc,0xa6b3b0,12);m.cylinder(0,0,38,17.4,4,0xb78a63,0xa07054,12);for(const x of [-12,9])m.panels(x,15.8,4,44,12,0x758588);m.panels(-3,17.1,6,47,5,0xd2a77e);}
  if(visible&&stage>=3){m.cylinder(0,0,61,17,19,0xc0c8ba,0x91a3a4,12);m.cylinder(0,0,61,17.4,3,0x657481,0x52636c,12);m.panels(-9,16.9,18,67,8,0x3f6573);m.panels(-7,17.4,14,70,2,0x99c3cb);}
  if(visible&&stage>=4){m.cylinder(0,0,80,17,8,0xd8d1c3,0xb5b5a7,12);m.cylinder(0,0,88,17,17,0xe2d6c1,0xc3b9a2,12,12);m.cylinder(0,0,105,12,13,0xe8dbc4,0xc6b8a5,12,5);m.cylinder(0,0,118,5,6,0xe5ccab,0xb6a28d,12,2);}
  if(lift)for(const data of [m.vertices,m.lines])for(let i=2;i<data.length;i+=7)data[i]+=lift;
  for(let i=0;i<4;i++)lens(-w*.29+4+i*4,h*.31+11.3,19,3,3,i<stage?0x9fe0bb:active&&i===stage?0xf0b375:0x43575f);
 }else if(kind==='assembler'){
  const t=active?Math.max(0,Math.min(1,phase)):0,y=-8+t*12,z=45-(active?4*Math.sin(t*Math.PI):0);
  m.box(-9,-12,10,6,48,5,[0xa2b4ad,0x71888b,0x495d65]);
  m.beam([-4,-9,50],[-4,y,50],1.8,0xa0b0ae);
  m.cylinder(-4,y,z,2.5,50-z,0xacb9b1,0x657980,8);m.cylinder(-4,y,z-3,3.8,3,active?0xe1b182:0x778784,0x49565d,8);
  const material=state.process==='wire'?0xb78a60:state.process==='contact'?0xc5aea3:state.process==='mechanism'?0x9caba8:state.process==='circuit'?0x7d9e8d:0x9ba69b;
  if(active)m.box(-8,y-3,8,6,30,2,[material,0x5d686a,0x39464d]);
  lens(11,24.1,13,8,4,active?0xa9d9b2:amber);
 }else if(kind==='cooler'){
  const wet=Math.max(0,Math.min(4,Number(state.charge)||0)),mode=state.mode;
  for(let i=0;i<4;i++)m.panels(-21+i*3.4,27.3,2.6,20,5,i<wet?0x8fc7cc:0x344953);
  m.panels(7,27.3,9,20,4,mode==='cooling'?0xa4dcc9:mode==='blocked'||mode==='dry'||mode==='warming'||mode==='overheat'?0xd49b72:0x374850);
 }else if(kind==='battery'){
  const charge=Math.max(0,Math.min(3,Number(state.charge)||0)),mode=state.mode;
  const color=mode==='discharging'?0xf1ba87:0x9fe5c2;
  for(const [i,x] of [-18,-1,16].entries()){const active=i<charge;m.panels(x-4,24,8,11,6,active?color:0x45535b);if(active)m.panels(x-3,24.7,6,14,2,mode==='discharging'?0xffdfaa:0xd9f5d9);}
  m.panels(-3,-.25,6,46,.8,mode==='charging'?0xb3e7b6:mode==='discharging'?0xf1ba87:0x6f7473);
 }else if(kind==='freight'){
  lens(-5,h*.28+1,19,10,3);
 }else if(kind==='crate'){
  lens(-4,h*.39+2.7,15,8,4);
 }else if(kind==='lamp'){
  m.box(-3.2,-3.2,6.4,6.4,32.5,5.5,[light,amber,amber]);
 }else if(kind==='turret'){
  // The head is a true rotating visual mesh in the local chart frame.
  const angle=(Number(state.aim)||0)-q*Math.PI/2,kick=state.shot?2.5:0,c=Math.cos(angle),s=Math.sin(angle);
  const local=(x,y,z)=>[x*c-y*s,x*s+y*c,z];
  const box=(x,y,w,h,z,H,colors)=>{
   const a=local(x,y,z),b=local(x+w,y,z),c=local(x+w,y+h,z),d=local(x,y+h,z),A=local(x,y,z+H),B=local(x+w,y,z+H),C2=local(x+w,y+h,z+H),D=local(x,y+h,z+H);
   m.quad(a,b,B,A,colors[1]);m.quad(b,c,C2,B,colors[2]);m.quad(c,d,D,C2,colors[1]);m.quad(d,a,A,D,colors[2]);m.quad(A,B,C2,D,colors[0]);
   for(const [p,t] of [[A,B],[B,C2],[C2,D],[D,A],[a,A],[b,B],[c,C2],[d,D]])m.line(p,t,C.ink);
  };
  box(-12-kick,-7,25,14,19,7,[0xad7e7e,0x5d4655,C.dark]);
  box(7-kick,-2.5,21,5,21,4,[C.steel,C.side,C.ink]);
  box(23-kick,-4,6,8,20,6,[0x706a72,C.dark,C.ink]);
  box(-9-kick,-2,4,4,26.2,.7,[amber,amber,amber]);
  if(state.shot)box(29-kick,-2,4,4,21,4,[0xffedc4,0xffd49a,0xffb76b]);
 }
 const rotate=data=>{const out=new Float32Array(data);if(q)for(let i=0;i<out.length;i+=7){const x=out[i],y=out[i+1];if(q===1){out[i]=-y;out[i+1]=x;}else if(q===2){out[i]=-x;out[i+1]=-y;}else{out[i]=y;out[i+1]=-x;}}return out;};
 return {vertices:rotate(m.vertices),lines:rotate(m.lines)};
}
