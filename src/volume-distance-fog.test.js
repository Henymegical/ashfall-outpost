import {test} from 'node:test';import assert from 'node:assert/strict';
import {volumeFogAmount,volumeFogAt,VOLUME_FOG_COLOR,volumeFogColor,applyVolumeGraphicsFog,volumeFogOpticalDepth,volumeFogGLSL} from './volume-distance-fog.js';
test('near art stays clear and far atmosphere continuously loses contrast well before the streaming edge',()=>{
 assert.equal(volumeFogAmount(180),0);assert.ok(volumeFogAmount(400)>.1&&volumeFogAmount(400)<.3);assert.ok(volumeFogAmount(850)>.5);assert.ok(volumeFogAmount(1500)>.9);assert.ok(volumeFogAmount(2100)>.97);
 for(let d=0;d<2900;d+=2){assert.ok(volumeFogAmount(d+2)>=volumeFogAmount(d));assert.ok(volumeFogAmount(d+2)-volumeFogAmount(d)<.005);}
 assert.equal(volumeFogOpticalDepth(0),0);assert.match(volumeFogGLSL(),/smoothstep\(\.08,\.94,cutaway\)/);
});
test('fog stays anchored in world coordinates through zoom and camera yaw, and fades out inside caves',()=>{
 const p=[600,600,3000],state={actor:{position:[0,0,3072]},camera:{cutaway:0,fog:true,scale:1,yaw:0}};const a=volumeFogAt(state,p);state.camera.scale=2;state.camera.yaw=2;assert.equal(volumeFogAt(state,p),a);state.camera.cutaway=.5;assert.ok(volumeFogAt(state,p)>0&&volumeFogAt(state,p)<a);state.camera.cutaway=1;assert.equal(volumeFogAt(state,p),0);state.camera={fog:false};assert.equal(volumeFogAt(state,p),0);
});
test('fog mixes actual pixel colour toward air-light, not opacity or merely dark tint',()=>{
 assert.equal(volumeFogColor(0x000000,1),VOLUME_FOG_COLOR);assert.equal(volumeFogColor(0xffffff,1),VOLUME_FOG_COLOR);assert.equal(volumeFogColor(0x123456,0),0x123456);assert.notEqual(volumeFogColor(0x000000,.5),0x000000);
 const calls=[],view={fillStyle(...a){calls.push(a);return this;},lineStyle(...a){calls.push(a);return this;}};applyVolumeGraphicsFog(view,.5);assert.equal(view.fillStyle(0xffffff,.7),view);assert.deepEqual(calls[0],[volumeFogColor(0xffffff,.5),.7]);applyVolumeGraphicsFog(view,0);view.lineStyle(2,0x123456,.9);assert.deepEqual(calls[1],[2,0x123456,.9]);assert.equal(calls.length,2);
});
test('moving continuous air density never depends on screen angle and is bounded across cell boundaries',async()=>{
 const {volumeAtmosphereAmount,volumeMistDensity}=await import('./volume-distance-fog.js');
 const origin=[0,0,3072],a=[700,400,2980],f=volumeAtmosphereAmount(origin,a,0,true,12);
 assert.ok(f>=volumeFogAmount(Math.hypot(...a.map((v,i)=>v-origin[i]))));
 assert.equal(volumeAtmosphereAmount(origin,a,0,false,12),0);
 assert.equal(volumeAtmosphereAmount(origin,a,1,true,12),0);
 assert.ok(Math.abs(volumeAtmosphereAmount(origin,a,0,true,12)-volumeAtmosphereAmount(origin,[700.1,400,2980],0,true,12))<.003);
 assert.ok(Math.abs(volumeMistDensity(a,12)-volumeMistDensity([700.1,400,2980],12))<.005);
 assert.notEqual(volumeMistDensity(a,12),volumeMistDensity(a,300));
});
