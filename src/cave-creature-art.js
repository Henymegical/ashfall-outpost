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

export function drawSpecialCaveCreature(g,hit,pose){
  if(!['spitter','skitter','bell','warden'].includes(pose.species))return false;
  const ctx=context(g,hit,pose);
  if(pose.species==='spitter')spitter(ctx);
  else if(pose.species==='skitter')skitter(ctx);
  else if(pose.species==='bell')bell(ctx);
  else warden(ctx,pose);
  return true;
}
