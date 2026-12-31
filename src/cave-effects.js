import {annexVisible} from '../shared/simulation/cave-annexes.js';
import {project} from './projection.js';
import {lightPool,fitTerrainLight} from './atmosphere.js';
import {graphicsSettings} from './graphics-settings.js';
import {ventFissure} from './cave-floor-material.js';
import {caveCreatureProfile,caveCreatureFury,isCaveBoss,prismRingAngles} from '../shared/simulation/cave-creatures.js';

const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const mixColor=(a,b,t)=>[16,8,0].reduce((c,k)=>c|(Math.round(lerp((a>>k)&255,(b>>k)&255,t))<<k),0);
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

export function caveActorVisible(scene,view,p,margin=100){
  const camera=scene.cameras.main,focus=scene.cameraAnchor;
  const visible=!focus||(Math.abs(p.x-focus.x)<camera.width/(2*camera.zoom)+margin&&
    Math.abs(p.y-focus.y)<camera.height/(2*camera.zoom)+margin);
  if(view.visible!==visible)view.setVisible(visible);
  return visible;
}

// A continuous visual envelope on the authoritative 4.5-second cycle.
// Heat predicts the unsafe period, and residual steam survives the reset.
const smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
export function ventVisualState(time,offset=0){
  const state=caveVentState(time,offset),{phase,buildup,eruption,hot,warning}=state;
  const heat=hot?1-.78*smooth((eruption-.58)/.42):warning?smooth(buildup):.22*(1-smooth(phase/.095));
  const pressure=hot?lerp(.34,1,smooth(eruption/.14))*(1-.82*smooth((eruption-.63)/.37)):
    warning?lerp(.06,.34,smooth(buildup)):.025+.035*(1-smooth(phase/.09));
  return {...state,heat,pressure};
}

export function ventSteam(time,offset=0){
  const particles=[],period=47,frame=Math.floor(time/period);
  // The birth phase determines velocity and size for the entire lifetime.
  // No particles teleport or stretch when the vent changes phase.
  for(let i=26;i>=0;i--){
    const index=frame-i,seed=index*19.73+offset*1.193,birth=index*period;
    const {pressure,heat,hot,warning}=ventVisualState(birth,offset);
    // Guarantee regular warning puffs even for unlucky deterministic seeds.
    if(!(warning&&index%4===0)&&rand(seed+13)>.12+.88*pressure)continue;
    const life=lerp(450,1170,pressure)*(.86+.14*rand(seed+1));
    const age=(time-birth)/life;if(age<=0||age>=1)continue;
    const rise=lerp(13,89,pressure)*(1-(1-age)**1.9);
    const side=(rand(seed+2)-.5)*2;
    const x=side*(2.5+age*(4+10*pressure))+Math.sin(age*3+seed)*age*2;
    const y=-3-rise,opacity=Math.min(1,age*11)*(1-age)**1.4*lerp(warning?.48:.28,.92,pressure);
    particles.push({x,y,opacity,width:lerp(4,14,pressure)+age*(4+16*pressure),
      height:lerp(3,10,pressure)+age*(4+10*pressure),heat,hot,age,seed});
  }
  return particles;
}

