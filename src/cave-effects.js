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
  const floor=project(exit.x,exit.y-6);
  const glow=lightPool(scene,floor.x,floor.y+5,73,28,0xc3a17a,.29,-8.6);
  const label=scene.add.text(floor.x,floor.y-28,'[E]  НА ПОВЕРХНОСТЬ',{fontFamily:'monospace',fontSize:'12px',color:'#f9ce94',backgroundColor:'#221b20',padding:{x:5,y:3}}).setOrigin(.5).setDepth(20001).setVisible(false);
  return {glow,label,exit};
}
export function updateCaveEnvironment(scene,time){
  const env=scene.caveVfx;if(!env)return;
  if(env.exit){
    const {glow,label,exit}=env.exit;
    glow.setAlpha(.29);
    const near=scene.position&&Math.hypot(scene.position.x-exit.x,scene.position.y-exit.y);
    label.setVisible(typeof near==='number'&&near<120);
  }
  for(const f of env.fungi)f.glow.setAlpha(.13+.055*Math.sin(time*.0016+f.phase));
}