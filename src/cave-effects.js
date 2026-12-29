import {project} from './projection.js';
import {PixelBrush} from './pixel-brush.js';
import {lightPool} from './atmosphere.js';

const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const mix=(p,q,t)=>({x:lerp(p.x,q.x,t),y:lerp(p.y,q.y,t)});
const polygon=(g,points,color,alpha=1)=>g.fillStyle(color,alpha).fillPoints(points,true);
const norm=(x,y)=>{const d=Math.hypot(x,y)||1;return {x:x/d,y:y/d};};

// The visual phases are the same in solo and network play; damage still uses
// the authoritative simulation clock and radii, not these effects.
export function caveVentState(time,offset=0){
  const phase=(((time+offset)%4500)+4500)%4500/4500;
  return {phase,warning:phase>=.46&&phase<=.72,hot:phase>.72,
    buildup:clamp((phase-.46)/.26),eruption:clamp((phase-.72)/.28)};
}
export function caveAttackProgress(time,deadline,duration){
  return clamp(1-(deadline-time)/duration);
}
export function caveAttackPath(layout,x,y,dx,dy,length){
  const d=norm(dx,dy);let range=0;
  for(let n=4;n<=length;n+=4){if(layout?.open&&!layout.open(x+d.x*n,y+d.y*n,3))break;range=n;}
  return {a:project(x,y),b:project(x+d.x*range,y+d.y*range),range};
}

export function paintVentMouth(brush,p){
  const rim=[[-30,2],[-25,-8],[-14,-13],[-4,-9],[10,-15],[26,-7],[30,4],[12,11],[-8,10],[-21,7]];
  brush.fillStyle(0x3e3540).fillPoints(rim.map(([x,y])=>({x:p.x+x,y:p.y+y})),true);
  brush.fillStyle(0x181b24).fillPoints(rim.map(([x,y])=>({x:p.x+x*.72,y:p.y+y*.68})),true);
  brush.fillStyle(0x13151c).fillEllipse(p.x,p.y,29,10);
  brush.lineStyle(1.6,0x81706e,.65).lineBetween(p.x-21,p.y-7,p.x-8,p.y-10);
  brush.lineBetween(p.x+8,p.y-12,p.x+20,p.y-6);
  for(const [x,y,w] of [[-21,6,6],[12,8,7],[20,-3,4],[-5,9,5]]){
    brush.fillStyle(0x544852).fillRect(p.x+x,p.y+y,w,2);
  }
}
function radiusArc(g,x,y,r,start,end,color,alpha,width){
  const points=[];for(let i=0;i<=12;i++){
    const a=lerp(start,end,i/12);points.push(project(x+Math.cos(a)*r,y+Math.sin(a)*r));
  }
  g.lineStyle(width,color,alpha).strokePoints(points,false);
}