// Four small cloud masks with turbulent, soft pixel edges. Each plume image
// combines seamlessly with neighbours instead of exposing circular outlines.
function ventSteamTexture(scene){
  const key='ashfall-vent-steam-v3';if(scene.textures.exists(key))return key;
  const size=28,variants=4,tex=scene.textures.createCanvas(key,size*variants,size),ctx=tex.context,im=ctx.createImageData(size*variants,size);
  for(let f=0;f<variants;f++){
    const lobes=Array.from({length:6},(_,i)=>({x:(rand(f*17+i*3)-.5)*.8,y:(rand(f*17+i*3+1)-.5)*1.0,r:.30+rand(i+f*7+27)*.26}));
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const u=(x+.5)/size*2-1,v=(y+.5)/size*2-1;
      let density=0;
      for(const l of lobes){const dx=u-l.x,dy=v-l.y;density+=Math.exp(-(dx*dx+dy*dy)/(l.r*l.r))*.47;}
      const turbulence=.76+.24*Math.sin(u*11+v*7+f)*Math.cos(v*10-u*5+f*.7);
      const fade=(1-smooth((Math.abs(u)-.62)/.38))*(1-smooth((Math.abs(v)-.65)/.35));
      const alpha=clamp((density-.10)*.94)*turbulence*fade;
      const i=(y*size*variants+f*size+x)*4,tone=Math.round(217+38*Math.min(1,density));
      im.data[i]=im.data[i+1]=im.data[i+2]=tone;im.data[i+3]=Math.round(255*alpha);
    }
    tex.add(String(f),0,f*size,0,size,size);
  }
  ctx.putImageData(im,0,0);tex.refresh();tex.setFilter(1);return key;
}
function renderVentSteam(g,vent,p,particles){
  const scene=g.scene,entry=scene?.caveVfx?.vents?.find(e=>e.vent.x===vent.x&&e.vent.y===vent.y);
  if(!entry)return false;
  const sprites=entry.steam??(entry.steam=[]),cam=scene.cameras.main;
  const visible=Math.abs(p.x-cam.midPoint.x)<cam.width/(cam.zoom*2)+120&&Math.abs(p.y-cam.midPoint.y)<cam.height/(cam.zoom*2)+130;
  const list=visible?particles:[];
  for(let i=0;i<list.length;i++){
    const v=list[i],t=v.age,warm=v.heat*(1-smooth(t/.65));
    const color=mixColor(0xa6a5b5,0xffcf95,warm);
    const frame=String(Math.floor(rand(v.seed+21)*4));
    if(sprites[i].frame.name!==frame)sprites[i].setFrame(frame);
    sprites[i].setPosition(p.x+v.x,p.y+v.y)
      .setDisplaySize(v.width*1.65,v.height*1.90).setTint(color).setAlpha(Math.min(1,v.opacity*.94)).setVisible(true);
    if(v.hot&&t<.29&&rand(v.seed+8)>.55)mote(g,p.x+v.x,p.y+v.y+2,1.6,0xffd49c,v.opacity*.72);
  }
  for(let i=list.length;i<sprites.length;i++)sprites[i].setVisible(false);
  return true;
}

export function drawCaveVent(g,vent,time,layout,useParticleSetting=false){
  const ground=layout?.relief?.project??project;
  const state=ventVisualState(time,vent.offset),p=ground(vent.x,vent.y);
  const heat=state.heat,pressure=state.pressure;
  // Warning follows the actual fissure, not a painted targeting circle.
  // It remains visible with optional particles or lighting disabled.
  if(heat>.015){
    const geometry=ventFissure(vent);
    for(const line of [geometry.main,...geometry.branches])for(let i=1;i<line.length;i++){
      const a=line[i-1],b=line[i],u=ground(a.x,a.y),v=ground(b.x,b.y),width=(a.w+b.w)*.5;
      const intensity=heat*Math.min(1,width/4.5);
      g.lineStyle(Math.max(1,width*1.52),0xd17c49,.22*intensity).lineBetween(u.x,u.y,v.x,v.y);
      g.lineStyle(Math.max(1,width*.75),0xffbd73,.62*intensity).lineBetween(u.x,u.y,v.x,v.y);
      if(width>3.5)g.lineStyle(1.6,0xffe6bc,(.32+pressure*.54)*intensity).lineBetween(u.x,u.y,v.x,v.y);
    }
  }
  const particles=!useParticleSetting||graphicsSettings.enabled('particles')?ventSteam(time,vent.offset):[];
  // The actual game uses organic masks. The graphics fallback is useful for
  // the headless primitive tests and for layouts without mounted vent views.
  if(!renderVentSteam(g,vent,p,particles))for(const v of particles){
    const x=snap(p.x+v.x),y=snap(p.y+v.y),t=v.age;
    const warm=v.heat*(1-smooth(t/.65));
    const color=mixColor(0xa6a5b5,0xf5bd82,warm);
    const core=mixColor(0xc3c4cf,0xffe6ae,warm);
    // A compact bright inner jet expands into irregular, cooler vapour lobes.
    const w=Math.max(2,snap(v.width)),h=Math.max(2,snap(v.height));
    g.fillStyle(color,v.opacity*.26).fillEllipse(x,y,w,h);
    g.fillStyle(color,v.opacity*.34).fillEllipse(x-w*.18,y+h*.09,w*.68,h*.76);
    g.fillStyle(core,v.opacity*.30).fillEllipse(x+w*.14,y-h*.14,w*.57,h*.65);
    if(v.hot&&t<.35&&rand(v.seed+8)>.55)mote(g,x,y+2,1.6,0xffd49c,v.opacity*.72);
  }
  return state;
}

