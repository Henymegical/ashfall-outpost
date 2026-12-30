import {createMatch,addPlayer,applyCommand,stepMatch} from '../shared/simulation/match.js';
import {performance} from 'node:perf_hooks';
import {mkdir,writeFile} from 'node:fs/promises';
const seeds=(process.env.SOAK_SEEDS??'8237,54,123,17,937,456').split(',').map(Number);
const duration=Number(process.env.SOAK_MINUTES??30)*60000;
const dt=50,label=process.env.SOAK_LABEL??'current';if(!/^[a-z0-9_-]+$/i.test(label))throw Error('invalid label');
const report=[];
// Test fixture: the player is placed at the legal cave entry after real build
// commands, then the ordinary authoritative simulation runs every fixed step.
// This isolates base survival/production, not a human route or rendered FPS.
for(const seed of seeds){
 for(const variant of (process.env.SOAK_MAINTENANCE==='1'?['undefended','defended','maintained']:['undefended','defended'])){
  const defended=variant!=='undefended',maintained=variant==='maintained';
  const start=performance.now(),match=createMatch(0,seed),p=addPlayer(match,'explorer');
  if(defended)for(const [kind,x,y] of [['machine',1344,960],['turret',1024,928],['turret',1248,896],['drill',1216,1088],['belt',1184,1088],['belt',1152,1088],['furnace',1088,1088]]){
   const result=applyCommand(match,p,{type:'build',kind,x,y,dir:2,portLane:0});if(result.error)throw Error(`${seed}: cannot build ${kind}: ${result.error}`);
  }
  if(maintained){
   // Late-tier fixture supplies only legitimate raw crafting ingredients, not buildings, repairs or power.
   Object.assign(p.bag,{metal:7,stone:4,alloy:1});
   for(const kind of ['drill','repairbay'])if(applyCommand(match,p,{type:'craft',kind,quantity:1}).error)throw Error('maintenance craft failed '+seed);
   for(const [kind,x,y,dir] of [['drill',1280,1088,3],['belt',1280,1056,2],['repairbay',1216,1024,2]]){
    const result=applyCommand(match,p,{type:'build',kind,x,y,dir,portLane:0});if(result.error)throw Error(`${seed}: cannot build maintenance ${kind}: ${result.error}`);
   }
  }
  Object.assign(p,match.terrain.entry);if(applyCommand(match,p,{type:'cave-door'}).error)throw Error('entry failed');
  const health=p.health,initialCore=match.coreHealth;let maxEnemies=0,maxRounds=0,firstRaid=null,firstDamage=null,maxThreat=0,maxMetal=0;
  const checkpoints=[];let lastHealth=match.coreHealth,lastWave=0,lastWaveAt=0,maxWaveGap=0,repairedCore=0;
  for(let t=0;t<duration&&match.phase!=='lost'&&match.phase!=='won';t+=dt){
   stepMatch(match,dt);maxEnemies=Math.max(maxEnemies,match.enemies.length);maxRounds=Math.max(maxRounds,match.rounds.length,match.visibleRounds.length);maxThreat=Math.max(maxThreat,match.threatLevel);maxMetal=Math.max(maxMetal,match.units.reduce((n,u)=>n+u.metal,0));
   if(firstRaid===null&&match.wave>0)firstRaid=match.time;
   if(firstDamage===null&&match.coreHealth<initialCore)firstDamage=match.time;
   repairedCore+=Math.max(0,match.coreHealth-lastHealth);
   if(match.wave!==lastWave){maxWaveGap=Math.max(maxWaveGap,match.time-lastWaveAt);lastWaveAt=match.time;}
   if(match.wave!==lastWave||match.coreHealth!==lastHealth){if(checkpoints.length<40)checkpoints.push({at:match.time,wave:match.wave,core:match.coreHealth,units:match.units.length,enemies:match.enemies.length});lastWave=match.wave;lastHealth=match.coreHealth;}
  }
  const item={seed,defended,maintained,variant,repairedCore,simulatedMinutes:match.time/60000,phase:match.phase,core:match.coreHealth,playerHealth:p.health,playerZone:p.zone,waves:match.wave,firstRaid,firstDamage,maxEnemies,maxRounds,maxThreat,maxMetal,maxWaveGap:Math.max(maxWaveGap,match.time-lastWaveAt),
   metal:match.units.reduce((n,u)=>n+u.metal,0),ore:match.units.reduce((n,u)=>n+u.ore,0),units:match.units.map(u=>({kind:u.kind,hp:u.hp,powered:u.powered})),elapsedMs:Math.round(performance.now()-start),checkpoints};
  if(p.health!==health)throw Error('absent explorer took surface damage '+JSON.stringify(item));
  if(defended&&(!item.maxMetal||item.simulatedMinutes<5))throw Error('starter defense/production failed '+JSON.stringify(item));
  if(!defended&&(firstRaid===null||firstDamage===null))throw Error('undefended base did not face real threat '+JSON.stringify(item));
  report.push(item);console.log(JSON.stringify({...item,checkpoints:undefined,units:undefined}));
 }
}
await mkdir('.dot-reports',{recursive:true});await writeFile('.dot-reports/simulation-soak-'+label+'.json',JSON.stringify(report,null,2));
