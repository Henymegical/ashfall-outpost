import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseVolumeRaidDistrict} from './volume-industrial-district.js';
import {createMatch,addPlayer} from './match.js';
import {unit} from './factory.js';
import {volumeRaidDistrict,startVolumeRaid,serializeVolumeCombat} from './volume-combat.js';
import {volumeUnitCenter} from './volume-grid.js';
import {vlength,vsub} from './planet-volume.js';
const site=(id,position,weight)=>({id,position,weight,unit:{hp:100}});
test('isolated active clusters select true local source instead of midpoint or idle machinery',()=>{
 const core=[0,0,3072],a=site('a',[1200,0,2800],1.2),b=site('b',[1270,0,2800],1.1),c=site('c',[-1200,0,2800],1.6),idle=site('z',[0,0,3072],0);
 const d=chooseVolumeRaidDistrict([a,b,c,idle],core);assert.equal(d.id,'a');assert.ok(d.remote&&d.count===2&&d.score===2.3);assert.deepEqual(chooseVolumeRaidDistrict([idle,c,b,a],core),d);
 assert.equal(chooseVolumeRaidDistrict([site('near',[100,0,3070],1.2)],core).id,'core');
});
test('automatic raids appear around remote operating facilities and save the actual district',()=>{
 const m=createMatch(0,7,{volume:true}),p=addPlayer(m,'local'),w=m.volumeWorld,core=m.units.find(u=>u.kind==='relay'),corePoint=volumeUnitCenter(w,core);
 const add=(id,x,y)=>{const u={...unit('drill',x,y),volumeGrid:true,id,powered:true,process:'hematite',elapsed:500};m.units.push(u);m.unitsById.set(id,u);return u;};
 const a=add('remote-a',4160,3968),b=add('remote-b',4224,3968);const focus=volumeRaidDistrict(m);assert.ok(focus?.remote&&focus.count===2&&vlength(vsub(focus.position,corePoint))>700);
 assert.ok(startVolumeRaid(m));const raiders=[...m.volumeCombat.enemies.values()].filter(e=>e.raid);assert.ok(raiders.length>0&&raiders.every(e=>vlength(vsub(e.actor.position,focus.position))<760));assert.deepEqual(serializeVolumeCombat(m).raidFocus,focus);
 a.powered=false;b.powered=false;assert.equal(volumeRaidDistrict(m).id,'core');assert.ok(m.volumeCombat.raidFocus.remote,'a raid already underway retains its focus');
});
test('large clusters are scored by actual all-site activity rather than a global first-64 list',()=>{
 const core=[0,0,3072],a=Array.from({length:100},(_,i)=>site('core-noise-'+i,[40+(i%10)*2,20+Math.floor(i/10),3070],1)),b=Array.from({length:150},(_,i)=>site('remote-'+i,[1300+(i%15)*2,15+Math.floor(i/15),2740],.9));
 const focus=chooseVolumeRaidDistrict([...a,...b],core);assert.ok(focus.remote&&focus.count===150&&focus.score>130);
});