// Show the locked swept contact capsule (including the end caps), not a
// screen-space arrow that can point beyond the actual collision path.
export function crusherChargeSegments(layout,enemy){
  const profile=caveCreatureProfile(enemy),x=enemy.chargeOriginX??enemy.x,y=enemy.chargeOriginY??enemy.y;
  const d=norm(enemy.headingX??1,enemy.headingY??0),length=enemy.chargeLength??profile.chargeSpeed*profile.chargeTime/1000,r=profile.contactRadius,lines=[];
  const at=(u,v)=>({x:x+d.x*u-d.y*v,y:y+d.y*u+d.x*v});
  const add=(a,b)=>{if(!layout?.open||[a,b,{x:(a.x+b.x)/2,y:(a.y+b.y)/2}].every(p=>layout.open(p.x,p.y,3)))lines.push([a,b]);};
  for(const side of [-1,1])for(let u=0;u<length;u+=12)add(at(u,side*r),at(Math.min(length,u+9),side*r));
  for(const endpoint of [0,length])for(let j=0;j<8;j++){
    const a=-Math.PI/2+j*Math.PI/8,b=a+Math.PI/8;
    const arc=t=>at(endpoint+(endpoint===0?-1:1)*Math.cos(t)*r,Math.sin(t)*r);
    add(arc(a),arc(b));
  }
  return lines;
}
function drawCrusherCharge(g,layout,enemy,time){
  const profile=caveCreatureProfile(enemy),ground=layout?.relief?.project??project;
  const deadline=enemy.charge,casting=deadline&&time<deadline;
  if(casting){
    const phase=caveAttackProgress(time,deadline,profile.chargeWindup);
    const key=[enemy.id,enemy.charge,enemy.chargeLength,enemy.chargeOriginX,enemy.chargeOriginY,enemy.headingX,enemy.headingY].join(':');
    let cache=crusherChargeEdges.get(layout);if(!cache){cache=new Map();crusherChargeEdges.set(layout,cache);}
    let lines=cache.get(key);if(!lines){if(cache.size>=8)cache.clear();lines=crusherChargeSegments(layout,enemy);cache.set(key,lines);}
    for(const [a,b] of lines){const p=ground(a.x,a.y),q=ground(b.x,b.y);g.lineStyle(3.2,0xd18d65,.13+.14*phase).lineBetween(p.x,p.y,q.x,q.y);g.lineStyle(1.6,0xffd69e,.34+.53*phase).lineBetween(p.x,p.y,q.x,q.y);}
  }else if(deadline&&time<deadline+profile.chargeTime){
    const d=norm(enemy.headingX??1,enemy.headingY??0);
    for(let i=0;i<8;i++){const age=fract(time*.0031+i*.167),side=i%2?1:-1;
      const x=enemy.x-d.x*(9+age*35)-d.y*side*(13+age*8),y=enemy.y-d.y*(9+age*35)+d.x*side*(13+age*8);
      if(layout?.open&&!layout.open(x,y,3))continue;
      const p=layout?.relief?layout.relief.project(x,y,4+Math.sin(age*Math.PI)*8):ground(x,y);mote(g,p.x,p.y,i%3===0?3.2:1.6,0xb98c70,(1-age)*.55);
    }
  }
  if(enemy.chargeImpactAt>time){const fade=clamp((enemy.chargeImpactAt-time)/380),d=norm(enemy.headingX??1,enemy.headingY??0);
    for(let i=0;i<11;i++){const a=i*Math.PI*2/11,x=enemy.x+Math.cos(a)*(14+(1-fade)*18),y=enemy.y+Math.sin(a)*(14+(1-fade)*18);
      if(layout?.open&&!layout.open(x,y,3))continue;
      const p=layout?.relief?layout.relief.project(x,y,2+Math.sin(fade*Math.PI)*17):ground(x,y);
      mote(g,p.x,p.y,2.4,i%3?0xb58a72:0xffd394,fade*.9);
    }
  }
}
const crusherChargeEdges=new WeakMap();
function drawPrismRing(g,layout,enemy,time){
 const profile=caveCreatureProfile(enemy),ground=layout?.relief?.project??project,phase=caveAttackProgress(time,enemy.windup,enemy.windupDuration??profile.sporeWindup);
 if(time>=enemy.windup)return;
 const direction=norm(enemy.aimX??1,enemy.aimY??0),center={x:enemy.x,y:enemy.y},angles=prismRingAngles(enemy.fanCount??8,enemy.ringOffset??0);
 for(const a of angles){
  const c=Math.cos(a),s=Math.sin(a),dx=direction.x*c-direction.y*s,dy=direction.x*s+direction.y*c;
  // Each charge is a discrete crystalline seed on its locked emission
  // direction, not a generic line or opaque disk covering the room.
  for(let n=0;n<3;n++){
   const r=18+n*(10+phase*6),x=center.x+dx*r,y=center.y+dy*r;
   if(layout?.open&&!layout.open(x,y,2))break;
   const p=layout?.relief?ground(x,y,profile.shotHeight*(1-n*.36)):ground(x,y);
   mote(g,p.x,p.y,n===0?2.8+1.6*phase:1.6,n===0?0xd4e9ff:0x9ca8d9,(.2+phase*.6)/(1+n*.45));
  }
 }
}
function drawBurrowTell(g,layout,enemy,time){
 const profile=caveCreatureProfile(enemy),ground=layout?.relief?.project??project;
 if(time<enemy.charge){
  const phase=caveAttackProgress(time,enemy.charge,profile.chargeWindup);
  // The destination is precisely the locked end of the traversable tunnel.
  drawCavePulse(g,layout,{...enemy,pulseAt:enemy.charge,pulseDuration:profile.chargeWindup,pulseRadius:profile.pulseRadius},time);
  const d=norm(enemy.headingX??1,enemy.headingY??0),length=enemy.chargeLength??0,origin={x:enemy.chargeOriginX??enemy.x,y:enemy.chargeOriginY??enemy.y};
  for(let i=1;i<Math.floor(length/10);i++){
   const r=i*10,x=origin.x+d.x*r,y=origin.y+d.y*r;
   if(layout?.open&&!layout.open(x,y,3))break;
   const p=layout?.relief?ground(x,y,1):ground(x,y);mote(g,p.x,p.y,1.6,i%2?0xd7ae87:0x978477,.22+phase*.5);
  }
 }else{
  const d=norm(enemy.headingX??1,enemy.headingY??0);
  for(let n=0;n<11;n++){const age=fract(time*.003+n*.618),x=enemy.x-d.x*(4+age*32)-d.y*Math.sin(n*2.7)*7,y=enemy.y-d.y*(4+age*32)+d.x*Math.sin(n*2.7)*7;
   if(layout?.open&&!layout.open(x,y,2))continue;const p=layout?.relief?ground(x,y,2+Math.sin(age*Math.PI)*4):ground(x,y);mote(g,p.x,p.y,n%3?1.6:2.8,0xc0a58a,(1-age)*.55);}
 }
}
export function drawCaveAttack(g,layout,enemy,time,kind){
  if(kind==='pulse'){drawCavePulse(g,layout,enemy,time);return;}
  if(kind==='charge'&&enemy.species==='crusher'){drawCrusherCharge(g,layout,enemy,time);return;}
  if(kind==='charge'&&enemy.species==='burrower'){drawBurrowTell(g,layout,enemy,time);return;}
  if(kind==='spore'&&enemy.species==='prism'){drawPrismRing(g,layout,enemy,time);return;}
  const profile=caveCreatureProfile(enemy),spore=kind==='spore',deadline=spore?enemy.windup:enemy.charge;
  if(!deadline)return;
  const x=enemy.x,y=enemy.y,dx=spore?(enemy.aimX??enemy.aim?.x??0):(enemy.headingX??enemy.heading?.x??0),
    dy=spore?(enemy.aimY??enemy.aim?.y??0):(enemy.headingY??enemy.heading?.y??0);
  const phase=caveAttackProgress(time,deadline,spore?(enemy.windupDuration??profile.sporeWindup??850):(profile.chargeWindup??520));
  const chargeDistance=(profile.chargeSpeed??345)*(profile.chargeTime??280)/1000;
  const {a,b,range}=caveAttackPath(layout,x,y,dx,dy,spore?80:chargeDistance);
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
    const source=p(spore?.12:.04,0,spore?(profile.shotHeight??10)-1:9);
    // A compact charge at the mouth, not a green pool over the insect.
    if(spore){
      // Two broken arcs live at the mouth, closing in on the forming seed.
      // No painted line on the floor, no light traveling with the projectile.
      const ease=phase*phase*(3-2*phase),r=lerp(11,2.4,ease),alpha=(.25+phase*.65)*(1-clamp((phase-.82)/.18));
      for(const side of [-1,1]){
        const points=[];
        for(let i=0;i<=7;i++){
          const angle=lerp(.42,Math.PI-.42,i/7),f=Math.cos(angle)*r*.72,v=Math.sin(angle)*r*side;
          points.push({x:snap(source.x+u.x*f+n.x*v),y:snap(source.y+u.y*f+n.y*v)});
        }
        if(alpha>.025)g.lineStyle(1.6,phase>.55?bright:tint,alpha).strokePoints(points,false);
      }
      mote(g,source.x,source.y,phase>.72?3.2:1.6,bright,.35+phase*.58);
      // A late-game fan has one bright seed and a tiny row of orbiting seeds.
      // Their spacing shows the actual spread count without arrows on the floor.
      if(enemy.fanCount>1){
        const count=enemy.fanCount,step=count===5?.26:.34;
        for(let i=0;i<count;i++){
          const spread=(i-(count-1)/2)*step,dx2=d.x*Math.cos(spread)-d.y*Math.sin(spread),dy2=d.x*Math.sin(spread)+d.y*Math.cos(spread);
          const reach=13+phase*5,z=profile.shotHeight??22;
          const q=layout?.relief?layout.relief.project(x+dx2*reach,y+dy2*reach,z):project(x+dx2*reach,y+dy2*reach);
          if(!layout?.relief)q.y-=z;
          mote(g,q.x,q.y,phase>.75?2.8:1.6,bright,.30+.62*phase);
        }
      }
    }else{
      g.fillStyle(tint,.05+phase*.12).fillEllipse(source.x,source.y,10+phase*12,6+phase*5);
      for(let i=0;i<7;i++){
        const t=fract(i*.618+time*.003),q=p(.12*(1-t),Math.sin(i*2.7+t*4)*(2+phase*5),8+t*4);
        mote(g,q.x,q.y,i%4===0?2.8:1.6,i%3===0?bright:tint,(1-t)*(.26+phase*.54));
      }
    }
  }else if(!spore&&time-deadline<(profile.chargeTime??280)){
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

// Ring-casters telegraph a real radius in world space. Each spoke clips at a
// wall with the same radius-3 floor test as the authoritative burst. We paint
// short illuminated fractures and a moving edge, not a screen-fixed halo.
const pulseEdges=new WeakMap();
export function cavePulseBoundary(layout,enemy){
  const profile=caveCreatureProfile(enemy),radius=enemy.pulseRadius??profile.pulseRadius??0;
  const x=enemy.pulseX??enemy.x,y=enemy.pulseY??enemy.y,points=[];
  let cache;if(layout&&typeof layout==='object'){
    cache=pulseEdges.get(layout);if(!cache){cache=new Map();pulseEdges.set(layout,cache);}
    const last=cache.get(enemy.id??enemy.species);if(last&&last.x===x&&last.y===y&&last.radius===radius)return last.points;
  }
  for(let i=0;i<32;i++){
    const angle=i*Math.PI/16,dx=Math.cos(angle),dy=Math.sin(angle);let reach=0;
    for(let d=Math.min(8,radius);d<=radius+.001;d=Math.min(radius,d+8)){
      if(layout?.open&&!layout.open(x+dx*d,y+dy*d,3))break;
      reach=d;if(d===radius)break;
    }
    points.push({x:x+dx*reach,y:y+dy*reach,dx,dy,reach,radius});
  }
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length];
    a.joinNext=a.reach>=8&&b.reach>=8&&Math.abs(a.reach-b.reach)<24&&(!layout?.open||layout.open((a.x+b.x)/2,(a.y+b.y)/2,3));
  }
  if(cache){if(cache.size>24)cache.clear();cache.set(enemy.id??enemy.species,{x,y,radius,points});}
  return points;
}
export function drawCavePulse(g,layout,enemy,time){
  const profile=caveCreatureProfile(enemy),casting=enemy.pulseAt&&time<enemy.pulseAt,flashing=enemy.pulseFlashAt&&time<enemy.pulseFlashAt;
  if(!casting&&!flashing)return;
  const phase=casting?caveAttackProgress(time,enemy.pulseAt,enemy.pulseDuration??profile.pulseWindup??1060):1;
  const fade=casting?1:clamp((enemy.pulseFlashAt-time)/340);
  const tint=enemy.species==='prism'?0xa4a3db:enemy.species==='burrower'?0xc59d7c:enemy.species==='crusher'?0xe29569:enemy.species==='warden'?(caveCreatureFury(enemy)?0xeaac78:0x9de0c2):0xf0af87;
  const bright=enemy.species==='prism'?0xe1eaff:enemy.species==='burrower'?0xf5cda9:enemy.species==='crusher'?0xffd8a2:enemy.species==='warden'&&!caveCreatureFury(enemy)?0xe5ffdd:0xffe6af;
  const center={x:enemy.pulseX??enemy.x,y:enemy.pulseY??enemy.y},ground=layout?.relief?.project??project;
  const edge=cavePulseBoundary(layout,enemy);
  const at=(p,ratio,z=0)=>{
    const x=center.x+(p.x-center.x)*ratio,y=center.y+(p.y-center.y)*ratio;
    if(layout?.relief)return layout.relief.project(x,y,z);
    const q=ground(x,y);q.y-=z;return q;
  };
  for(let i=0;i<edge.length;i++){
    const a=edge[i],b=edge[(i+1)%edge.length];
    if(a.reach<8||b.reach<8)continue;
    // Do not bridge the far end of a wall where adjacent rays have sharply
    // different legal distances. A sparse edge is clearer than a dense disk.
    if(a.joinNext){
      const pa=at(a,1),pb=at(b,1);
      // A soft broken outer trace shows the exact danger boundary. The inner
      // moving fracture brightens in irregular segments as the pulse charges.
      g.lineStyle(3.2,tint,(.07+.13*phase)*fade).lineBetween(pa.x,pa.y,pb.x,pb.y);
      if(i%3!==1)g.lineStyle(1.6,bright,(.27+.54*phase)*fade).lineBetween(pa.x,pa.y,pb.x,pb.y);
      if(i%4===0){
        const u=at(a,.91-.12*phase),v=at(b,.94-.08*phase);
        g.lineStyle(1.6,tint,(.12+.26*phase)*fade).lineBetween(u.x,u.y,v.x,v.y);
      }
    }
    if(i%4===0){
      const q=at(a,.73),r=at(a,.91),s=at(a,.98);
      g.lineStyle(1.6,tint,(.15+.34*phase)*fade).strokePoints([q,r,s],false);
      if(casting){
        const t=.80-.58*phase,q=at(a,t,1);mote(g,q.x,q.y,phase>.75?2.8:1.6,tint,.16+.5*phase);
      }else{
        const t=Math.max(.15,1-fade*.84),q=at(a,t,5);mote(g,q.x,q.y,2.8,bright,fade*.9);
      }
    }
  }
}

