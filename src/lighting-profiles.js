// Local lights are attached to a physical emitter and its real simulation
// state. Shape, palette and reach deliberately differ between machines.
const G=(id,color,width,height,x,y,idle,active)=>({id,color,width,height,x,y,idle,active,layer:'ground'});
const S=(id,color,width,height,x,y,z,idle,active,frontFace=false)=>({id,color,width,height,x,y,z,idle,active,frontFace,layer:'source'});
const PROFILES={
 relay:[
   S('beacon-aura',0xffaa61,40,38,-.23,.05,94,.025,.27),
   S('beacon',0xffbd76,23,23,-.23,.05,94,.06,.58),
   S('mast',0xffbd80,11,14,-.23,.05,78,.05,.23),
 ],
 lamp:[
   G('wash',0xffc190,178,160,0,0,0,.67),
   G('center',0xffdfaa,57,51,0,0,0,.35),
   S('bulb',0xffe6bf,27,24,0,0,35,0,.67),
 ],
 furnace:[
   S('chamber',0xffb46e,18,14,0,.39,18,.08,.42,true),
 ],
 drill:[
   S('control',0x88dfcf,15,14,-.34,-.11,23,.10,.30,true),
 ],
 machine:[
   S('indicator',0xffc58a,14,13,.22,.35,15,.10,.28,true),
 ],
 turret:[S('status',0x8bc4af,14,12,0,0,18,.08,.17)],
 synth:[S('reactor',0xf3b786,25,23,0,0,48,.09,.43)],
 repairbay:[S('service',0xffc28a,22,18,-.08,0,38,.04,.32)],
 medbay:[S('monitor',0x9fd9c0,18,13,-.08,-.02,39,.06,.22)],
 crate:[S('transfer',0x9fd9c0,13,10,0,.43,17,0,.21,true)],
};
export function equipmentLightState(p){
 if(p.enabled===false||!p.powered)return 'off';
 switch(p.kind){
  case 'synth':return p.metal>=2&&p.crystal>0&&p.alloy<8?'working':'idle';
  case 'repairbay':return p.ore>0&&p.elapsed>0?'working':'idle';
  case 'medbay':return p.fiber>0&&p.elapsed>=4500?'working':'idle';
  case 'furnace':return p.ore>0&&p.metal<8?'working':'idle';
  case 'drill':return p.ore<8&&p.deposit?.reserve>0?'working':'idle';
  case 'crate':return p.pulse>0?'working':'idle';
  default:return 'working';
 }
}
const NO_LIGHT_SPECS=Object.freeze([]);
export function equipmentLightSpecs(kind){return PROFILES[kind]??NO_LIGHT_SPECS;}
// Painted panels sit on the +Y face. Use the same snapped view as their
// sprite, so a hidden indicator never illuminates through the back of a box.
export function emitterFacing(spec,yaw){
 if(!spec.frontFace)return 1;
 const c=Math.cos(yaw*Math.PI/180),u=Math.max(0,Math.min(1,(c-.057)/.28));return u*u*(3-2*u);
}
export function lightIntensity(light,state,time=0,phase=0){
 if(state==='off')return 0;
 const base=state==='working'?light.active:light.idle;
 if(!base)return 0;
 // Restrained variation, no flashing full-screen pool. Idle remains stable.
 const stableLamp=['wash','center','bulb'].includes(light.id);
 const variation=state==='working'&&!stableLamp?(Math.sin(time*.004+phase)*.045+Math.sin(time*.0017+phase)*.025):0;
 return Math.max(0,base*(1+variation));
}
// Covariance of a world-space ellipse projected onto a sloping ground
// tangent. Works for noncircular sources and arbitrary camera directions.
export function terrainLightEllipse(c,s,tilt,gx,gy,width,height,angle=0){
 const ca=Math.cos(angle),sa=Math.sin(angle),jx=tilt*s-gx,jy=tilt*c-gy;
 const ux=(c*ca-s*sa)*width,uy=(jx*ca+jy*sa)*width;
 const vx=(-c*sa-s*ca)*height,vy=(-jx*sa+jy*ca)*height;
 const a=ux*ux+vx*vx,b=uy*uy+vy*vy,off=ux*uy+vx*vy,d=Math.hypot(a-b,2*off);
 return {width:Math.sqrt((a+b+d)/2),height:Math.sqrt(Math.max(.12*Math.min(width,height)**2,(a+b-d)/2)),rotation:Math.atan2(2*off,a-b)/2};
}
