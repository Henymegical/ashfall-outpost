import {project} from './projection.js';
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
  const ground=layout?.relief?.project??project;
  return {a:ground(x,y),b:ground(x+d.x*range,y+d.y*range),range};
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
function radiusArc(g,ground,x,y,r,start,end,color,alpha,width){
  const points=[];for(let i=0;i<=12;i++){
    const a=lerp(start,end,i/12);points.push(ground(x+Math.cos(a)*r,y+Math.sin(a)*r));
  }
  g.lineStyle(width,color,alpha).strokePoints(points,false);
}

// A small stepped motes palette matches the game's 1.6-world-pixel sprites.
const pixel=1.6;
const snap=n=>Math.round(n/pixel)*pixel;
function mote(g,x,y,size,color,alpha){
  x=snap(x);y=snap(y);
  const r=Math.max(1,Math.round(size/pixel));
  g.fillStyle(color,alpha);
  if(r<=1){g.fillRect(x,y,pixel,pixel);return;}
  g.fillRect(x-pixel,y-pixel*(r-1),pixel*2,pixel*(2*r-1));
  g.fillRect(x-pixel*(r-1),y-pixel*(r-2),pixel*(2*r-1),pixel*Math.max(1,2*r-3));
}
const fract=n=>n-Math.floor(n);
const rand=n=>fract(Math.sin(n*127.1+311.7)*43758.5453);

export function caveActorVisible(scene,view,p){
  const camera=scene.cameras.main,focus=scene.cameraAnchor;
  const visible=!focus||(Math.abs(p.x-focus.x)<camera.width/(2*camera.zoom)+100&&
    Math.abs(p.y-focus.y)<camera.height/(2*camera.zoom)+100);
  if(view.visible!==visible)view.setVisible(visible);
  return visible;
}

export function drawCaveVent(g,vent,time,layout){
  const ground=layout?.relief?.project??project;
  const state=caveVentState(time,vent.offset),p=ground(vent.x,vent.y);
  const {hot,warning,buildup,eruption}=state;
  const intensity=hot?Math.min(1,.55+eruption*4):warning?.13+.28*buildup:.055;
  const tint=hot?0xe4b48a:0x9ca9a2;
  if(hot||warning){
    const glow=hot?.24:.12*buildup;
    g.fillStyle(0xff9a62,glow*.42).fillEllipse(p.x,p.y,86,42);
    g.fillStyle(0xffbb78,glow).fillEllipse(p.x,p.y-2,48,18);
    for(let i=0;i<8;i++){
      const t=fract(i*.618+time*.0016),drift=Math.sin(time*.004+i)*t*9;
      mote(g,p.x+drift+rand(i)*24-12,p.y-5-t*(hot?42:19),1.6,0xffd0a1,(1-t)*glow*3);
    }
  }
  if(warning||hot){
    const pulse=.72+.28*Math.sin(time*.008);
    // Faint interrupted mineral-coloured footprint, exact damage radius.
    for(let i=0;i<6;i++)radiusArc(g,ground,vent.x,vent.y,42,i*Math.PI/3+.16,(i+1)*Math.PI/3-.16,
      0xc3a17a,hot?.42:.13+.2*buildup*pulse,1.35);
    g.fillStyle(0xc3a17a,hot?.075:.025+buildup*.023).fillEllipse(p.x,p.y,67,34);
  }
  const count=hot?32:warning?14:5;
  const plume=hot?56:warning?10+19*buildup:7;
  for(let i=0;i<count;i++){
    const seed=vent.offset+i*17.31;
    const age=fract(time*(hot?.00145:.00086)+rand(seed)*.99);
    const spread=(hot?4+age*18:2+age*3);
    const drift=(rand(seed+1)-.5)*2*spread+Math.sin(age*3+seed)*2+age*age*6;
    const x=p.x+drift,y=p.y-2-age*plume+Math.sin(seed)*2;
    const fade=Math.sin(Math.PI*age)*intensity;
    // Small semitransparent vapour clusters, then distinct dust grains.
    if(i%3===0)g.fillStyle(tint,fade*.16).fillEllipse(x,y,5+age*(hot?15:5),4+age*(hot?10:4));
    const size=hot&&i%5===0?2.8:1.6;
    mote(g,x,y,size,i%4===0?0xe1ceb0:tint,fade*(i%4===0?.8:.52));
  }
  if(hot)g.fillStyle(0xe4c29a,.20*(1-eruption)).fillEllipse(p.x,p.y-4,17,7);
  return state;
}

