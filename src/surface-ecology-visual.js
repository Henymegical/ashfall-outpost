import {PixelBrush} from './pixel-brush.js';
import {project} from './projection.js';
import {projectSurface,terrainLineClear} from '../shared/simulation/terrain.js';
import {surfaceProfile} from '../shared/simulation/surface-ecology.js';
import {nearCamera} from './render-culling.js';
import {creatureImpact} from './creature-motion.js';
import {placeActor} from './primitives.js';

import {INK,outline,stroke,hull} from './surface-creature-brush.js';
import {drawSurfaceMimic,mimicPose,mimicLashPoint,mimicTellSegments} from './surface-mimic-art.js';
const clamp=(v,l=0,h=1)=>Math.max(l,Math.min(h,v));
function runner(g,p,time,moving,charge,hit){
  g.fillStyle(0x171820,.48).fillEllipse(1,2,29,11);
  const walk=time*.025,bob=moving?Math.sin(walk)*.9:0;
  for(const s of [-1,1])for(let i=0;i<3;i++){
    const u=-7+i*6,phase=walk+i*2.35+s*2.9,stride=moving?Math.cos(phase)*5:0,lift=moving?Math.max(0,Math.sin(phase))*3:0;
    const a=p(u,s*3,5+bob),b=p(u+stride*.7,s*10,3+lift),c=p(u-3+stride,s*14,lift);
    stroke(g,a,b,INK,3.2);stroke(g,b,c,INK,3.2);stroke(g,a,b,0x697b7e,1.6);stroke(g,b,c,0xa0aea2,1.6);
  }
  const back=p(-5,0,6+bob),head=p(5,0,6+bob);
  g.fillStyle(INK).fillEllipse(back.x,back.y,21,14);
  g.fillStyle(hit?0xd39b83:0x405e60).fillEllipse(back.x,back.y-1.6,17,11);
  g.fillStyle(INK).fillEllipse(head.x,head.y,15,12);
  hull(g,p,-6,0,7+bob,18,14,hit?0xdf8e79:0x46656a,0x8db1a2,0x344c50);
  hull(g,p,5,0,7+bob,14,12,hit?0xe9a078:0x587269,0xa0bca5,0x354956);
  for(const u of [-9,-3,3]){
    const a=p(u,0,10+bob);g.fillStyle(0x99ceab).fillRect(a.x-1.6,a.y-1.6,3.2,1.6);
  }
  for(const v of [-1,1]){
    const eye=p(9,v*2.7,8+bob);
    g.fillStyle(charge?0xffba70:0xc2eed2).fillRect(eye.x-1,eye.y-1,2.4,2.4);
    const a=p(9,v*3,5+bob),b=p(15,v*(4+charge*4),4+bob),c=p(16,v*1.6,3+bob);
    stroke(g,a,b,INK,3.2);stroke(g,b,c,INK,3.2);stroke(g,a,b,0x9ca99b);
  }
}
function shellback(g,p,time,moving,charge,hit){
  g.fillStyle(0x171820,.55).fillEllipse(1,3,38,15);
  const gait=time*.011,bob=moving?Math.sin(gait)*1.3:0;
  for(const s of [-1,1])for(let i=0;i<3;i++){
    const u=-10+i*8,step=moving?Math.cos(gait+i*2.4+s*2.9)*4:0;
    const a=p(u,s*5,9+bob),b=p(u+step,s*12,4),c=p(u+step+3,s*16,0);
    stroke(g,a,b,INK,5);stroke(g,b,c,INK,4);stroke(g,a,b,0x605164,3.2);stroke(g,b,c,0xa08c88,1.6);
  }
  const palette=hit?0xdf947b:0x6d5866,body=p(-1,0,9+bob);
  g.fillStyle(INK).fillEllipse(body.x,body.y,37,26);
  g.fillStyle(0x524656).fillEllipse(body.x,body.y-2,33,23);
  g.fillStyle(0x735864).fillEllipse(body.x,body.y-6,29,18);
  hull(g,p,-9,0,9+bob,18,21,palette,0xa78a88,0x403744);
  hull(g,p,-1,0,14+bob,21,24,palette,0xa98f89,0x4c3f4e);
  hull(g,p,7,0,11+bob,17,19,palette,0xa88f87,0x4d3f4e);
  for(const u of [-7,0,7]){const a=p(u,0,17+bob);g.fillStyle(0x4d3c48).fillRect(a.x-2,a.y+1,5,2);g.fillStyle(charge?0xffbe70:0xd9a279).fillRect(a.x-1.6,a.y-1.6,3.2,1.6);}
  for(const u of [-8,-1,6]){
    const a=p(u-2,-5,15+bob),b=p(u+1,0,17+bob),c=p(u+3,4,13+bob);
    stroke(g,a,b,0xd6ac91);stroke(g,b,c,0x97706b);
  }
  const h=12+charge*2;
  hull(g,p,h,0,6+bob,11,11,0x42343e,0x8f6c68,0x312c39);
  for(const s of [-1,1]){
    const a=p(h+2,s*4,7+bob);g.fillStyle(charge?0xffcb70:0xf18a57).fillRect(a.x-1.6,a.y-1.6,3.2,2.4);
    stroke(g,p(h,s*4,5+bob),p(h+8,s*(6+charge*3),3),INK,4.2);stroke(g,p(h,s*4,5+bob),p(h+8,s*(6+charge*3),3),0xa07863,1.6);
  }
}
function bloom(g,time,charge,hit){
  g.fillStyle(0x161926,.48).fillEllipse(2,2,27,12);
  const sway=Math.sin(time*.004)*1.4;
  for(let i=0;i<5;i++){
    const a=i*2.39996,u=Math.cos(a),v=Math.sin(a)*.5;
    stroke(g,{x:0,y:-1},{x:u*12,y:v*10+2},INK,4.2);stroke(g,{x:0,y:-1},{x:u*12,y:v*10+2},0x685363,1.6);
  }
  g.fillStyle(INK).fillEllipse(0,-5,18,15);g.fillStyle(0x615263).fillEllipse(-1,-6,14,11);
  g.fillStyle(0x9e7782).fillEllipse(-2,-8,7,6);
  stroke(g,{x:0,y:0},{x:sway,y:-15},INK,8.5);stroke(g,{x:0,y:-2},{x:sway,y:-15},0x825c73,5.4);
  stroke(g,{x:-1,y:-3},{x:sway-1,y:-12},0xba9ca9,1.6);
  const z=-20,open=1+charge*.45;
  g.fillStyle(INK).fillEllipse(sway,z,23,17);g.fillStyle(0x724457).fillEllipse(sway,z,19,13);
  for(let i=0;i<5;i++){
    const a=i*Math.PI*2/5+time*.00024,ux=Math.cos(a),uy=Math.sin(a)*.72,nx=-uy,ny=ux*.72;
    const origin={x:sway,y:z},tip={x:sway+ux*15*open,y:z+uy*15*open-2};
    const p=[origin,{x:sway+ux*5+nx*8,y:z+uy*5+ny*7},{x:tip.x+nx*5,y:tip.y+ny*5},tip,{x:tip.x-nx*5,y:tip.y-ny*5},{x:sway+ux*5-nx*8,y:z+uy*5-ny*7}];
    outline(g,p,hit?0xefaa92:0x95657b);g.fillStyle(0x603e59).fillPoints([origin,p[2],p[3],p[4]],true);
    stroke(g,origin,tip,charge?0xffac79:0xc38ca0);
  }
  g.fillStyle(INK).fillEllipse(sway,z,14,10);
  for(let i=0;i<5;i++){const a=i*Math.PI*2/5+.3;g.fillStyle(charge?0xf9cf94:0xc2a08f).fillRect(sway+Math.cos(a)*5.5-1,z+Math.sin(a)*3.9-1,2.4,2.4);}
  g.fillStyle(charge?0xffb56c:0xdb8296,.8).fillEllipse(sway,z,8,6);
  g.fillStyle(charge?0xffe6ad:0xf0bfb4).fillRect(sway-1.6,z-1.6,3.2,3.2);
}