export function drawCaveVent(g,vent,time){
  const state=caveVentState(time,vent.offset),p=project(vent.x,vent.y);
  const {phase,hot,warning,buildup,eruption}=state;
  const color=hot?0xe2a276:warning?0xd4b68a:0x91aba4;
  // At idle there are only a few faint threads. Warm edges and a thin stream
  // signal the coming eruption before the damage radius becomes active.
  const intensity=hot?1:warning?.24+.40*buildup:.11;
  if(warning||hot){
    const pulse=.55+.45*Math.sin(time*.015);
    for(let i=0;i<4;i++)radiusArc(g,vent.x,vent.y,42,i*Math.PI/2+.09,(i+1)*Math.PI/2-.16,
      color,hot?.56:.19+.32*buildup*pulse,hot?2.3:1.55);
    g.fillStyle(color,hot?.15:.04+buildup*.06).fillEllipse(p.x,p.y,71,35);
  }
  const count=hot?20:warning?11:4;
  const height=hot?47:warning?7+24*buildup:8;
  for(let i=0;i<count;i++){
    const age=((time*(hot?.0016:.0010)+i/count+vent.offset*.001)%1);
    const sway=Math.sin(i*2.39+age*4.4)*((hot?7+age*19:1.8+age*3));
    const x=p.x+sway,y=p.y-age*height;
    const alpha=(1-age)*intensity*(hot?.46:.41);
    g.fillStyle(color,alpha).fillEllipse(x,y,hot?5+age*15:2+age*4,hot?3+age*9:2+age*3);
    if((i%3===0)&&age<.8)g.fillStyle(hot?0xf9d1a2:0xbad0ba,alpha*.85).fillRect(x,y,1.8,1.8);
  }
  if(hot&&eruption<.22){
    g.fillStyle(0xffdaae,(1-eruption/.22)*.35).fillEllipse(p.x,p.y-9,24,12);
  }
  return state;
}
export function drawCaveAttack(g,layout,enemy,time,kind){
  const spore=kind==='spore',deadline=spore?enemy.windup:enemy.charge;
  if(!deadline)return;
  const x=enemy.x,y=enemy.y,dx=spore?(enemy.aimX??enemy.aim?.x??0):(enemy.headingX??enemy.heading?.x??0),
    dy=spore?(enemy.aimY??enemy.aim?.y??0):(enemy.headingY??enemy.heading?.y??0);
  const color=spore?0xacd7a2:0xed975f,bright=spore?0xd4edbc:0xffcb92;
  const phase=caveAttackProgress(time,deadline,spore?850:520);
  const {a,b,range}=caveAttackPath(layout,x,y,dx,dy,spore?80:90);
  const u=norm(b.x-a.x,b.y-a.y),n={x:-u.y,y:u.x};
  const p=(t,w)=>{const v=mix(a,b,t);return {x:v.x+n.x*w,y:v.y+n.y*w};};
  if(time<deadline){
    // Soft, narrow ground wedge + travelling chevrons, not an unexplained line.
    const width=spore?8:11;
    polygon(g,[p(0,-3),p(.83,-width),p(1,0),p(.83,width),p(0,3)],color,.075+phase*.12);
    if(range>8)for(let i=0;i<3;i++){
      const t=.32+i*.26,lead=(t+phase*.24)%1;
      const spread=width*(.37+lead*.46),opacity=.23+phase*.55;
      const v1=p(Math.max(0,lead-.13),-spread),v2=p(lead,0),v3=p(Math.max(0,lead-.13),spread);
      g.lineStyle(1.8,bright,opacity).strokePoints([v1,v2,v3],false);
    }
    // A compact charge at the source gives a clear rising wind-up.
    g.fillStyle(color,.10+phase*.12).fillEllipse(a.x,a.y-7,18+phase*12,10+phase*6);
    if(spore)for(let i=0;i<7;i++){
      const t=(time*.002+i/7)%1;
      const pos=p(t*.45,Math.sin(i*2.8+t*4)*(2+phase*5));
      g.fillStyle(bright,(1-t)*(.26+phase*.48)).fillRect(pos.x,pos.y-8-t*5,1.8,1.8);
    }
    else{
      for(let i=0;i<3;i++)radiusArc(g,x,y,12+phase*8,i*Math.PI*2/3,(i+1)*Math.PI*2/3-.17,color,.27+phase*.38,1.5);
    }
  }else if(!spore&&time-deadline<280){
    // During the actual dash, angular dust kicks trail the moving creature.
    for(let i=0;i<5;i++){
      const t=(time*.005+i/5)%1,back=6+t*25;
      const v={x:a.x-u.x*back+n.x*Math.sin(i*4)*6,y:a.y-u.y*back+n.y*Math.sin(i*4)*6};
      g.fillStyle(color,(1-t)*.24).fillEllipse(v.x,v.y,4+t*8,2+t*3);
    }
  }
}

export function drawCaveSpore(g,spore,time,layout){
  const p=project(spore.x,spore.y),d=norm(spore.dx??0,spore.dy??0),u=norm(project(d.x,d.y).x,project(d.x,d.y).y),
    n={x:-u.y,y:u.x};
  // Detached motes trail the projectile along the actual travel direction.
  for(let i=0;i<7;i++){
    const t=i/7,back=3+t*29;
    if(layout?.open&&!layout.open(spore.x-d.x*back,spore.y-d.y*back,2))break;
    const v=Math.sin(time*.012+i*2.7)*(1+t*4);
    g.fillStyle(0x93bd83,(1-t)*.24).fillEllipse(p.x-u.x*back+n.x*v,p.y-9-u.y*back+n.y*v,4+t*7,3+t*4);
  }
  g.fillStyle(0x91bd8e,.22).fillEllipse(p.x,p.y-9,19,12);
  g.fillStyle(0xa6ce9a,.68).fillEllipse(p.x,p.y-9,9,6);
  g.fillStyle(0xd0efb9,.94).fillEllipse(p.x,p.y-9,5,4);
  g.fillStyle(0xebf4d0,.86).fillRect(p.x+u.x*2-1,p.y-10+u.y*2,2,2);
}

