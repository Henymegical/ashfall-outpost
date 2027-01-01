import {assemblyState,smeltingJob} from './materials.js';
import {totalCargo} from './inventory.js';
// A small, bounded ecology. These are native species with different rules,
// not alternate skins of the same rush attacker. The server and solo call
// these same pure simulation functions; clients render only their state.
export const SURFACE_SPECIES=Object.freeze({
  skitter:{health:2,speed:162,aggro:175,territory:195,reach:24,windup:310,cooldown:920,damage:6,bodyRadius:7,loot:'fiber'},
  shellback:{health:5,speed:82,aggro:205,territory:235,reach:34,windup:650,cooldown:1650,damage:13,bodyRadius:11,loot:'stone'},
  bloom:{health:3,speed:0,aggro:92,territory:0,reach:68,windup:820,cooldown:2400,damage:12,bodyRadius:8,loot:'fiber'},
  mimic:{health:4,speed:35,aggro:126,territory:105,reach:74,windup:900,cooldown:2100,damage:14,bodyRadius:10,loot:'stone',arc:.7},
  glider:{health:2,speed:195,aggro:205,territory:220,reach:25,windup:440,cooldown:1450,damage:7,bodyRadius:7,loot:'fiber',arc:.45},
  roottrap:{health:5,speed:0,aggro:132,territory:0,reach:96,windup:1120,cooldown:2700,damage:17,bodyRadius:10,loot:'fiber',arc:.76},
  grazer:{health:2,speed:57,aggro:0,territory:105,reach:0,windup:0,cooldown:0,damage:0,bodyRadius:9,loot:'fiber',passive:true},
  raider:{health:3,speed:115,aggro:160,territory:Infinity,reach:26,windup:500,cooldown:1350,damage:8,bodyRadius:8,loot:null},
});
export const surfaceLoot=enemy=>{const p=surfaceProfile(enemy.kind),loot=p.loot?{[p.loot]:1}:{};if(['shellback','roottrap'].includes(enemy.kind))loot.membrane=1;if(enemy.kind==='glider')loot.membrane=1;return loot;};
export const surfaceProfile=kind=>SURFACE_SPECIES[kind]??SURFACE_SPECIES.raider;
// On the spherical planet raids are a response to actual industrial exposure,
// not a tax on the count of defensive buildings. Idle generators remain local
// environmental noise, but a quiet camp cannot build an endless raid timer.
export function volumeIndustrialPressure(units,{haulActive=false}={}){
 const live=units.filter(u=>u.hp>0&&u.enabled!==false&&u.powered);let active=haulActive?1.15:0,belts=0;
 for(const u of live){
  if(u.kind==='drill'&&u.process&&totalCargo(u)===0)active+=1.2;
  else if(u.kind==='furnace'&&smeltingJob(u))active+=1.1;
  else if(u.kind==='assembler'&&assemblyState(u).ready)active+=1.0;
  else if(u.kind==='feeder'&&totalCargo(u)>0)active+=.12;
  else if(u.kind==='belt'&&totalCargo(u)>0)belts++;
 }
 active+=Math.min(.8,belts*.035);
 const presence=Math.min(.7,live.filter(u=>u.kind==='machine').length*.2);
 return {active,presence};
}
export function baseThreat(units,noise=0,{volume=false,haulActive=false}={}){
  {const {active,presence}=volumeIndustrialPressure(units,{haulActive}),pressure=active+presence+Math.min(noise,15)*.15;return {pressure,activity:active,level:Math.min(5,Math.floor(pressure/2)),interval:Math.max(95000,210000-pressure*12000)};}

}