export function drawCaveAttack(g,layout,enemy,time,kind){
  const spore=kind==='spore',deadline=spore?enemy.windup:enemy.charge;
  if(!deadline)return;
  const x=enemy.x,y=enemy.y,dx=spore?(enemy.aimX??enemy.aim?.x??0):(enemy.headingX??enemy.heading?.x??0),
    dy=spore?(enemy.aimY??enemy.aim?.y??0):(enemy.headingY??enemy.heading?.y??0);
  const phase=caveAttackProgress(time,deadline,spore?850:520);
  const {a,b,range}=caveAttackPath(layout,x,y,dx,dy,spore?80:96);
  const u=norm(b.x-a.x,b.y-a.y),n={x:-u.y,y:u.x};
  const d=norm(dx,dy);
  const p=(t,w,z=0)=>{
    if(layout?.relief)return layout.relief.project(x+d.x*t*range-d.y*w,y+d.y*t*range+d.x*w,z);
    const v=mix(a,b,t);
    return {x:v.x+n.x*w,y:v.y+n.y*w-z};
  };
  const tint=spore?0x9dc797:0xc79578,bright=spore?0xc8e9b5:0xf5c49a;
  if(time<deadline){
    const width=spore?5:12;
    // A restrained directional danger footprint instead of floating UI arrows.
    if(range>8&&!spore){
      polygon(g,[p(.13,-5),p(.90,-width),p(1,0),p(.90,width),p(.13,5)],tint,.04+phase*.10);
      for(const side of [-1,1]){
        for(let i=0;i<3;i++){
          const start=.23+i*.23,end=Math.min(.98,start+.10+phase*.05);
          g.lineStyle(1.6,bright,.20+phase*.46).strokePoints([p(start,side*width*start),p(end,side*width*end)],false);
        }
      }
      for(let i=0;i<9;i++){
        const t=.1+fract(i*.618+phase*.44)*.9;
        const q=p(t,(rand(i+27)-.5)*width*.9);
        mote(g,q.x,q.y,1.6,tint,.13+phase*.34);
      }
    }
    const source=p(spore?.12:.04,0,9);
    g.fillStyle(tint,.05+phase*.12).fillEllipse(source.x,source.y,10+phase*12,6+phase*5);
    // The insect's mouth lights up and gathers spores as the timer completes.
    for(let i=0;i<(spore?11:7);i++){
      const t=fract(i*.618+time*.003);
      const q=p((spore?.22:.12)*(1-t),Math.sin(i*2.7+t*4)*(2+phase*5),8+t*4);
      mote(g,q.x,q.y,i%4===0?2.8:1.6,i%3===0?bright:tint,(1-t)*(.26+phase*.54));
    }
  }else if(!spore&&time-deadline<280){
    // Ground dust kicks off behind the runner; no graphic arrows during dash.
    for(let i=0;i<13;i++){
      const t=fract(time*.003+i*.618),back=5+t*29;
      if(layout?.open&&!layout.open(x-dx*back,y-dy*back,2))continue;
      const v=(rand(i+34)-.5)*18;
      const q=layout?.relief?layout.relief.project(x-d.x*back-d.y*v,y-d.y*back+d.x*v,t*5):
        {x:a.x-u.x*back+n.x*v,y:a.y-u.y*back+n.y*v-t*5};
      if(i%4===0)g.fillStyle(0x9e8d82,(1-t)*.15).fillEllipse(q.x,q.y,5+t*5,3+t*2);
      mote(g,q.x,q.y,1.6,0xc3ab95,(1-t)*.55);
    }
  }
}

export function drawCaveSpore(g,spore,time,layout){
  const p=(layout?.relief?.project??project)(spore.x,spore.y),d=norm(spore.dx??0,spore.dy??0),u=norm(project(d.x,d.y).x,project(d.x,d.y).y),
    n={x:-u.y,y:u.x};
  const age=Math.max(0,1700-(spore.until??time+1700)+time);
  // A compact luminous organic seed and separate, diminishing pollen motes.
  for(let i=0;i<13;i++){
    const t=fract(i*.618+time*.0028),back=3+t*30;
    if(back>Math.max(4,age*.225))continue;
    if(layout?.open&&!layout.open(spore.x-d.x*back,spore.y-d.y*back,2))continue;
    const v=(rand(i+53)-.5)*(3+t*11)+Math.sin(time*.009+i)*1.5;
    const trail=layout?.relief?.project(spore.x-d.x*back,spore.y-d.y*back);
    const x=(trail?.x??p.x-u.x*back)+n.x*v,y=(trail?.y??p.y-u.y*back)-10+n.y*v-t*3;
    mote(g,x,y,i%5===0?2.8:1.6,i%3===0?0xc6e8aa:0x91b486,(1-t)*.62);
  }
  g.fillStyle(0x85e49e,.09).fillEllipse(p.x,p.y,31,13);
  g.fillStyle(0x90bc8e,.13).fillEllipse(p.x,p.y-10,15,12);
  const q=(a,b)=>({x:snap(p.x+u.x*a+n.x*b),y:snap(p.y-10+u.y*a+n.y*b)});
  polygon(g,[q(-5,0),q(-2,-4),q(3,-3),q(5,0),q(2,4),q(-2,3)],0x5d815e,.95);
  polygon(g,[q(-3,0),q(-1,-3),q(3,-2),q(4,0),q(1,2)],0xa5cc91);
  mote(g,p.x+u.x*1.5,p.y-11+u.y*1.5,1.6,0xe3f4bf,.96);
}

export function createCaveExit(scene,exit){
  const floor=(scene.layout?.relief?.project??project)(exit.x,exit.y-6);
  const glow=lightPool(scene,floor.x,floor.y+5,73,28,0xc3a17a,.29,-8.6);
  const label=scene.add.text(floor.x,floor.y-28,'[T]  НА ПОВЕРХНОСТЬ',{fontFamily:'monospace',fontSize:'12px',color:'#f9ce94',backgroundColor:'#221b20',padding:{x:5,y:3}}).setOrigin(.5).setDepth(20001).setVisible(false);
  glow.orbitAnchor=()=>{
    const p=(scene.layout?.relief?.project??project)(exit.x,exit.y-6);
    glow.setPosition(p.x,p.y+5);label.setPosition(p.x,p.y-28);
  };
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