// A small air-skimming native hunts in packs. Broad leaf-like fins beat
// around a narrow, faceted body; its movement still follows terrain.
export function paintSurfaceGlider(g,p,time,moving,charge,hit){
  const phase=time*.026,beat=(moving?Math.sin(phase):Math.sin(time*.008)*.35),z=9+Math.abs(beat)*3-charge*2;
  g.fillStyle(0x171820,.38).fillEllipse(0,2,28,12);
  for(const s of [-1,1]){
    const base=p(-3,s*3,z+1),tip=p(-7,s*(15+beat*2),z+8+beat*7),end=p(-14,s*7,z+1),edge=p(6,s*5,z+1);
    outline(g,[base,edge,tip,end],hit?0xce9996:0x78959c);g.fillStyle(0x53727c).fillPoints([base,tip,end],true);
    stroke(g,base,tip,charge?0xffbd80:0xc2dddd,1.6);stroke(g,edge,tip,0x93bac1,1.6);
    const a=p(4,s*2,z),b=p(10,s*7,z-2),c=p(13,s*4,z-5);stroke(g,a,b,INK,3.2);stroke(g,b,c,INK,3.2);stroke(g,a,b,0x9daaaa,1.6);
  }
  hull(g,p,-5,0,z,18,8,hit?0xd39b83:0x6a728b,0xb7bdcf,0x394751);
  hull(g,p,6,0,z,10,8,0x596c78,0xaabdd0,0x394552);
  for(const s of [-1,1]){const e=p(8,s*2.7,z+1);g.fillStyle(charge?0xffc48d:0xc9f0e2).fillRect(e.x-1,e.y-1,2.4,2.4);stroke(g,p(7,s*3,z),p(14+charge*2,s*5,z-2),0x6d8093,2.2);}
}
// Ash-marsh predator: no big screen-space halo. Dorsal leaves spread before
// a locked directional strike, then a short living whip extends in world space.
export function paintSurfaceRoottrap(g,p,enemy,point,time,charge,pose,hit){
 const sway=Math.sin(time*.004)*1.2,core=hit?0xc78e82:0x8c8170;
 g.fillStyle(0x1b201d,.48).fillEllipse(0,2,36,13);
 for(let i=0;i<6;i++){
   const a=i*Math.PI/3,root={x:Math.cos(a)*13,y:Math.sin(a)*8};stroke(g,{x:0,y:-4},root,INK,4.2);stroke(g,{x:0,y:-4},root,0x66765e,2.2);
 }
 for(const s of [-1,1]){
   const top=p(-4,s*5,25+sway+charge*3),tip=p(-15,s*(12+charge*7),16+charge*4),base=p(3,s*2,5);
   outline(g,[base,p(-4,s*9,13),tip,top,p(5,s*7,19)],hit?0xbb9a83:0x6c886c);
   stroke(g,base,top,0xa1b09a,1.6);stroke(g,top,tip,0x98b888,1.6);
 }
 hull(g,p,-1,0,9,16,15,core,0xb0a08a,0x475547);
 const a=p(5,0,19);g.fillStyle(INK).fillEllipse(a.x,a.y,12,10);g.fillStyle(charge?0xeed8a0:0xc4b88e).fillEllipse(a.x,a.y-1,8,6);
 if(pose.attack>0){
   const range=surfaceProfile('roottrap').reach,dx=pose.x,dy=pose.y,len=Math.hypot(dx,dy)||1,reach=range*Math.sin(pose.attack*Math.PI/2);
   const points=[a];for(let i=1;i<=5;i++){const t=i/5;if(enemy.screenHeading)points.push(p(reach*t,0,5+Math.sin(t*Math.PI)*6));else{const v=projectSurface(enemy.x+dx/len*reach*t,enemy.y+dy/len*reach*t,5+Math.sin(t*Math.PI)*6);points.push({x:v.x-point.x,y:v.y-point.y});}}
   for(let i=1;i<points.length;i++){stroke(g,points[i-1],points[i],INK,5);stroke(g,points[i-1],points[i],0x9aa174,2.5);}
   const end=points.at(-1);g.fillStyle(0xe4c398).fillRect(end.x-2,end.y-2,4,4);
 }
}

