import {RADIUS} from './world.js';
import {caveCreatureProfile,caveCreatureSpecies,caveCreatureFury,isCaveBoss,prismRingAngles} from './cave-creatures.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export function caveCanStand(layout,veins,x,y,r=RADIUS){
  if(!layout.open(x,y,r))return false;
  return !veins.some(vein=>{
    if(vein.excavation)return false;
    const v=vein.center??vein;
    const dx=Math.max(0,Math.abs(x-v.x)-16),dy=Math.max(0,Math.abs(y-v.y)-16);
    return dx*dx+dy*dy<r*r;
  });
}
export function createCaveCreature(home,id,species=caveCreatureSpecies(id),sector=1){
  const profile=caveCreatureProfile({species,id});
  const depth=Math.min(4,Math.max(0,sector-1));
  const hp=profile.hp+(profile.boss?depth*2:Math.min(2,depth));
  const reward=profile.reward?profile.reward+depth*2:0;
  return {...home,homeX:home.x,homeY:home.y,id,species,hp,maxHp:hp,hitRadius:profile.hitRadius,reward,
    flash:0,charge:0,recover:0,headingX:1,headingY:0,windup:0,aimX:0,aimY:0,patrolStep:0,patrolWait:0,
    pulseAt:0,pulseFlashAt:0,attackCount:0,...(['crusher','burrower','prism'].includes(species)?{chargeLength:0,chargeTravelled:0,chargeImpactAt:0,exposedUntil:0}:null)};
}
const direction=(a,b)=>{
  const d=distance(a,b)||1;return {x:(b.x-a.x)/d,y:(b.y-a.y)/d};
};
function clearWalk(layout,veins,a,b,r=10){
  const n=Math.max(1,Math.ceil(distance(a,b)/12));
  for(let i=1;i<=n;i++)if(!caveCanStand(layout,veins,a.x+(b.x-a.x)*i/n,a.y+(b.y-a.y)*i/n,r))return false;
  return true;
}
export function caveBurstHits(layout,burst,player){
  // The damage area is the same terrain-clipped radius shown to the player.
  return distance(burst,player)<burst.radius&&clearWalk(layout,[],burst,player,3);
}
export function caveContactHits(layout,contact,player){
  return distance(contact,player)<contact.radius&&(!contact.clip||clearWalk(layout,[],contact,player,3));
}
// Compute the body-clear path once at lock. The Crusher never axis-slides
// around a corner during its committed charge; new obstacles can stop it but
// never lengthen or redirect the advertised charge.
export function caveCrusherChargeLength(layout,veins,enemy,heading){
  const profile=caveCreatureProfile(enemy),max=profile.chargeSpeed*profile.chargeTime/1000;
  let length=0;
  for(let d=Math.min(6,max);d<=max+.001;d=Math.min(max,d+6)){
    if(!caveCanStand(layout,veins,enemy.x+heading.x*d,enemy.y+heading.y*d,profile.radius))break;
    length=d;if(d===max)break;
  }
  return length;
}
function startCrusherCharge(layout,veins,e,profile,d,time){
  e.charge=time+profile.chargeWindup;e.exposedUntil=0;e.chargeOriginX=e.x;e.chargeOriginY=e.y;
  e.chargeLength=caveCrusherChargeLength(layout,veins,e,d);e.chargeTravelled=0;
}
function finishCrusherCharge(e,profile,time,wall){
  const fury=caveCreatureFury(e);
  e.charge=0;e.chargeImpactAt=wall?time+380:0;
  e.recover=time+(wall?profile.wallRecover:profile.recover)*(fury?.76:1);
  // An exposed plate rewards players who dodge and bait a collision. Even
  // in fury the anticipation and vulnerability remain readable.
  e.exposedUntil=time+(wall?profile.wallExpose:profile.expose)*(fury?.85:1);
  e.coastUntil=0;e.patrolGoal=null;
}
function stepCrusherCharge(layout,veins,e,profile,time,ms,event,target){
  if(time<e.charge)return event;
  if(time>=e.charge+profile.chargeTime){finishCrusherCharge(e,profile,time,false);return event;}
  const max=profile.chargeSpeed*profile.chargeTime/1000,limit=e.chargeLength??max;
  const remaining=Math.max(0,limit-(e.chargeTravelled??0)),movement=Math.min(remaining,profile.chargeSpeed*ms/1000),steps=Math.max(1,Math.ceil(movement/6));
  let blocked=false;
  for(let i=0;i<steps;i++){
    const amount=movement/steps,nx=e.x+e.headingX*amount,ny=e.y+e.headingY*amount;
    if(!caveCanStand(layout,veins,nx,ny,profile.radius)){blocked=true;break;}
    e.x=nx;e.y=ny;e.chargeTravelled=(e.chargeTravelled??0)+amount;
  }
  event.contact={x:e.x,y:e.y,radius:profile.contactRadius,damage:profile.chargeDamage,clip:true};
  event.hit=Boolean(target&&caveContactHits(layout,event.contact,target));
  if(blocked||((e.chargeTravelled??0)>=limit-.01&&limit<max-.01))finishCrusherCharge(e,profile,time,true);
  else if((e.chargeTravelled??0)>=max-.01)finishCrusherCharge(e,profile,time,false);
  return event;
}
function startBurrow(layout,veins,e,profile,d,range,time){
 const length=Math.min(Math.max(28,range),profile.chargeSpeed*profile.chargeTime/1000);
 let allowed=0;for(let n=4;n<=length;n+=4){if(!caveCanStand(layout,veins,e.x+d.x*n,e.y+d.y*n,profile.radius))break;allowed=n;}
 e.chargeOriginX=e.x;e.chargeOriginY=e.y;e.chargeLength=allowed;e.chargeTravelled=0;e.charge=time+profile.chargeWindup;
 e.pulseX=e.x+d.x*allowed;e.pulseY=e.y+d.y*allowed;e.pulseRadius=profile.pulseRadius;
}
function stepBurrow(layout,veins,e,profile,time,ms,event){
 if(time<e.charge)return event;
 const left=Math.max(0,e.chargeLength-e.chargeTravelled),amount=Math.min(left,profile.chargeSpeed*ms/1000),steps=Math.max(1,Math.ceil(amount/5));let blocked=false;
 for(let i=0;i<steps;i++){
  const n=amount/steps,x=e.x+e.headingX*n,y=e.y+e.headingY*n;
  if(!caveCanStand(layout,veins,x,y,profile.radius)){blocked=true;break;}
  e.x=x;e.y=y;e.chargeTravelled+=n;
 }
 if(blocked||e.chargeTravelled>=e.chargeLength-.05||time>=e.charge+profile.chargeTime){
  e.charge=0;e.pulseX=e.x;e.pulseY=e.y;e.pulseFlashAt=time+340;e.recover=time+profile.recover;e.patrolGoal=null;
  event.burst={x:e.x,y:e.y,radius:profile.pulseRadius,damage:profile.pulseDamage,sourceId:e.id};
 }
 return event;
}
function patrolGoal(layout,veins,e,profile){
  const home={x:e.homeX,y:e.homeY};
  for(let i=0;i<24;i++){
    const step=e.patrolStep++,angle=e.id*1.71+step*2.399963;
    const radius=60+(step%4)*19;
    const p={x:home.x+Math.cos(angle)*radius,y:home.y+Math.sin(angle)*radius};
    if(distance(e,p)>42&&clearWalk(layout,veins,e,p,profile.radius))return p;
  }
  return clearWalk(layout,veins,e,home,profile.radius)?home:null;
}
function walkCreature(layout,veins,e,heading,speed,ms,limit=Infinity){
  const movement=Math.min(speed*ms/1000,limit);
  if(movement<=0)return 0;
  const before={x:e.x,y:e.y},r=caveCreatureProfile(e).radius;
  const steps=Math.ceil(movement/6);
  for(let i=0;i<steps;i++){
    const nx=e.x+heading.x*movement/steps,ny=e.y+heading.y*movement/steps;
    if(caveCanStand(layout,veins,nx,e.y,r))e.x=nx;
    if(caveCanStand(layout,veins,e.x,ny,r))e.y=ny;
  }
  return distance(before,e);
}
function sporeAt(e,profile,time,spread=0,index=0){
  const c=Math.cos(spread),s=Math.sin(spread);
  const dx=e.aimX*c-e.aimY*s,dy=e.aimX*s+e.aimY*c;
  return {id:e.id+':'+e.windup+(index?':'+index:''),x:e.x,y:e.y,dx,dy,until:time+1700,
    originX:e.x,originY:e.y,originZ:e.aimZ??10,slope:e.species==='prism'?0:e.aimSlope??0,damage:profile.sporeDamage,...(e.species==='prism'?{kind:'prism'}:null)};
}
function aimSpore(e,profile,d,target,range,layout,time){
  e.windupDuration=profile.sporeWindup;
  e.windup=time+e.windupDuration;e.aimX=d.x;e.aimY=d.y;
  // A flying seed is world-straight and remains locked at the warning angle.
  e.aimZ=(layout.relief?.height(e.x,e.y)??0)+(profile.shotHeight??10);
  e.aimSlope=((layout.relief?.height(target.x,target.y)??0)+10-e.aimZ)/Math.max(1,range);
  e.fanCount=e.species==='warden'?(caveCreatureFury(e)?5:3):e.species==='prism'?(caveCreatureFury(e)?10:8):1;
  e.ringOffset=e.species==='prism'?(e.attackCount%2?Math.PI/e.fanCount:0):0;
}
function armPulse(e,profile,time,target){
  e.pulseDuration=profile.pulseWindup;e.pulseAt=time+e.pulseDuration;
  e.pulseRadius=profile.pulseRadius;e.pulseX=['spindle','prism'].includes(e.species)?target.x:e.x;e.pulseY=['spindle','prism'].includes(e.species)?target.y:e.y;
}
function attackDecision(e,profile,range){
  if(e.species==='spindle')return range<profile.range?'pulse':null;
  if(e.species==='burrower')return range<profile.range?'burrow':null;
  if(e.species==='prism')return range<profile.range?(e.attackCount%2===1?'pulse':'spore'):null;
  if(e.species==='crusher'){
    if(range<profile.pulseRadius*.92&&(e.attackCount%2===0||range<36))return 'pulse';
    if(range<profile.range)return 'charge';
    return null;
  }
  if(e.species==='warden'){
    // Alternate the two threats at close range. At distance the boss launches
    // a readable fan; the middle remains dodgeable and terrain blocks it.
    if(range<profile.pulseRadius*.92&&e.attackCount%2===0)return 'pulse';
    if(range<profile.range)return 'spore';
    return null;
  }
  if(profile.pulseRadius)return range<profile.pulseRadius*.92?'pulse':null;
  if(profile.sporeWindup)return range<profile.range?'spore':null;
  return range<profile.range?'charge':null;
}
export function stepCaveCreature(layout,veins,e,target,time,ms){
  const profile=caveCreatureProfile(e),species=e.species??caveCreatureSpecies(e.id);
  const range=target?distance(e,target):Infinity;
  const visible=range<(isCaveBoss(e)?370:300)&&clearWalk(layout,[],e,target,3);
  const event={spore:null,spores:[],hit:false,contact:null,burst:null};
  const face=p=>{const d=direction(e,p);if(Math.hypot(d.x,d.y)>.01){e.headingX=d.x;e.headingY=d.y;}return d;};
  if(e.pulseAt){
    if(time>=e.pulseAt){
      event.burst={x:e.pulseX??e.x,y:e.pulseY??e.y,radius:e.pulseRadius??profile.pulseRadius,
        damage:profile.pulseDamage,sourceId:e.id};
      e.pulseAt=0;e.pulseFlashAt=time+340;e.recover=time+profile.pulseRecover*(caveCreatureFury(e)?.82:1);
    }
    return event;
  }
  if(e.windup){
    if(time>=e.windup){
      if(species==='prism'){
        const angles=prismRingAngles(e.fanCount??8,e.ringOffset??0);
        event.spore=sporeAt(e,profile,time,angles[0]);
        event.spores=angles.slice(1).map((a,i)=>sporeAt(e,profile,time,a,i+1));
        e.exposedUntil=time+1050;
      }else{
        event.spore=sporeAt(e,profile,time);
        if(e.fanCount>1){
          const count=e.fanCount,indexes=count===5?[-2,-1,1,2]:[-1,1],spread=count===5?.26:.34;
          event.spores=indexes.map((n,i)=>sporeAt(e,profile,time,n*spread,i+1));
        }
      }
      e.windup=0;e.recover=time+profile.sporeRecover*(caveCreatureFury(e)?.86:1);
    }
    return event;
  }
  if(e.charge){
    if(species==='burrower')return stepBurrow(layout,veins,e,profile,time,ms,event);
    if(species==='crusher')return stepCrusherCharge(layout,veins,e,profile,time,ms,event,target);
    if(time<e.charge)return event;
    if(time>=e.charge+profile.chargeTime){
      e.charge=0;e.recover=time+profile.recover;e.coastUntil=time+profile.coast;
    }else{
      walkCreature(layout,veins,e,{x:e.headingX,y:e.headingY},profile.chargeSpeed,ms);
      event.contact={x:e.x,y:e.y,radius:species==='skitter'?24:30,damage:profile.chargeDamage};
      event.hit=Boolean(target&&distance(e,target)<event.contact.radius);
      return event;
    }
  }
  // The Crusher is heavy and must lower/reseal its split armor while in
  // recovery. Unlike a runner it cannot pursue during this counter window.
  if(['crusher','prism','burrower'].includes(species)&&time<e.recover)return event;
  if(time<(e.coastUntil??0)){
    const fraction=(e.coastUntil-time)/Math.max(1,profile.coast);
    if(walkCreature(layout,veins,e,{x:e.headingX,y:e.headingY},profile.chase+129*fraction,ms)>.01)return event;
    e.coastUntil=0;
  }
  const attack=visible&&time>=e.recover?attackDecision(e,profile,range):null;
  if(attack){
    const d=face(target);e.attackCount=(e.attackCount??0)+1;
    if(attack==='spore')aimSpore(e,profile,d,target,range,layout,time);
    else if(attack==='pulse')armPulse(e,profile,time,target);
    else if(attack==='burrow')startBurrow(layout,veins,e,profile,d,range,time);
    else if(species==='crusher')startCrusherCharge(layout,veins,e,profile,d,time);
    else e.charge=time+profile.chargeWindup;
    e.patrolGoal=null;e.patrolWait=0;
    return event;
  }
  if(visible){
    if(species==='skitter'&&time<e.recover&&range<100){
      // A quick opportunist retreats and makes a sideways pass after a leap.
      // Fixed handedness per ID prevents oscillation and keeps the motion fair.
      const d=direction(e,target),sign=e.id%2?1:-1;
      const flee={x:-d.x*.85-d.y*.52*sign,y:-d.y*.85+d.x*.52*sign};
      face({x:e.x+flee.x,y:e.y+flee.y});
      if(walkCreature(layout,veins,e,flee,106,ms)>.01){e.patrolGoal=null;return event;}
    }else if(profile.chase){
      const d=direction(e,target);let heading=d;
      const keep=species==='warden'?88:species==='prism'?150:species==='crusher'?90:species==='bell'?48:35;
      if(species==='skitter'&&range>140){
        const sign=e.id%2?1:-1;
        heading={x:d.x*.91-d.y*.414*sign,y:d.y*.91+d.x*.414*sign};
      }
      if(range>keep){
        face({x:e.x+heading.x,y:e.y+heading.y});
        if(walkCreature(layout,veins,e,heading,profile.chase,ms,range-keep)>.01){e.patrolGoal=null;return event;}
      }
    }
  }
  if(time<e.patrolWait)return event;
  if(!e.patrolGoal)e.patrolGoal=patrolGoal(layout,veins,e,profile);
  if(!e.patrolGoal){e.patrolWait=time+600;return event;}
  const remaining=distance(e,e.patrolGoal);
  if(remaining<3||walkCreature(layout,veins,e,face(e.patrolGoal),profile.patrol,ms,remaining)<.01){
    e.patrolGoal=null;e.patrolWait=time+500+(e.id*193+e.patrolStep*137)%1000;
  }
  return event;
}