export function drawCaveSpore(g,spore,time,layout){
  const colors=spore.kind==='prism'?{trace:0x9aa9e6,traceCore:0xc2ccff,glow:0x9daeee,dark:0x485576,body:0x8ea5d9,core:0xd9ecff,tip:0xffffff}:{trace:0x83dc86,traceCore:0xb7f49d,glow:0x9deea1,dark:0x395e42,body:0x8bcf70,core:0xdeffc6,tip:0xf4ffd8};
  const d=norm(spore.dx??0,spore.dy??0);
  const age=Math.max(0,1700-(spore.until??time+1700)+time);
  const ox=spore.originX??spore.x-d.x*age*.225,oy=spore.originY??spore.y-d.y*age*.225;
  const oz=spore.originZ??(layout?.relief?.height(ox,oy)??0)+10,slope=spore.slope??0;
  const flight=(x,y)=>{
    const p=project(x,y);p.y-=oz+((x-ox)*d.x+(y-oy)*d.y)*slope;return p;
  };
  const p=flight(spore.x,spore.y),ahead=flight(spore.x+d.x*8,spore.y+d.y*8),
    u=norm(ahead.x-p.x,ahead.y-p.y),n={x:-u.y,y:u.x};
  // A short continuous light trace, following the *same* lifted path as
  // the seed. It fades behind it; no drifting motes or floor footprints.
  const length=Math.min(23,age*.225);
  const trace=[p];
  for(let i=1;i<=5;i++){
    const back=length*i/5;if(back<1)continue;
    const x=spore.x-d.x*back,y=spore.y-d.y*back;
    if(layout?.open&&!layout.open(x,y,2))break;
    trace.push(flight(x,y));
  }
  for(let i=trace.length-1;i>0;i--){
    const t=1-i/6,a=trace[i],b=trace[i-1];
    g.lineStyle(2+7*t,colors.trace,.045+.09*t).lineBetween(a.x,a.y,b.x,b.y);
    g.lineStyle(1.2+2.2*t,colors.traceCore,.12+.38*t).lineBetween(a.x,a.y,b.x,b.y);
  }
  // Bloom-like falloff is centred on the flying seed itself, never the floor.
  // Multiple small translucent bands avoid a hard ring or washed-out plate.
  for(const [w,h,alpha] of [[30,28,.016],[27,25,.03],[24,22,.05],[20,19,.085],[17,16,.13],[14,13,.18]]){
    g.fillStyle(colors.glow,alpha).fillEllipse(p.x,p.y,w,h);
  }
  const q=(a,b)=>({x:snap(p.x+u.x*a+n.x*b),y:snap(p.y+u.y*a+n.y*b)});
  polygon(g,[q(-7,0),q(-3,-4.8),q(3,-4.8),q(6,0),q(3,4.8),q(-3,4.8)],colors.dark,1);
  polygon(g,[q(-5,0),q(-2,-3.3),q(3,-3.3),q(5,0),q(2,3.3),q(-2,3.3)],colors.body,1);
  polygon(g,[q(-3,0),q(-1,-2.4),q(2.5,-2.4),q(4,0),q(1,2.4)],colors.core);
  const tip=q(2,-.8);mote(g,tip.x,tip.y,1.6,colors.tip,.98);
}