export function createCaveExit(scene,exit){
  const p=project(exit.x,exit.y+32),floor=project(exit.x,exit.y-6);
  // Fill the omitted south-wall edge, aligned with the actual isometric
  // wall tangent. The silhouette is a recess cut into the same rock wall.
  const view=scene.add.graphics({x:p.x,y:p.y}).setDepth(10000+p.y+1);
  const g=new PixelBrush(view);
  const pt=(x,z)=>{const a=project(x,0);return {x:a.x,y:a.y+z};};
  const poly=(color,arr,alpha=1)=>g.fillStyle(color,alpha).fillPoints(arr.map(([x,z])=>pt(x,z)),true);
  // Jagged side shoulders merge with the existing adjacent cave cliffs.
  poly(0x302a34,[[-34,2],[-34,-31],[-24,-39],[-14,-35],[-9,-27],[-14,-17],[-14,0]]);
  poly(0x443a44,[[-34,-31],[-24,-39],[-14,-35],[-17,-24],[-25,-15],[-34,-12]]);
  poly(0x322c37,[[34,2],[34,-32],[24,-38],[13,-34],[8,-27],[14,-15],[14,0]]);
  poly(0x49404a,[[34,-32],[24,-38],[13,-34],[16,-24],[25,-18],[34,-14]]);
  // The actual passage is a narrow black fissure behind a broken ceiling lip.
  poly(0x11131b,[[-14,0],[-14,-17],[-9,-27],[-5,-32],[3,-29],[8,-27],[14,-15],[14,0]]);
  poly(0x39313c,[[-25,-36],[-14,-35],[-5,-32],[3,-29],[13,-34],[24,-38],[19,-27],[9,-21],[4,-23],[-4,-25],[-12,-22],[-19,-26]]);
  // Tiny amber lamp on the wall and a warm, shallow spill at the threshold.
  const lamp=pt(21,-13);
  g.fillStyle(0x201e24).fillRect(lamp.x-2,lamp.y-3,6,9);
  g.fillStyle(0xe4ac70).fillRect(lamp.x-1,lamp.y-2,4,5);
  g.fillStyle(0xffdb9c).fillRect(lamp.x,lamp.y-1,2,2);
  poly(0xb78a60,[[-9,0],[-7,-3],[7,-3],[10,0]],.62);
  const glow=lightPool(scene,floor.x,floor.y+5,91,40,0xe3a05e,.64,-8.6);
  const label=scene.add.text(floor.x,floor.y-28,'[E]  НА ПОВЕРХНОСТЬ',{fontFamily:'monospace',fontSize:'12px',color:'#f9ce94',backgroundColor:'#221b20',padding:{x:5,y:3}}).setOrigin(.5).setDepth(20001).setVisible(false);
  return {view,glow,label,exit};
}
export function createCaveSignal(scene,p,id){
  const view=scene.add.graphics({x:p.x,y:p.y}).setDepth(10000+p.y);
  const amber=lightPool(scene,p.x,p.y,82,39,0xd7b47b,.46,-8.7);
  const green=lightPool(scene,p.x,p.y,75,31,0x7abfaa,0,-8.7);
  return {view,amber,green,id,p};
}
export function updateCaveEnvironment(scene,time,completed=new Set()){
  const env=scene.caveVfx;if(!env)return;
  if(env.exit){
    const {view,glow,label,exit}=env.exit;
    glow.setAlpha(.73+.07*Math.sin(time*.002));
    const near=scene.position&&Math.hypot(scene.position.x-exit.x,scene.position.y-exit.y);
    label.setVisible(typeof near==='number'&&near<120);
    const actor=scene.position&&project(scene.position.x,scene.position.y);
    view.setAlpha(actor&&Math.abs(actor.x-view.x)<25&&actor.y<view.y+9&&actor.y>view.y-32?.48:1);
  }
  for(const {view,amber,green,id} of env.signals){
    const active=completed.has(id),pulse=.5+.5*Math.sin(time*.004+id*.83);
    amber.setAlpha(active?0:.32+.15*pulse);green.setAlpha(active?.31:0);
    view.clear();
    const g=new PixelBrush(view);
    const color=active?0x7dbfa5:0xe6b77c;
    g.fillStyle(0x191925,.75).fillEllipse(0,1,25,11);
    g.fillStyle(0x453e45).fillRect(-7,-17,14,18);
    g.fillStyle(0x80716e).fillRect(-5,-15,10,9);
    g.fillStyle(0x292831).fillRect(-4,-14,8,6);
    g.fillStyle(color).fillRect(-3,-13,6,4);
    if(active)g.fillStyle(0xbde5bf).fillRect(-1,-12,2,2);
    else{
      g.fillStyle(color,.35+pulse*.5).fillRect(-1,-22,2,6);
      g.lineStyle(1.6,color,.14+pulse*.38).strokeEllipse(0,-19,10+pulse*10,5+pulse*5);
    }
  }
  for(const f of env.fungi)f.glow.setAlpha(.13+.055*Math.sin(time*.0016+f.phase));
}