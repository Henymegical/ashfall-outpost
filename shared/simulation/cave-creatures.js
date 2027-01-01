// Cave fauna use one deterministic catalogue in the simulation and the painter.
// IDs remain room indices: existing saves keep their depleted veins and kills.
const kinds={
  lamellid:{name:'Пластинник',hp:2,radius:8,hitRadius:11,patrol:28,chase:0,speed:32,passive:true,territory:90},
  runner:{name:'Резец',hp:3,radius:10,hitRadius:14,patrol:48,chase:92,range:104,chargeWindup:520,chargeTime:280,chargeSpeed:345,chargeDamage:17,recover:950,coast:180},
  spitter:{name:'Нектарник',hp:3,radius:10,hitRadius:15,patrol:36,chase:0,range:290,sporeWindup:850,sporeRecover:2100,sporeDamage:13,shotHeight:10},
  skitter:{name:'Скользень',hp:2,radius:9,hitRadius:12,patrol:45,chase:115,range:90,chargeWindup:690,chargeTime:200,chargeSpeed:390,chargeDamage:13,recover:1450,coast:120},
  bell:{name:'Гулун',hp:4,radius:12,hitRadius:17,patrol:34,chase:64,pulseRadius:76,pulseWindup:1060,pulseDamage:16,pulseRecover:1550},
  spindle:{name:'Сейсмопряд',hp:4,radius:12,hitRadius:17,patrol:28,chase:0,range:225,pulseRadius:58,pulseWindup:1360,pulseDamage:18,pulseRecover:2200},
  warden:{name:'Хранитель жил',boss:true,hp:14,radius:18,hitRadius:22,patrol:31,chase:63,pulseRadius:112,pulseWindup:1320,pulseDamage:24,pulseRecover:1800,resonanceInner:58,resonanceInnerDamage:18,resonanceOuterDamage:20,resonanceSecondWindup:900,resonanceExpose:1400,range:300,sporeWindup:1200,sporeRecover:1900,sporeDamage:15,shotHeight:22,reward:4},
  burrower:{name:'Сланцевый ныряльщик',hp:5,radius:12,hitRadius:16,patrol:36,chase:66,range:178,chargeWindup:850,chargeTime:620,chargeSpeed:245,chargeDamage:0,pulseRadius:46,pulseDamage:17,pulseRecover:1540,recover:1650},
  prism:{name:'Огранник глубин',boss:true,hp:22,radius:19,hitRadius:24,patrol:28,chase:42,range:310,sporeWindup:1430,sporeRecover:1920,sporeDamage:14,shotHeight:23,pulseRadius:66,pulseWindup:1120,pulseDamage:21,pulseRecover:1620,reward:7},
  crusher:{name:'Крушитель колонии',boss:true,hp:20,radius:22,hitRadius:28,patrol:29,chase:72,range:216,chargeWindup:1080,chargeTime:520,chargeSpeed:365,chargeDamage:25,contactRadius:34,recover:1900,wallRecover:2350,expose:1380,wallExpose:1840,pulseRadius:78,pulseWindup:940,pulseDamage:19,pulseRecover:1430,reward:6},
};
export const CAVE_CREATURES=Object.freeze(Object.fromEntries(Object.entries(kinds).map(([id,p])=>[id,Object.freeze(p)])));
export function caveCreatureSpecies(id){
  if(id===3||id===6)return 'spitter';
  if(id===4)return 'skitter';
  if(id===5)return 'bell';
  return ['runner','spitter','skitter','bell'][Math.max(0,id-2)%4];
}
export function caveCreatureProfile(creature){return CAVE_CREATURES[creature?.species??caveCreatureSpecies(creature?.id??2)]??CAVE_CREATURES.runner;}
export const caveCreatureMembrane=creature=>['spitter','skitter','bell','spindle','burrower','lamellid'].includes(creature.species)?1:isCaveBoss(creature)?2:0;
export const prismRingAngles=(count=8,offset=0)=>Array.from({length:count},(_,i)=>offset+i*2*Math.PI/count);
export const caveCreatureReward=creature=>creature?.reward??caveCreatureProfile(creature).reward??0;
export const isCaveBoss=creature=>Boolean(caveCreatureProfile(creature).boss);
export const caveCreatureFury=creature=>isCaveBoss(creature)&&creature.hp<=(creature.maxHp??caveCreatureProfile(creature).hp)/2;
export const caveCreatureExposed=(creature,clock)=>['crusher','prism','warden'].includes(creature?.species)&&Number.isFinite(clock)&&(creature.exposedUntil??0)>clock;
// Resolve the timing at the shot release in both solo and authoritative coop.
export const caveCreatureShotDamage=(creature,clock)=>caveCreatureExposed(creature,clock)?2:1;

// The boss always lives in one of the late rooms, chosen by shortest walking
// path distance, not just Euclidean proximity; the first four encounters stay
// gentle and predictable. The room geometry/vein IDs are not touched.
