import test from 'node:test';
import assert from 'node:assert/strict';
import {cacheOcclusionMask} from './occlusion-mask.js';
import {volumePropCoverage,volumePropOpacity,volumeRenderDepth} from './volume-occlusion.js';
function fixture(zoom=1){
 const source={width:60,height:60};const pixels=new Uint8Array(60*60*4);for(let y=5;y<53;y++)for(let x=10;x<50;x++)pixels[(y*60+x)*4+3]=255;cacheOcclusionMask(source,pixels);
 const view={x:100,y:100,scaleX:zoom,scaleY:zoom,displayWidth:60*zoom,displayHeight:60*zoom,displayOriginX:30,displayOriginY:50,texture:{getSourceImage:()=>source}};
 return {prop:{kind:'crate',view},actor:{x:100,y:100,occlusionSpans:[[-8,-31,8,0]]},projection:{z:500},avatar:{z:525,scale:zoom}};
}
test('only actual foreground pixels obscure the actor, at every zoom; opacity stays partially visible',()=>{
 for(const z of [.5,1,1.9]){const {prop,actor,projection,avatar}=fixture(z);assert.ok(volumePropCoverage(prop,actor,projection,z,avatar)>.8);
  assert.equal(volumePropCoverage(prop,actor,{z:550},z,avatar),0);
  assert.equal(volumePropCoverage(prop,{...actor,x:actor.x+100*z},projection,z,avatar),0);
  for(let i=0;i<60;i++)prop.volumeOpacity=volumePropOpacity(prop,actor,projection,z,avatar,16);
  assert.ok(prop.volumeOpacity>=.5&&prop.volumeOpacity<.51);
  for(let i=0;i<60;i++)prop.volumeOpacity=volumePropOpacity(prop,actor,{z:550},z,avatar,16);
  assert.ok(prop.volumeOpacity>.99);
 }
 assert.ok(volumeRenderDepth({far:4300},{z:500})>volumeRenderDepth({far:4300},{z:525}));
});
