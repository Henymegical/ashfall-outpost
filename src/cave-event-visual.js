import {drawCavePulse} from './cave-effects.js';
import {PixelBrush} from './pixel-brush.js';
import {lightPool} from './atmosphere.js';
import {cameraSettings} from './projection.js';
import {roomEventLocked,TRIAL_WINDUP,TRIAL_PULSE_RADIUS} from '../shared/simulation/cave-events.js';

// Four native silhouettes use the same pixel brush as the cave fauna and
// minerals. Only the little active core emits a local light; spent sites
// remain as readable husks instead of vanishing into the ground.
function draw(g,event,locked){
 const fill=(c,pts)=>g.fillStyle(c).fillPoints(pts.map(([x,y])=>({x,y})));
 const color=event.claimed?0x625e68:locked?0x956b63:event.color;
 const shadow=0x242431,outline=0x181c25,mid=0x5d4c59;
 g.fillStyle(0x171820,.44).fillEllipse(0,2,31,13);
 if(event.kind==='anomaly'){
  fill(outline,[[-20,-1],[-13,-11],[0,-14],[17,-8],[20,1],[9,9],[-8,10]]);
  fill(mid,[[-16,-3],[-10,-9],[0,-10],[13,-6],[15,1],[4,5],[-8,6]]);
  fill(0x2d3f43,[[-9,-2],[-3,-7],[6,-4],[10,0],[1,4],[-7,3]]);
  for(const [x,y,z] of [[-12,-4,12],[0,-6,32],[11,-1,18]]){fill(outline,[[x-5,y],[x-3,y-z*.7],[x+2,y-z],[x+6,y-z*.35],[x+4,y]]);fill(color,[[x-3,y-1],[x-1,y-z*.7],[x+2,y-z+3],[x+4,y-z*.3]]);}
  if(!event.claimed)g.lineStyle(1.6,color,.7).lineBetween(-12,-2,9,3).lineBetween(-4,-7,-9,6);
 }else if(event.kind==='pool'){
  fill(outline,[[-15,-3],[-10,-9],[2,-11],[13,-6],[15,2],[5,7],[-8,6]]);
  fill(0x55595d,[[-13,-3],[-8,-8],[2,-9],[12,-5],[13,1],[4,5],[-8,4]]);
  fill(event.claimed?0x333943:0x355d59,[[-9,-3],[-5,-6],[2,-7],[8,-3],[9,0],[2,3],[-7,2]]);
  for(const [x,y] of [[-11,-6],[-4,-13],[9,-7]]){g.lineStyle(2,mid).lineBetween(x,y+6,x,y);fill(color,[[x-3,y],[x,y-5],[x+3,y],[x+1,y+2]]);}
  if(!event.claimed){g.fillStyle(color,.9).fillRect(-6,-3,6,2).fillRect(2,0,4,2);}
 }else if(event.kind==='clutch'){
  for(const [x,y,h] of [[-10,-3,16],[0,-5,25],[9,-2,18]]){
   fill(outline,[[x-5,y],[x-8,y-h*.45],[x-6,y-h*.8],[x,y-h],[x+6,y-h*.85],[x+8,y-h*.4],[x+5,y+2]]);
   fill(mid,[[x-4,y],[x-6,y-h*.5],[x-4,y-h*.78],[x,y-h+2],[x+4,y-h*.73],[x+5,y-h*.38],[x+3,y]]);
   g.lineStyle(2,color).lineBetween(x-2,y-h*.66,x+2,y-h*.45).lineBetween(x+2,y-h*.45,x-1,y-h*.18);
   if(!event.claimed)g.fillStyle(color,.65).fillRect(x-2,y-h*.72,3,3);
  }
  g.lineStyle(2,0x77606a).lineBetween(-13,0,12,2).lineBetween(-7,1,-1,-5);
 }else{
  const heart=event.kind==='heart'||event.kind==='pocket';
  fill(shadow,[[-15,-1],[-13,-9],[-6,-15],[3,-12],[12,-15],[16,-6],[13,3],[-6,5]]);
  for(const [x,y,h,w] of (heart?[[-9,-3,13,5],[0,-5,34,10],[10,-5,19,6]]:[[-10,-3,16,5],[0,-7,26,6],[9,-2,20,5]])){
   fill(outline,[[x-w,y],[x-w,y-h*.6],[x,y-h],[x+w,y-h*.56],[x+w*.7,y+2]]);
   fill(mid,[[x-w+2,y-2],[x-w+2,y-h*.6],[x,y-h+3],[x+w-2,y-h*.5],[x+w*.5,y]]);
   fill(color,[[x-1,y-h+4],[x+w-2,y-h*.5],[x+1,y-4],[x-2,y-h*.3]]);
   if(!locked&&!event.claimed)g.lineStyle(1.6,0xffedc4,.85).lineBetween(x,y-h+4,x+1,y-h*.48);
  }
  if(heart&&!event.claimed)g.lineStyle(1.6,color,.6).lineBetween(-11,-9,-3,-14).lineBetween(4,-17,13,-8);
 }
 if(locked&&!event.claimed){g.fillStyle(0x3e3037).fillRect(-7,-3,14,4);g.fillStyle(0xc58b77).fillRect(-4,-2,8,2);}
}
export function paintRoomEvents(scene,events,enemies){
 scene.roomEventViews??=new Map();scene.roomEventMarkers=events;
 for(const event of events){
  let item=scene.roomEventViews.get(event.id);const locked=roomEventLocked(event,enemies),key=[cameraSettings.yaw,locked,event.claimed].join(':');
  if(!item?.view?.scene){item={view:scene.add.graphics(),light:lightPool(scene,0,0,29,25,event.color,.24,0,'source'),key:''};scene.roomEventViews.set(event.id,item);}
  if(item.key===key)continue;item.key=key;
  const p=scene.layout.relief.project(event.x,event.y),g=new PixelBrush(item.view.clear().setPosition(p.x,p.y));draw(g,event,locked);
  item.view.setDepth(10000+p.y+.12);item.light.setPosition(p.x,p.y-(event.kind==='pool'?3:13)).setDepth(item.view.depth+.03);item.light.setLightActive(!event.claimed&&!locked);
 }
}

export function paintTrialPulse(effects,layout,trial,clock){
 const t=trial?.active,p=t?.pulse;if(!p)return;
 drawCavePulse(effects,layout,{id:'trial:'+t.id,species:'spindle',x:p.x,y:p.y,pulseX:p.x,pulseY:p.y,pulseRadius:TRIAL_PULSE_RADIUS,pulseDuration:TRIAL_WINDUP,pulseAt:t.elapsed<p.deadline?clock+p.deadline-t.elapsed:0,pulseFlashAt:t.elapsed<p.flashUntil?clock+p.flashUntil-t.elapsed:0},clock);
}