function paintGrazer(g,p,time,moving,hit,feeding=false){
  const phase=time*.014,bob=moving?Math.sin(phase*2)*.7:Math.sin(time*.004)*.8;
  g.fillStyle(0x171820,.40).fillEllipse(0,3,33,13);
  for(const s of [-1,1])for(const u of [-9,7]){const stride=moving?Math.sin(phase+u+s*2)*4:0;const a=p(u,s*5,10+bob),b=p(u+stride,s*10,3),c=p(u+stride+2,s*11,0);stroke(g,a,b,INK,4);stroke(g,b,c,INK,3);stroke(g,a,b,0x929e83,2);}
  hull(g,p,-3,0,11+bob,23,17,hit?0xd59f8b:0x607a63,0xaab78c,0x354a45);
  for(const s of [-1,1]){const base=p(-7,s*3,13+bob),tip=p(-13,s*9,22+bob),tip2=p(-1,s*6,20+bob);outline(g,[base,tip,tip2],0x819d76);stroke(g,base,tip,0xc0c9a0,1.6);}
  const dip=feeding?2.4+Math.sin(time*.006)*.8:0,reach=feeding?2:0;
  hull(g,p,11+reach,0,5+bob-dip,12,10,0x8e9c82,0xc5c6a9,0x46584b);
  for(const s of [-1,1]){const e=p(15+reach,s*2.7,7+bob-dip);g.fillStyle(0xd0d5ab).fillRect(e.x-1,e.y-1,2.4,2.4);stroke(g,p(13+reach,s*2,5-dip),p(19+reach,s*5,3-dip),0xa8ba99,1.5);}
}
export function surfaceCreatureCharge(enemy,clock){
  return enemy.windupUntil>clock?clamp((clock-enemy.windupStart)/Math.max(1,enemy.windupUntil-enemy.windupStart)):0;
}
export function renderSurfaceCreature(view,point,enemy,time,clock=time){
  const visible=view.scene.volumeMode||nearCamera(view.scene,point.x,point.y,110);
  view.setPosition(point.x,point.y).setDepth(10000+point.y+.01).setVisible(visible);
  if(!visible)return;
  const moving=enemy.moving,charge=surfaceCreatureCharge(enemy,clock),impact=creatureImpact(enemy.flashUntil,clock);
  const pose=['mimic','roottrap'].includes(enemy.kind)?mimicPose(enemy,clock):{x:enemy.dx??-1,y:enemy.dy??0,attack:0};
  const d=enemy.screenHeading??project(pose.x,pose.y),len=Math.hypot(d.x,d.y)||1;
  const angle=Math.atan2(d.y,d.x),slot=Math.round(angle*16/Math.PI),frame=Math.floor(time/33);
  const key=[frame,slot,moving,Math.floor(charge*12),Boolean(impact),enemy.kind,enemy.phase==='forage'].join(':');
  if(view.surfacePose===key)return;view.surfacePose=key;
  if(enemy.kind==='raider'||!enemy.kind){
    const attack=charge||Math.max(0,1-(clock-(enemy.lastAttackAt??((enemy.attackAt??0)-1200)))/260);
    placeActor(view,point,null,impact>0,{time,impact,moving,direction:d,attack,...(view.scene.volumeMode&&Number.isFinite(enemy.walkPhase)?{walkPhase:enemy.walkPhase,gait:moving?1:0}:{})});return;
  }
  const g=new PixelBrush(view.clear()),ax=d.x/len,ay=d.y/len,nx=-ay,ny=ax;
  const p=(u,v,z)=>({x:ax*u+nx*v*.78,y:ay*u+ny*v*.68-z});
  const rate=enemy.kind==='shellback'?.011:enemy.kind==='grazer'?.014:enemy.kind==='glider'?.026:.025,travelTime=view.scene.volumeMode&&moving&&Number.isFinite(enemy.walkPhase)?enemy.walkPhase/rate:time;
  if(enemy.kind==='bloom')bloom(g,time,charge,impact>0);
  else if(enemy.kind==='grazer')paintGrazer(g,p,travelTime,moving,impact>0,enemy.phase==='forage');
  else if(enemy.kind==='shellback')shellback(g,p,travelTime,moving,charge,impact>0);
  else if(enemy.kind==='glider')paintSurfaceGlider(g,p,travelTime,moving,charge,impact>0);
  else if(enemy.kind==='roottrap')paintSurfaceRoottrap(g,p,enemy,point,time,charge,pose,impact>0);
  else if(enemy.kind==='mimic')drawSurfaceMimic(g,p,time,moving,charge,pose.attack,impact>0,(u,z)=>enemy.screenHeading?p(u,0,z):mimicLashPoint(enemy,pose,u,z,point));
  else runner(g,p,travelTime,moving,charge,impact>0);
}
export function drawSurfaceTell(effects,enemy,clock){
  if(!enemy.windupUntil||clock>=enemy.windupUntil)return;
  const amount=surfaceCreatureCharge(enemy,clock),profile=surfaceProfile(enemy.kind),radial=enemy.kind==='bloom';
  const g=new PixelBrush(effects),heading=Math.atan2(enemy.aimY??enemy.dy,enemy.aimX??enemy.dx),radius=profile.reach+3;
  const count=radial?9:3,step=radial?Math.PI*2/count:.37,center=radial?0:heading-step*Math.floor(count/2);
  const mimic=enemy.kind==='mimic',root=enemy.kind==='roottrap',half=root?Math.acos(profile.arc):0,segments=mimic?mimicTellSegments(enemy):root?Array.from({length:5},(_,i)=>({a:heading-half+i*half*.4,b:heading-half+(i+.72)*half*.4,radius:profile.reach})):Array.from({length:count},(_,i)=>({a:center+i*step,b:center+(i+.46)*step,radius}));
  for(const {a,b,radius} of segments){
    const start={x:enemy.x+Math.cos(a)*radius,y:enemy.y+Math.sin(a)*radius},end={x:enemy.x+Math.cos(b)*radius,y:enemy.y+Math.sin(b)*radius};
    // A ridge that blocks the locked lash is not a valid threat endpoint.
    if((mimic||root)&&(!terrainLineClear(enemy,start,9,9)||!terrainLineClear(enemy,end,9,9)))continue;
    const p=projectSurface(start.x,start.y,.3),q=projectSurface(end.x,end.y,.3);
    g.lineStyle(3.2,0xc9644e,.12+.17*amount).lineBetween(p.x,p.y,q.x,q.y);
    g.lineStyle(1.6,0xffbc82,.34+.43*amount).lineBetween(p.x,p.y,q.x,q.y);
  }
}
