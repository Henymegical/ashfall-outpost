import {stemContactShadow} from './contact-shadow.js';
import {PixelBrush} from './pixel-brush.js';
import {lightPool,fitTerrainLight} from './atmosphere.js';

// One small stand at the edge of a cell. It stays a billboard throughout orbit.
export function caveGarden(scene,x,y,random){
  const {height,project}=scene.layout.relief;
  const z=height(x,y),wet=z< -8,dry=z>13;
  if(random()>(wet?.27:dry?.16:.13))return;
  const angle=random()*Math.PI*2;
  x+=Math.cos(angle)*17;y+=Math.sin(angle)*17;
  const view=scene.add.graphics(),g=new PixelBrush(view);
  g.opaqueRows=new Map();
  const form=random();
  let glow;
  if(dry||form<.48){g.fillStyle(0x0d111b,.28).fillEllipse(0,0,33,12);g.fillStyle(0x0e1219,.44).fillEllipse(0,0,21,6);}
  const sector=scene.layout.sector??1,room=sector>1&&scene.layout.rooms.find(r=>((x/64-.5-r.x)/r.rx)**2+((y/64-.5-r.y)/r.ry)**2<1.01);
  if(room?.kind==='nest'&&form<.68){
    // Abandoned shells along the colony edge; muted and clearly decorative.
    for(let i=0;i<4;i++){
      const u=(i-1.5)*7,v=i%2?2:-2,h=7+random()*5;
      g.fillStyle(0x161522,.4).fillEllipse(u,v,10,5);
      g.fillStyle(0x2a2637).fillEllipse(u,v-h*.4,9,h);
      g.fillStyle(sector===3?0x735b7f:0x735b65).fillEllipse(u-1,v-h*.55,6,h*.7);
      g.lineStyle(1.6,0xb3a0b1,.56).lineBetween(u-2,v-h*.8,u+1,v-h*.75);
    }
  }else if(room?.kind==='gallery'&&form<.65){
    // Ribbed fronds in deep galleries catch the cool light as a coherent stand.
    for(let i=-2;i<=2;i++){
      const u=i*5,h=9+random()*13;
      g.fillStyle(0x232e36).fillPoints([{x:i*2-2,y:0},{x:u-3,y:-h*.8},{x:u+1,y:-h},{x:u+4,y:-h*.5},{x:i*2+2,y:0}],true);
      g.fillStyle(0x426e70).fillPoints([{x:i*2-1,y:-1},{x:u-2,y:-h*.8},{x:u+1,y:-h},{x:u+2,y:-h*.45}],true);
      g.lineStyle(1.6,0xa0c9bb,.72).lineBetween(u+1,-h,i*2,0);
    }
  }else if(room?.kind==='vault'&&form<.62){
    // Small weathered mineral shelves, not a clickable crystal vein.
    for(let i=0;i<3;i++){
      const u=i*8-8,v=random()*4,h=4+random()*7;
      g.fillStyle(0x302a34).fillPoints([{x:u-5,y:v+2},{x:u-3,y:v-h},{x:u+5,y:v-h*.7},{x:u+7,y:v+1}],true);
      g.fillStyle(sector===2?0x9a7362:0x82749c).fillPoints([{x:u-3,y:v-h},{x:u+4,y:v-h*.7},{x:u+3,y:v-h*.24},{x:u-4,y:v}],true);
      g.lineStyle(1.6,sector===2?0xd4a679:0xbba4cf,.7).lineBetween(u-3,v-h,u+4,v-h*.7);
    }
  }else if(dry||form<.22){
    // Split shale with a narrow lit bevel.
    for(let i=0;i<4;i++){
      const u=i*6-10,v=random()*4-2,h=4+random()*(dry?14:6),tip=u+random()*6;
      g.fillStyle(dry?0x514653:0x394550).fillPoints([
        {x:u-4,y:v},{x:tip-2,y:v-h},{x:tip+2,y:v-h+2},{x:u+4,y:v+1}],true);
      g.fillStyle(0x292735).fillPoints([{x:u,y:v},{x:tip+2,y:v-h+2},{x:u+4,y:v+1}],true);
      g.lineStyle(1.6,dry?0x90746a:0x627779,.8).lineBetween(tip-2,v-h,tip+2,v-h+2);
    }
  }else if(form<.48){
    for(let i=-3;i<=3;i++){
      const h=7+random()*(wet?13:7),u=i*4;
      g.fillStyle(i%2?0x385452:0x496461).fillPoints([
        {x:i-2,y:0},{x:u,y:-h},{x:u+2,y:-h*.6},{x:i+2,y:0}],true);
      g.fillStyle(0x92b398,.8).fillRect(u,-h,2,3);
    }
  }else{
    glow=lightPool(scene,0,0,55,28,wet?0x6ab49f:0xba7990,.15,-9.5,'field');
    glow.lightRefresh=()=>{const p=project(x,y);glow.setPosition(p.x,p.y);fitTerrainLight(glow,x,y,55,42,height);};
    scene.caveVfx.fungi.push({glow,phase:random()*6.28});
    const stems=[0,-1,1].map(i=>({u:i*9,v:i===0?-2:1,h:6+random()*5+(i===0?6:0),w:7+random()*5}));
    for(const {u,v,w} of stems)for(const sh of stemContactShadow(u,v,w))g.fillStyle(0x0e1219,sh.alpha).fillEllipse(sh.x,sh.y,sh.w,sh.h);
    for(const {u,v,h,w} of stems){
      g.fillStyle(0x25212b).fillRect(u-2,v-h,5,h+1);
      g.fillStyle(wet?0x93aa94:0xb38d96).fillRect(u-1,v-h,2,h);
      g.fillStyle(wet?0x28484a:0x553749).fillEllipse(u,v-h,w+3,7);
      g.fillStyle(wet?0x59988f:0xb16c85).fillEllipse(u,v-h-2,w,6);
      g.fillStyle(wet?0xb5e1ba:0xffc7b0,.85).fillRect(u-w*.25,v-h-4,w*.35,2);
    }
  }
  view.occlusionSpans=g.actorSilhouette();
  (scene.caveDecor??=[]).push(view);
  view.orbitAnchor=()=>{
    const p=project(x,y);
    view.setPosition(p.x,p.y).setDepth(10000+p.y);
    if(glow?.visible)glow.lightRefresh();
  };
  view.orbitAnchor();
}