// A mottled thermal footprint: one reusable texture with a continuous colour
// gradient, rather than a hard targeting ring or several stacked ovals.
function ventHeatTexture(scene){
  const key='ashfall-vent-soil-heat-v2';if(scene.textures.exists(key))return key;
  const size=96,tex=scene.textures.createCanvas(key,size,size),ctx=tex.context,im=ctx.createImageData(size,size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=(x+.5-size/2)/(size/2),v=(y+.5-size/2)/(size/2),angle=Math.atan2(v,u);
    const r=Math.hypot(u,v)/( .83+.105*Math.sin(angle*3+.4)+.065*Math.cos(angle*5-1.1));
    const noise=.90+.10*Math.sin(x*.42+y*.24)*Math.cos(y*.33-x*.16);
    const alpha=(1-smooth(r))**1.25*noise;
    const c=r<.40?mixColor(0xffc48a,0xe68c58,smooth(r/.40)):mixColor(0xe68c58,0xb44e69,smooth((r-.4)/.6));
    const i=(y*size+x)*4;im.data[i]=(c>>16)&255;im.data[i+1]=(c>>8)&255;im.data[i+2]=c&255;im.data[i+3]=Math.round(230*alpha);
  }
  ctx.putImageData(im,0,0);tex.refresh();tex.setFilter(0);return key;
}
export function ventGroundHeat(time,offset=0){
  // Mineral soil cools more slowly than vapour: staggered samples give a
  // deterministic thermal lag with no state resets or abrupt hue changes.
  return .48*ventVisualState(time-180,offset).heat+.34*ventVisualState(time-410,offset).heat+.18*ventVisualState(time-660,offset).heat;
}
export function createVentLight(scene,vent){
  const relief=scene.layout.relief,p=relief.project(vent.x,vent.y);
  const soil=lightPool(scene,p.x,p.y,98,86,0xe68c58,0,-10.4,'field').setTexture(ventHeatTexture(scene)).setName('vent-light-soil');
  soil.lightRefresh=()=>{const p=relief.project(vent.x,vent.y);soil.setPosition(p.x,p.y);fitTerrainLight(soil,vent.x,vent.y,98,86,relief.height,.31);};
  soil.orbitAnchor=()=>{if(soil.visible)soil.lightRefresh();};soil.setLightActive(false);
  const mouth=lightPool(scene,p.x,p.y-2,38,25,0xffb779,0,-8.7,'source').setName('vent-light-mouth');
  mouth.lightRefresh=()=>{const p=relief.project(vent.x,vent.y);mouth.setPosition(p.x,p.y-2);};
  mouth.orbitAnchor=()=>{if(mouth.visible)mouth.lightRefresh();};
  mouth.setLightActive(false);
  // Reserve bounded views and upload the one shared atlas during cave entry,
  // not in the first eruption that happens to cross the player's camera.
  const key=ventSteamTexture(scene),depth=scene.effects?.depth??19500;
  const steam=Array.from({length:27},(_,i)=>scene.add.image(0,0,key,'0').setName('vent-steam-wisp').setDepth(depth-.2+i*.001).setVisible(false));
  return {soil,mouth,vent,steam};
}

