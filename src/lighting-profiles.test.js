import test from 'node:test';
import assert from 'node:assert/strict';
import {equipmentLightSpecs,equipmentLightState,lightIntensity,emitterFacing,terrainLightEllipse} from './lighting-profiles.js';
test('point emitters depend on actual machine state and shades stay bounded',()=>{
 const furnace={kind:'furnace',powered:true,enabled:true,ore:0,metal:0};
 assert.equal(equipmentLightState(furnace),'idle');furnace.ore=1;assert.equal(equipmentLightState(furnace),'working');furnace.enabled=false;assert.equal(equipmentLightState(furnace),'off');
 const drill={kind:'drill',powered:true,ore:0,deposit:{reserve:12}};assert.equal(equipmentLightState(drill),'working');drill.deposit.reserve=0;assert.equal(equipmentLightState(drill),'idle');
 for(const k of ['relay','furnace','machine','lamp','drill','turret','crate']){
   assert.ok(equipmentLightSpecs(k).length);
   for(const p of equipmentLightSpecs(k)){assert.equal(lightIntensity(p,'off',123),0);assert.ok(lightIntensity(p,'working',123)<=.8);}
 }
 assert.equal(equipmentLightSpecs('belt').length,0);
});
test('anisotropic light footprint rotates continuously and follows the slope',()=>{
 const circle=terrainLightEllipse(1,0,Math.SQRT1_2,0,0,100,100);
 assert.ok(Math.abs(circle.width-100)<1e-8);assert.ok(Math.abs(circle.height-100*Math.SQRT1_2)<1e-8);
 for(let a=0;a<360;a++){const t=a*Math.PI/180,e=terrainLightEllipse(Math.cos(t),Math.sin(t),Math.SQRT1_2,.15,-.28,110,65);assert.ok(e.width>=e.height&&e.height>0&&Number.isFinite(e.rotation));}
});

test('only actual lamps cast a broad ground pool; the core has compact muted amber emitters',()=>{
 for(const k of ['relay','furnace','machine','drill','turret','crate'])for(const light of equipmentLightSpecs(k)){
  assert.equal(light.layer,'source');assert.ok(light.width<=(light.id==='beacon-aura'?40:24)&&light.height<=(light.id==='beacon-aura'?40:24));
 }
 assert.ok(equipmentLightSpecs('lamp').some(p=>p.layer==='ground'));
 for(const light of equipmentLightSpecs('relay')){assert.ok((light.color&255)<((light.color>>16)&255));assert.ok(light.active<=(light.id==='beacon'?.6: .33));}
});

test('back-facing machine indicator does not shine through the housing',()=>{
 for(const k of ['furnace','drill','machine','crate'])for(const light of equipmentLightSpecs(k)){
  assert.equal(emitterFacing(light,0),1);assert.equal(emitterFacing(light,90),0);assert.equal(emitterFacing(light,180),0);assert.equal(emitterFacing(light,270),0);
 }
 assert.equal(emitterFacing(equipmentLightSpecs('relay')[0],180),1);
});

test('expanded relay beacon glow is local to the same blinking point and other emitters stay unchanged',()=>{
 const lights=equipmentLightSpecs('relay'),beacon=lights.find(l=>l.id==='beacon'),halo=lights.find(l=>l.id==='beacon-aura'),mast=lights.find(l=>l.id==='mast');
 assert.ok(beacon.active>.5&&halo.width>beacon.width&&halo.active<beacon.active);
 assert.deepEqual([halo.x,halo.y,halo.z,halo.layer],[beacon.x,beacon.y,beacon.z,beacon.layer]);
 assert.equal(mast.active,.23);assert.equal(lightIntensity(halo,'off'),0);
});

test('a normally powered lamp stays steady rather than faking a flicker',()=>{for(const l of equipmentLightSpecs('lamp'))assert.equal(lightIntensity(l,'working',10),lightIntensity(l,'working',10000));});
