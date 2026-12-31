import {creatureHitTint} from './creature-motion.js';

// Four native silhouettes use the same PixelBrush and anchored foot as the
// original runner. Each is drawn in a facing-local plane so its anatomy turns
// with all four camera angles. No textures are allocated during an attack.
const ink=0x202130;
const P=(x,y)=>({x,y});
const mix=(a,b,t)=>[16,8,0].reduce((c,k)=>c|(Math.round((a>>k&255)*(1-t)+(b>>k&255)*t)<<k),0);
const shape=(g,color,pts,outline=true,alpha=1)=>{
  g.fillStyle(color,alpha).fillPoints(pts,true);
  if(outline)g.lineStyle(1.3,ink,.96).strokePoints(pts,true);
};
const line=(g,color,width,a,b,alpha=1)=>g.lineStyle(width,color,alpha).lineBetween(a.x,a.y,b.x,b.y);
const path=(g,color,width,pts,alpha=1)=>g.lineStyle(width,color,alpha).strokePoints(pts,false);
const ellipse=(g,p,w,h,color,outline=false,alpha=1)=>{
  g.fillStyle(color,alpha).fillEllipse(p.x,p.y,w,h);
  if(outline)g.lineStyle(1.3,ink,.96).strokeEllipse(p.x,p.y,w,h);
};
function pixel(g,p,color,width=1.6,height=1.6,alpha=1){g.fillStyle(color,alpha).fillRect(p.x-width/2,p.y-height/2,width,height);}
function gem(g,p,size,dark,bright,alpha=.9){
  ellipse(g,p,size*2.35,size*1.7,bright,false,.10*alpha);
  shape(g,dark,[P(p.x-size,p.y),P(p.x,p.y-size*.75),P(p.x+size,p.y),P(p.x,p.y+size*.7)],false);
  pixel(g,P(p.x-.7,p.y-.8),bright,1.6,1.6,alpha);
}
function context(g,hit,pose){
  const {time=0,direction={x:1,y:0},walkPhase=0,gait=0,attack=0,brace=0,dash=0,impact=hit?1:0}=pose;
  const len=Math.hypot(direction.x,direction.y)||1,a=P(direction.x/len,direction.y/len),n=P(-a.y,a.x);
  const bob=Math.abs(Math.sin(walkPhase))*gait*.9+Math.sin(time*.004)*.7*(1-gait);
  const tone=(color,strength=.65)=>creatureHitTint(color,impact,strength);
  const p=(u,v,z=0)=>P(a.x*u+n.x*v*.84,a.y*u+n.y*v*.72-z);
  return {g,p,tone,a,n,time,walkPhase,gait,attack,brace,dash,bob,impact};
}
function articulatedLegs(ctx,complete,colors,far){
  const {g,p,tone,n,walkPhase,gait,brace,dash}=ctx;
  for(const [u,v,span,z,phase] of complete){
    if((n.y*v<0)!==far)continue;
    const step=walkPhase+phase,advance=Math.cos(step)*span*.34*gait*(1-.82*brace),lift=Math.max(0,Math.sin(step))*3.7*gait*(1-.75*brace);
    const hip=p(u,v*.39,z),knee=p(u+advance*.5,v*.79,z*.56+lift),foot=p(u+advance-2.8*dash,v,lift);
    path(g,ink,colors.thickness??3.7,[hip,knee,foot]);
    line(g,tone(colors.shell),colors.width??2.3,hip,knee);
    line(g,tone(colors.edge),1.6,knee,foot);
    if(colors.thickness>=5){
      shape(g,tone(colors.shell),[P(knee.x-2,knee.y-2.6),P(knee.x+2.2,knee.y-2),P(knee.x+2.5,knee.y+1.5),P(knee.x-.7,knee.y+3)],true);
      line(g,tone(colors.edge),1.6,P(knee.x-1.6,knee.y-1.8),P(knee.x+1.1,knee.y-1.8));
      const toe=p(u+advance+3.3-2.8*dash,v,lift);line(g,ink,3.2,foot,toe);line(g,tone(colors.shell),1.6,foot,toe);
    }else line(g,ink,1.6,foot,p(u+advance+2.7-2.8*dash,v,lift));
  }
}
function spitter(ctx){
  const {g,p,tone,n,time,attack,bob}=ctx;
  const z=8+bob-attack*.7,bulge=.8+attack*1.7;
  const shell=tone(0x486657),shade=tone(0x334b4b),belly=tone(0x283a40),rim=tone(0x87a897),fluid=tone(mix(0x70b997,0xc4eaa0,attack));
  const legs=[];for(const side of [-1,1])for(let i=0;i<3;i++)legs.push([-8+i*8,side*(13+(i===1?2:0)),7,z,Math.PI*(i+(side===1?1:0))]);
  ellipse(g,P(1,2),34,14,0x121520,false,.47);articulatedLegs(ctx,legs,{shell:0x5c7069,edge:0xa2b198},true);
  // Long seed-bearing abdomen, paired translucent sacs and protective plates.
  const back=[p(-19,0,z+4),p(-13,-8,z+8),p(-5,-8,z+7),p(0,0,z+4),p(-5,8,z+7),p(-14,8,z+9)];
  shape(g,belly,back);shape(g,shade,[back[0],back[1],back[2],p(-7,0,z+2),back[4],back[5]],false);
  const sacs=[-1,1].sort((a,b)=>n.y*(a-b));
  for(const side of sacs){
    const s=p(-12,side*4.6,z+8+bulge);
    const w=14+bulge*1.8,h=17+bulge*1.2;
    ellipse(g,s,w,h,shade,true);
    ellipse(g,P(s.x-1.6,s.y-1.9),w*.78,h*.75,shell);
    ellipse(g,P(s.x-2,s.y-4),w*.56,h*.60,fluid,false,.78);
    ellipse(g,P(s.x+2,s.y+3),w*.34,h*.32,tone(0x426b5f),false,.85);
    path(g,rim,1.3,[P(s.x-w*.24,s.y-h*.27),P(s.x-w*.14,s.y-h*.38),P(s.x+w*.18,s.y-h*.33)]);
    for(let i=0;i<3;i++)pixel(g,P(s.x-2.3+i*2.5,s.y-1.7+Math.sin(time*.004+i)*2),tone(0xcce9bc),1.6,1.6,.72);
  }
  shape(g,shell,[p(-5,0,z+10),p(-2,-7,z+5),p(8,-5,z+4),p(12,0,z),p(8,5,z+4),p(-2,7,z+5)]);
  path(g,rim,1.6,[p(-2,-7,z+5),p(-5,0,z+10),p(-2,7,z+5)]);
  articulatedLegs(ctx,legs,{shell:0x5c7069,edge:0xa2b198},false);
  // A binocular head with an opening seed nozzle; visible even in profile.
  shape(g,belly,[p(6,-5,z+4),p(14,-4,z+3),p(18+attack*2,0,z+1),p(14,4,z+3),p(6,5,z+4)]);
  shape(g,shade,[p(6,-5,z+4),p(12,-4,z+5),p(16,0,z+4),p(12,4,z+5),p(6,5,z+4)],false);
  for(const side of [-1,1])if(n.y*side>-.4){
    const eye=p(12,side*3.4,z+3);gem(g,eye,2.1,0x70834d,tone(0xe4f6b6));
    path(g,rim,1.6,[p(12,side*2.7,z+1),p(16,side*(4.4+attack),z),p(19,side*2,z-1)]);
  }
  gem(g,p(17+attack*2,0,z+1),2+attack*1.2,0x5d845d,tone(0xe6ffc5),.5+attack*.5);
}
function skitter(ctx){
  const {g,p,tone,n,time,attack,brace,dash,bob}=ctx;
  const z=6+bob-dash*1.4-brace*1.2,belly=tone(0x3c344e),shell=tone(0x796487),edge=tone(0xbba5c4),tip=tone(mix(0x77c8cb,0xe5b2a1,attack));
  const legs=[];for(const side of [-1,1])for(let i=0;i<2;i++)legs.push([-6+i*9,side*(13+i*2),9,z+1,Math.PI*(i+(side===1?1:0))]);
  ellipse(g,P(1,1),30,10,0x11151f,false,.49);
  articulatedLegs(ctx,legs,{shell:0x796083,edge:0xbda2b5,thickness:3.2},true);
  // Slender curled tail and a triangular membrane stack. The silhouette is
  // lighter and shorter than either the spitter or the heavy ring-caster.
  const tail=p(-19,0,z+7+Math.sin(time*.009)*1.3),t2=p(-12,0,z+9);
  path(g,ink,4.2,[p(-6,0,z+2),t2,tail]);path(g,shell,2.7,[p(-6,0,z+2),t2,tail]);
  gem(g,tail,2.9,0x557c88,tip);
  for(const side of [-1,1]){
    const fin=[p(-13,side*1.6,z+3),p(-8,side*6,z+8),p(5,side*4.5,z+5),p(2,side,z)];
    shape(g,belly,fin);shape(g,shell,[fin[0],fin[1],fin[2],p(-2,side*2,z+4)],false);
    path(g,edge,1.2,[fin[0],fin[1],fin[2]]);
  }
  shape(g,shell,[p(-7,0,z+8),p(-2,-5,z+3),p(8,-4,z+4),p(13,0,z+2),p(8,4,z+4),p(-2,5,z+3)]);
  line(g,edge,1.4,p(-7,0,z+8),p(8,0,z+5));
  articulatedLegs(ctx,legs,{shell:0x796083,edge:0xbda2b5,thickness:3.2},false);
  // Pair of long sickle limbs exaggerates the locked pounce windup.
  for(const side of [-1,1].sort((a,b)=>n.y*(a-b))){
    const hip=p(8,side*2,z+4),knee=p(13+dash*2,side*(8+brace*3),z+5),claw=p(18+dash*4,side*(3+brace*3),z);
    path(g,ink,4.4,[hip,knee,claw]);path(g,edge,2.1,[hip,knee,claw]);
    line(g,tip,1.6,claw,p(20+dash*4,side*2,z-1));
    if(n.y*side>-.4)gem(g,p(9,side*3,z+5),2,0x58526e,tip);
  }
}
function bell(ctx){
  const {g,p,tone,n,time,attack,bob}=ctx;
  const z=10+bob-attack*2,belly=tone(0x493340),shell=tone(0x92666d),edge=tone(0xc7a08a),vivid=tone(mix(0xc58b79,0xffd498,attack));
  const legs=[];for(const side of [-1,1])for(let i=0;i<2;i++)legs.push([-7+i*14,side*16,8,z-1,(i+(side===1?1:0))*Math.PI]);
  ellipse(g,P(2,2),37,16,0x121520,false,.52);
  articulatedLegs(ctx,legs,{shell:0x72535e,edge:0xc2a08c,thickness:4.7,width:2.9},true);
  const capZ=z+10+Math.sin(time*.004)*.55+attack*2.3;
  const rimPoints=[p(-17,0,z+1),p(-13,-12,z+3),p(-2,-15,z+4),p(10,-12,z+1),p(16,0,z-1),p(10,12,z+1),p(-2,15,z+4),p(-13,12,z+3)];
  const crown=p(-3,0,capZ+4);
  shape(g,belly,rimPoints);
  // Layering individual sculpted stone plates gives a pear-shaped bell, not
  // a generic colored oval. Pulse visibly pushes the rim and luminous gills.
  for(let i=0;i<rimPoints.length;i++){
    const j=(i+1)%rimPoints.length;
    shape(g,tone(i<4?0x9b7475:0x795260),[rimPoints[i],rimPoints[j],crown],false);
    if(i%2===0)line(g,edge,1.4,rimPoints[i],crown,.8);
  }
  const topLeaf=[p(-10,0,capZ),p(-7,-5,capZ),p(-1,-6,capZ+3),p(5,-3,capZ),p(4,4,capZ),p(-4,6,capZ+1)];
  shape(g,shell,topLeaf);path(g,edge,1.5,[topLeaf[1],topLeaf[2],topLeaf[3]]);
  gem(g,p(-2,0,capZ+2),4,0x7d5855,vivid);
  articulatedLegs(ctx,legs,{shell:0x72535e,edge:0xc2a08c,thickness:4.7,width:2.9},false);
  for(const side of [-1,1])if(n.y*side>-.55){
    for(let i=0;i<3;i++)line(g,vivid,1.6,p(-7+i*5,side*(12+attack),z+2),p(-5+i*5,side*(11+attack),z-1),.6+attack*.4);
  }
  shape(g,belly,[p(9,-6,z+3),p(15,-3,z+2),p(17,0,z),p(15,3,z+2),p(9,6,z+3)]);
  for(const side of [-1,1])if(n.y*side>-.4)gem(g,p(14,side*3,z+2),2.6,0x886759,vivid);
}
function warden(ctx,pose){
  const {g,p,n,tone,time,attack,brace,bob}=ctx;
  const fury=pose.fury?1:0,z=10+bob-brace*1.5;
  const belly=tone(0x322c40),shell=tone(0x67516e),edge=tone(0xa388a2),dark=tone(0x483a53),vivid=tone(mix(fury?0xf0af6f:0x8cdeb8,0xffedb5,attack*.75));
  const legs=[];for(const side of [-1,1])for(let i=0;i<3;i++)legs.push([-16+i*13,side*(18+(i===1?4:0)),10,z+1,(i+(side===1?1:0))*Math.PI]);
  ellipse(g,P(3,3),54,23,0x11141f,false,.53);
  shape(g,belly,[p(-23,0,z+2),p(-13,-12,z+3),p(5,-14,z+3),p(19,-6,z+2),p(22,0,z),p(19,6,z+2),p(5,14,z+3),p(-13,12,z+3)]);
  articulatedLegs(ctx,legs,{shell:0x7a647a,edge:0xbfafb0,thickness:6,width:3.4},true);
  // Three layered armor lobes with faceted mineral plates and luminous seams.
  for(let i=0;i<3;i++){
    const u=-19+i*12,r=13+(i===1?3:0),zz=z+(i===1?4:1);
    const ridge=p(u+2,0,zz+11),body=[p(u-8,0,zz+4),p(u-4,-r,zz+2),p(u+6,-r*.87,zz+1),p(u+10,0,zz-1),p(u+6,r*.87,zz+1),p(u-4,r,zz+2)];
    shape(g,belly,body);shape(g,shell,[body[0],body[1],body[2],ridge,body[4],body[5]],false);
    shape(g,dark,[ridge,body[2],body[3],body[4]],false);
    shape(g,tone(0x826986),[p(u-5,0,zz+7),p(u-3,-r*.60,zz+6),p(u+1,-r*.22,zz+10),ridge],false);
    path(g,edge,1.6,[body[1],ridge,body[5]],.82);
    line(g,vivid,1.6,p(u-2,0,zz+8),ridge,.67+attack*.30);
    for(const side of [-1,1])if(n.y*side>-.5){
      line(g,vivid,1.6,p(u+1,side*r*.28,zz+6),p(u-1,side*r*.66,zz+4),.52+attack*.35);
    }
    gem(g,p(u+1,0,zz+10),3.1,0x526d6a,vivid,.7+attack*.3);
  }
  // Crown horns form an asymmetric narrow V, changing color in phase two.
  for(const side of [-1,1].sort((a,b)=>n.y*(a-b))){
    const u=side<0?-9:0;
    const root=p(u,side*8,z+12),horn=p(u-5,side*(13+fury*1.3),z+23+attack*2),spur=p(u+4,side*16,z+17);
    shape(g,belly,[root,horn,spur,p(u+5,side*9,z+11)]);
    shape(g,shell,[root,horn,p(u+1,side*12,z+17)],false);line(g,edge,1.6,root,horn,.8);
    pixel(g,horn,vivid,2.4,2.4,.78+attack*.2);
  }
  articulatedLegs(ctx,legs,{shell:0x7a647a,edge:0xbfafb0,thickness:6,width:3.4},false);
  const head=[p(3,-9,z+5),p(15,-11,z+5),p(20,-5,z+2),p(24,0,z-1),p(20,5,z+2),p(15,11,z+5),p(3,9,z+5)];
  shape(g,belly,head);shape(g,shell,[head[0],head[1],p(16,0,z+10),head[5],head[6]],false);
  path(g,edge,1.6,[head[0],p(16,0,z+10),head[6]]);
  for(const side of [-1,1].sort((a,b)=>n.y*(a-b))){
    const hinge=p(13,side*7,z+4),elbow=p(21,side*(12+attack*3),z+1),claw=p(27,side*(6+attack*2),z-2);
    shape(g,belly,[hinge,p(19,side*12,z+5),elbow,claw,p(22,side*7,z+1)]);
    path(g,edge,2.1,[hinge,elbow,claw]);line(g,vivid,1.6,elbow,p(25,side*(9+attack*2),z),.52+attack*.34);
    if(n.y*side>-.5){gem(g,p(17,side*6,z+6),3.1,0x695a64,vivid);pixel(g,p(20,side*3.4,z+4),vivid,1.6,1.6,.9);}
  }
  // A clearly visible chest core clenches before the fan release. Glow stays
  // part of the small source rather than a blanket oval on the chamber floor.
  gem(g,p(15,0,z+6),4+attack*1.8,0x6a626e,vivid,.85);
}