// Compact demise cues share the simulation positions; never leave persistent
// blood-like decals or particle objects that accumulate across visits.
export function addCaveCreatureDeath(scene,creature,time){
  if(!Number.isFinite(creature?.x)||!Number.isFinite(creature?.y))return;
  const list=scene.caveDeaths??(scene.caveDeaths=[]);
  if(list.length>=12)list.shift();
  list.push({x:creature.x,y:creature.y,species:creature.species,id:creature.id??0,time});
}
export function drawCaveCreatureDeaths(g,scene,layout,time){
  const list=scene.caveDeaths;if(!list)return;
  for(let i=list.length-1;i>=0;i--){
    const death=list[i],boss=isCaveBoss(death),life=boss?720:420,age=(time-death.time)/life;
    if(age>=1){list.splice(i,1);continue;}
    if(age<0||!graphicsSettings.enabled('particles'))continue;
    const ground=layout?.relief?.project??project;
    const p=ground(death.x,death.y),focus=scene.cameraAnchor,cam=scene.cameras?.main;
    if(focus&&cam&&(Math.abs(p.x-focus.x)>cam.width/(cam.zoom*2)+130||Math.abs(p.y-focus.y)>cam.height/(cam.zoom*2)+130))continue;
    const palette=death.species==='prism'?[0x7f91bd,0xd7e5ff]:death.species==='burrower'?[0xa28b78,0xe3c1a0]:death.species==='crusher'?[0x90695d,0xf5c38b]:death.species==='spitter'?[0x6a9372,0xb4e4a6]:death.species==='bell'?[0x936b70,0xf5c591]:death.species==='skitter'?[0x79688c,0xaed0cd]:boss?[0x75627b,0xace6c8]:[0x88666e,0xc3a093];
    const count=boss?16:7,opacity=(1-age)**1.5;
    for(let n=0;n<count;n++){
      const a=rand(death.id*11+n*7)*Math.PI*2,spread=(8+rand(n+death.id*31)*16)*(boss?1.7:1);
      const reach=spread*(1-(1-age)**2),x=death.x+Math.cos(a)*reach,y=death.y+Math.sin(a)*reach;
      if(layout?.open&&!layout.open(x,y,2))continue;
      const z=4+Math.sin(age*Math.PI)*(5+rand(n+43)*14)*(boss?1.4:1),q=layout?.relief?layout.relief.project(x,y,z):ground(x,y);
      if(!layout?.relief)q.y-=z;
      mote(g,q.x,q.y,(boss&&n%4===0)?3.2:1.6,palette[n%3===0?1:0],opacity*(.55+rand(n+2)*.35));
    }
  }
}

