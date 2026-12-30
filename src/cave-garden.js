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
  if(dry||form<.22){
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