// The colony crusher is a low, excavating ram: overlapping mineral armour,
// blunt shovel mandibles and a vulnerable mantle between its hinge plates.
function crusher(ctx,pose){
  const {g,p,tone,n,attack,brace,dash,bob}=ctx;
  const expose=pose.exposed??0,fury=pose.fury?1:0,z=8+bob-brace*2-dash*2;
  const dark=tone(0x302b38),underside=tone(0x483a42),shell=tone(0x795b59),ridge=tone(0xa17b69),edge=tone(0xc29d80),hot=tone(mix(fury?0xf9a66c:0xbe805b,0xffe1ad,Math.max(attack*.9,expose)));
  const legs=[];for(const side of [-1,1])for(let i=0;i<3;i++)legs.push([-19+i*15,side*(21+(i===1?3:0)),9,z+2,(i+(side===1?1:0))*Math.PI]);
  ellipse(g,P(2,3),67,23,0x15141c,false,.57);
  articulatedLegs(ctx,legs,{shell:0x86675c,edge:0xbb987a,thickness:6.7,width:4.1},true);
  shape(g,dark,[p(-29,0,z),p(-22,-15,z+1),p(-2,-18,z+3),p(20,-15,z),p(29,0,z-2),p(20,15,z),p(-2,18,z+3),p(-22,15,z+1)]);
  shape(g,underside,[p(-22,0,z+7),p(-9,-12,z+8),p(14,-12,z+7),p(22,0,z+4),p(14,12,z+7),p(-9,12,z+8)]);
  // The mantle appears through the longitudinal split, not merely a colour swap.
  if(expose>.07){
    const center=[p(-10,0,z+7),p(0,-7*expose,z+9),p(12,0,z+10),p(0,7*expose,z+9)];
    shape(g,tone(0x9d6455),center);path(g,hot,2.4,[center[0],center[1],center[2],center[3]],expose);
    gem(g,p(2,0,z+10),4+expose*2,tone(0xb67354),hot,expose);
  }
  for(const side of [-1,1].sort((a,b)=>n.y*(a-b))){
    for(let i=0;i<2;i++){
      const u=-19+i*14,sv=side*(3+expose*(i?8:4)),r=side*(17+(i?1:0)+expose*3);
      const a=p(u-10,sv,z+8),b=p(u-7,r*.82,z+5),c=p(u+6,r,z+6),d=p(u+11,r*.55,z+7),e=p(u+8,sv,z+9),top=p(u-1,side*(7+expose*6),z+14+(i?1:0));
      shape(g,shell,[a,b,c,d,e]);shape(g,ridge,[a,b,top,e],false);shape(g,underside,[top,c,d,e],false);
      path(g,edge,1.8,[b,top,e]);line(g,dark,1.6,top,c);
      line(g,hot,1.6,p(u+5,side*(8+expose*6),z+11),e,.65+attack*.32);
      for(let j=0;j<2;j++)pixel(g,p(u-6+j*4,side*(10+expose*4),z+10),tone(0x493e43),2.1,1.6,.8);
    }
  }
  articulatedLegs(ctx,legs,{shell:0x86675c,edge:0xbb987a,thickness:6.7,width:4.1},false);
  const brow=[p(3,-11,z+5),p(17,-13,z+5),p(22,-6,z+3),p(27,0,z+1),p(22,6,z+3),p(17,13,z+5),p(3,11,z+5)];
  shape(g,underside,brow);shape(g,shell,[brow[0],brow[1],p(16,0,z+10),brow[5],brow[6]],false);path(g,edge,1.6,[brow[1],p(16,0,z+10),brow[5]]);
  for(const side of [-1,1].sort((a,b)=>n.y*(a-b))){
    const v=side*(10+brace*3-expose*2),tip=26+dash*4+brace*2;
    const jaw=[p(12,side*8,z+5),p(19,v,z+7),p(tip,v+side*2,z+2),p(tip+3,v-side*6,z),p(20,side*4,z+1)];
    shape(g,dark,jaw);shape(g,ridge,[jaw[0],jaw[1],jaw[2],p(tip-4,v-side*3,z+3),jaw[4]],false);
    path(g,edge,2,[jaw[1],jaw[2],jaw[3]]);
    if(n.y*side>-.5){pixel(g,p(19,side*6,z+4),hot,3.2,1.6,.95);pixel(g,p(17,side*5,z+4),tone(0x503c46),1.6,2.4);}
  }
}
// Tall, tripod-like geological crawler: its quartz organ focuses vibration
// into a spot on the ground, unlike the bell's self-centred pulse.
function spindle(ctx){
 const {g,p,tone,n,attack,bob,time}=ctx;
 const z=8+bob,inkLight=tone(0x9bacc3),shell=tone(0x575671),dark=tone(0x373645),bright=tone(mix(0xb7b5ee,0xffd49f,attack));
 const legs=[];for(const side of [-1,1])for(let i=0;i<2;i++)legs.push([-7+i*14,side*(15+i*2),8,z-1,(i+(side===1?1:0))*Math.PI]);
 ellipse(g,P(0,2),39,14,0x15151c,false,.45);
 articulatedLegs(ctx,legs,{shell:0x625e7b,edge:0xa7a4c0,thickness:3.3},true);
 shape(g,dark,[p(-14,0,z),p(-8,-9,z+3),p(8,-8,z+3),p(14,0,z),p(8,8,z+3),p(-8,9,z+3)]);
 const top=p(-4,0,z+24+attack*4),base=p(-2,0,z+7);
 for(const side of [-1,1].sort((a,b)=>n.y*(a-b))){
   const leaf=[p(-10,side*3,z+5),p(-8,side*(11+attack*2),z+16),p(-5,side*7,z+25+attack*4),top,p(4,side*4,z+10),base];
   shape(g,shell,leaf);shape(g,tone(0x777795),[leaf[0],leaf[1],leaf[2],top,base],false);path(g,inkLight,1.6,[leaf[1],leaf[2],top]);
   for(let i=0;i<3;i++)line(g,bright,1.6,p(-7+i*2,side*(7+i),z+9+i*3),p(-5+i*2,side*(9+i),z+10+i*3),.5+attack*.4);
 }
 gem(g,top,3.8+attack,0x6a587c,bright,.65+attack*.3);
 articulatedLegs(ctx,legs,{shell:0x625e7b,edge:0xa7a4c0,thickness:3.3},false);
 shape(g,dark,[p(6,-6,z+5),p(13,-4,z+3),p(17,0,z+2),p(13,4,z+3),p(6,6,z+5)]);
 for(const side of [-1,1])if(n.y*side>-.5){gem(g,p(12,side*3,z+4),2.3,0x6a6488,bright);path(g,inkLight,1.6,[p(10,side*3,z+4),p(15,side*9,z+7+Math.sin(time*.006)*.5),p(19,side*9,z+10)]);}
}
// A low shale carapace with a shovel-shaped head. The warning flattens it
// into the host rock, then actual travel drives the dust and emerging mound.
function burrower(ctx){
 const {g,p,tone,n,attack,bob,dash,brace}=ctx;
 const z=5+bob-3.5*Math.max(dash,brace*.7),shell=tone(0x80695d),dark=tone(0x433e49),edge=tone(0xbf9a78),under=tone(0x2d303a);
 ellipse(g,P(0,2),38,15,0x15151c,false,.46);
 if(dash>.65){
  const mound=[p(-19,0,0),p(-12,-10,2),p(4,-11,5),p(18,0,7),p(8,10,3),p(-12,10,1)];
  shape(g,dark,mound);shape(g,shell,[mound[0],mound[1],mound[2],mound[3],p(0,2,2)],false);path(g,edge,1.8,[mound[1],mound[2],mound[3]],.8);return;
 }
 const legs=[];for(const side of [-1,1])for(let i=0;i<3;i++)legs.push([-11+i*9,side*(12+i),8,z,(i+(side===1?1:0))*Math.PI]);
 articulatedLegs(ctx,legs,{shell:0x79675c,edge:0xb39c84,thickness:3.7},true);
 shape(g,under,[p(-21,0,z),p(-16,-9,z+3),p(8,-10,z+3),p(19,0,z+2),p(8,10,z+3),p(-16,9,z+3)]);
 for(let i=0;i<4;i++){const u=-16+i*7,top=p(u,0,z+9+(i%2));
  const plate=[p(u-5,-8,z+3),p(u+3,-9,z+3),p(u+7,0,z+2),p(u+3,9,z+3),p(u-5,8,z+3),top];
  shape(g,dark,plate);shape(g,shell,[plate[0],plate[1],plate[2],top],false);path(g,edge,1.6,[plate[0],top,plate[1]]);
 }
 articulatedLegs(ctx,legs,{shell:0x79675c,edge:0xb39c84,thickness:3.7},false);
 shape(g,shell,[p(10,-8,z+3),p(19,-6,z+3),p(25,0,z-1),p(19,6,z+3),p(10,8,z+3),p(13,0,z+7)]);
 for(const side of [-1,1])if(n.y*side>-.4){gem(g,p(17,side*4,z+3),2.2,0x654a46,tone(0xe4b079));}
}
// The deep prism boss has a suspended geode crown, six radial facets and
// jointed supports. Its crown separates and lights each facet during a cast;
// after release the pale core remains exposed instead of disguising the opening.
function prism(ctx,pose){
 const {g,p,tone,n,bob,attack,time}=ctx,z=11+bob,exposed=pose.exposed??0,fury=pose.fury;
 const dark=tone(0x39384c),shell=tone(0x555e7d),edge=tone(0x9ca9d0),core=tone(fury?0xffbead:0xc2e6ef);
 ellipse(g,P(0,2),57,21,0x15151e,false,.52);
 const legs=[];for(const side of [-1,1])for(let i=0;i<3;i++)legs.push([-16+i*15,side*(19+(i===1?4:0)),9,z-2,(i+(side===1?1:0))*Math.PI]);
 articulatedLegs(ctx,legs,{shell:0x696b88,edge:0xa9aac4,thickness:5,width:3},true);
 shape(g,dark,[p(-25,0,z),p(-17,-14,z+4),p(13,-15,z+4),p(25,0,z+2),p(13,15,z+4),p(-17,14,z+4)]);
 const pivot=p(0,0,z+17+attack*3),tip=p(0,0,z+34+attack*5);
 shape(g,tone(0x7087aa),[p(-9,0,z+10),p(-7,-8,z+19),tip,p(7,8,z+19),p(9,0,z+10)]);
 gem(g,pivot,6+exposed*3,0x4e5e84,core,.85+exposed*.12);
 const petals=[];for(let i=0;i<6;i++){const angle=i*Math.PI/3,spread=13+exposed*11+attack*4,ux=Math.cos(angle)*spread,uy=Math.sin(angle)*spread;petals.push({ux,uy,i,sort:n.y*uy});}
 petals.sort((a,b)=>a.sort-b.sort);
 for(const {ux,uy,i} of petals){
  const w=Math.sin(i*Math.PI/3)*3,base=p(ux*.54,uy*.56,z+9),a=p(ux-4,uy+w,z+14),b=p(ux+3,uy-3,z+25+(i%2)*3+attack*4),c=p(ux+8,uy+3,z+18),d=p(ux+4,uy+w,z+8);
  shape(g,dark,[base,a,b,c,d]);shape(g,shell,[base,a,b,d],false);shape(g,tone(i%2?0x748abd:0x9ba6ca),[a,b,c,base],false);
  path(g,edge,1.6,[a,b,c]);gem(g,b,2.4+attack*.8,0x6675a0,core,.55+attack*.4);
 }
 articulatedLegs(ctx,legs,{shell:0x696b88,edge:0xa9aac4,thickness:5,width:3},false);
 shape(g,dark,[p(11,-9,z+5),p(23,-5,z+4),p(28,0,z+2),p(23,5,z+4),p(11,9,z+5)]);
 for(const side of [-1,1])if(n.y*side>-.5)gem(g,p(23,side*4,z+5),2.6,0x58638b,core);
 if(exposed>.1)gem(g,pivot,5+exposed*2,0x7d8ba6,core,.90);
}
// Low, rounded mineral-grey plates and tactile feathery feelers: a small
// detritivore, not a reskinned predatory beetle. Feeding lowers the head.
function lamellid(ctx,pose){
 const {g,p,tone,n,bob,time}=ctx,z=4+bob,feed=pose.forage?1:0;
 const dark=tone(0x31464b),shell=tone(0x647d79),rim=tone(0xb3ba9c),under=tone(0x25383d),legs=[];
 for(const side of [-1,1])for(let i=0;i<4;i++)legs.push([-11+i*6,side*(10+(i===1?2:0)),5,z,(i+(side===1?1:0))*Math.PI]);
 ellipse(g,P(0,2),30,12,0x151d22,false,.4);articulatedLegs(ctx,legs,{shell:0x647d79,edge:0x9ca99a,thickness:2.8,width:1.6},true);
 shape(g,under,[p(-16,0,z),p(-12,-7,z+1),p(9,-7,z+1),p(15,0,z),p(9,7,z+1),p(-12,7,z+1)]);
 for(let i=0;i<5;i++){const u=-12+i*5,w=6+Math.sin(i*Math.PI/4)*2,crest=z+5+Math.sin(i*Math.PI/4)*3;
  const a=p(u-3,-w,z+1),b=p(u+3,-w,z+1),c=p(u+5,0,crest),d=p(u+3,w,z+1),e=p(u-3,w,z+1),f=p(u-2,0,crest);
  shape(g,dark,[a,b,c,d,e,f]);shape(g,shell,[a,b,c,f],false);path(g,rim,1.6,[a,f,e],.85);
 }
 articulatedLegs(ctx,legs,{shell:0x647d79,edge:0x9ca99a,thickness:2.8,width:1.6},false);
 const head=z+2-feed*3;shape(g,shell,[p(9,-5,head),p(15,-4,head),p(18,0,head-1),p(15,4,head),p(9,5,head)]);
 for(const side of [-1,1])if(n.y*side>-.65){
  const a=p(15,side*3,head),b=p(19,side*6,head+2),c=p(23,side*(7+Math.sin(time*.008+side)*.9),head+1-feed*3);
  path(g,dark,2.4,[a,b,c]);path(g,rim,1.6,[a,b,c]);pixel(g,p(15,side*3,head+1),tone(0xc9d4b8));
 }
}
export function drawSpecialCaveCreature(g,hit,pose){
  if(!['spitter','skitter','bell','spindle','warden','crusher','burrower','prism','lamellid'].includes(pose.species))return false;
  const ctx=context(g,hit,pose);
  if(pose.species==='lamellid')lamellid(ctx,pose);
  else if(pose.species==='spitter')spitter(ctx);
  else if(pose.species==='skitter')skitter(ctx);
  else if(pose.species==='bell')bell(ctx);
  else if(pose.species==='spindle')spindle(ctx);
  else if(pose.species==='crusher')crusher(ctx,pose);
  else if(pose.species==='burrower')burrower(ctx);
  else if(pose.species==='prism')prism(ctx,pose);
  else warden(ctx,pose);
  return true;
}