export function createCaveExit(scene,exit){
  const floor=(scene.layout?.relief?.project??project)(exit.x,exit.y-6);
  const glow=lightPool(scene,floor.x,floor.y+5,73,28,0xc3a17a,scene.layout?.passage ? .12 : .19,-8.6,'field');
  const label=scene.add.text(floor.x,floor.y-47,(scene.layout?.sector??1)>1?'↑ ВЫШЕ':'↑ ВЫХОД',{fontFamily:'monospace',fontSize:'10px',color:'#f9ce94',backgroundColor:'rgba(24,22,28,0.68)',padding:{x:4,y:2}}).setOrigin(.5).setDepth(20001).setVisible(false);
  glow.lightRefresh=()=>{const p=(scene.layout?.relief?.project??project)(exit.x,exit.y-6);glow.setPosition(p.x,p.y+5);if(scene.layout?.relief)fitTerrainLight(glow,exit.x,exit.y-6,73,55,scene.layout.relief.height);};
  glow.orbitAnchor=()=>{const p=(scene.layout?.relief?.project??project)(exit.x,exit.y-6);if(glow.visible)glow.lightRefresh();label.setPosition(p.x,p.y-47);};
  glow.orbitAnchor();return {glow,label,exit};
}
export function updateCaveEnvironment(scene,time,clock=time){
  const env=scene.caveVfx;if(!env)return;
  if(env.exit){
    const {glow,label,exit}=env.exit;
    const near=scene.position&&Math.hypot(scene.position.x-exit.x,scene.position.y-exit.y);
    label.setVisible(typeof near==='number'&&near<120);
  }
  if(!graphicsSettings.enabled('lights'))return;
  for(const f of env.fungi)if(f.glow.visible)f.glow.setAlpha(.13+.04*Math.sin(time*.0016+f.phase));
  for(const c of env.crystals??[]){
    if(!c.view.scene||!c.view.visible)continue;
    const pulse=.5+.5*Math.sin(time*.0015+c.phase);
    c.glow.setAlpha(.32+.17*pulse);c.source.setAlpha(.16+.12*pulse);
  }
  for(const {vent,soil,mouth} of env.vents??[]){
    if(!annexVisible(scene.layout,vent)){soil.setLightActive(false);mouth.setLightActive(false);continue;}
    const state=ventVisualState(clock,vent.offset),p=scene.layout.relief.project(vent.x,vent.y),near=scene.cameraAnchor?Math.abs(p.x-scene.cameraAnchor.x)<650&&Math.abs(p.y-scene.cameraAnchor.y)<500:true;
    const warm=ventGroundHeat(clock,vent.offset);
    soil.setLightActive(near&&warm>.015).setAlpha(.52*warm);
    mouth.setLightActive(near&&state.heat>.015).setAlpha(.38*state.heat);
  }
}