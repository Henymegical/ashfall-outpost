import test from 'node:test';import assert from 'node:assert/strict';
import {volumePixelStep,volumePixelLayerSize} from './volume-pixel-depth-layer.js';
test('world machinery pixel grid tracks zoom, matches authored normal scale, and does not waste a composite at 1px',()=>{
 const camera={width:1280,height:800,distance:580,scale:768};assert.equal(volumePixelStep(camera),2);assert.deepEqual(volumePixelLayerSize(camera),{step:2,width:640,height:400});
 assert.equal(volumePixelStep({...camera,scale:390}),1);assert.equal(volumePixelStep({...camera,scale:1485}),4);assert.deepEqual(volumePixelLayerSize({...camera,width:1279,height:799}),{step:2,width:640,height:400});assert.equal(volumePixelStep({...camera,scale:100000}),5);
});

import {createVolumePixelDepthLayer,VOLUME_PIXEL_TARGET_BUDGET} from './volume-pixel-depth-layer.js';
import {createPlanetVolume,vnorm,vscale,vadd,planetSurfaceRadius} from '../shared/simulation/planet-volume.js';
import {makePlanetCamera,planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {safeVolumeExteriorCamera} from './volume-interior-camera.js';
function pixelGl(width=1900,height=950,{failOn=Infinity}={}){
 let id=0,constant=1000,framebuffer=null,view=[],activeUnit=0,texture=null;const constants=new Map(),calls={fbos:0,textures:0,deletedFbos:0,deletedTextures:0,clears:[],draws:[],images:[]};
 const gl=new Proxy({}, {get(_,key){if(typeof key==='string'&&/^[A-Z_0-9]+$/.test(key)){if(!constants.has(key))constants.set(key,constant++);return constants.get(key);}return ({
  createFramebuffer:()=>({id:++id,kind:'target',count:++calls.fbos}),createTexture:()=>({id:++id,kind:'texture',count:++calls.textures}),createShader:()=>++id,createProgram:()=>++id,createBuffer:()=>++id,getShaderParameter:()=>true,getProgramParameter:()=>true,getUniformLocation:()=>0,getAttribLocation:()=>0,checkFramebufferStatus:()=>calls.fbos>=failOn?0:gl.FRAMEBUFFER_COMPLETE,
  bindFramebuffer:(_,f)=>{framebuffer=f;},viewport:(...a)=>{view=a;},activeTexture:n=>{activeUnit=n;},bindTexture:(_,t)=>{texture=t;},texImage2D:(_t,_l,_f,w,h)=>calls.images.push({texture:texture?.id,w,h}),deleteFramebuffer:()=>{calls.deletedFbos++;},deleteTexture:()=>{calls.deletedTextures++;},clear:mask=>calls.clears.push({id:framebuffer?.id,w:view[2],h:view[3],mask}),drawArrays:()=>calls.draws.push({id:framebuffer?.id,w:view[2],h:view[3]})
 })[key]??(()=>{});}});
 const renderer={gl,width,height,currentFramebuffer:{webGLFramebuffer:{id:'phaser'},renderTexture:{width,height}},contextLost:false};return {renderer,calls};
}
test('real mixed horizon to overhead and orbit trace reuses two depth targets while clearing/compositing every frame',()=>{
 const world=createPlanetVolume(117167442),n=vnorm([-.11,.07,1]),p=vscale(n,planetSurfaceRadius(world,n)),frame=planetTangentBasis(p),reports=[];
 for(const zoom of [1,1.8]){const {renderer,calls}=pixelGl(),layer=createVolumePixelDepthLayer(renderer);assert.ok(layer?.enabled);let prior=null,oldAllocations=0,draws=0;const ids=new Map();
  for(let i=0;i<360;i++){const yaw=i*Math.PI/45,pitch=.087+1.397*(.5+.5*Math.sin(i*.15)),focus=vadd(p,vscale(frame.forward,25*Math.sin(i*.07))),base=makePlanetCamera(focus,frame,{yaw,pitch,distance:580,zoom,perspective:.16,near:3,width:1900,height:950}),c=safeVolumeExteriorCamera(world,base,p,base.scale/base.distance),dims=volumePixelLayerSize(c);if(dims.step<=1)continue;const key=dims.width+':'+dims.height;if(prior!==key)oldAllocations++;prior=key;const ctx=layer.begin(c);assert.equal(ctx.pixelWidth,dims.width);assert.equal(ctx.pixelHeight,dims.height);assert.equal(ctx.step,dims.step);const clear=calls.clears.at(-1);assert.deepEqual([clear.w,clear.h],[dims.width,dims.height]);assert.equal(clear.mask,renderer.gl.COLOR_BUFFER_BIT|renderer.gl.DEPTH_BUFFER_BIT);if(ids.has(key))assert.equal(clear.id,ids.get(key));else ids.set(key,clear.id);layer.composite(ctx);assert.deepEqual(calls.draws.at(-1),{id:'phaser',w:1900,h:950});draws++;}
  assert.ok(oldAllocations>=8);assert.equal(layer.metrics.allocations,2);assert.equal(layer.metrics.reuses,draws-2);assert.ok(layer.metrics.retainedPixels<=VOLUME_PIXEL_TARGET_BUDGET);assert.equal(calls.clears.length,draws);assert.equal(calls.draws.length,draws);assert.equal(calls.fbos,2);assert.equal(calls.textures,4);reports.push({zoom,draws,oldAllocations,newAllocations:layer.metrics.allocations,clears:calls.clears.length,retainedPixels:layer.metrics.retainedPixels});layer.destroy();assert.equal(calls.deletedFbos,2);assert.equal(calls.deletedTextures,4);
 }
 console.log('PIXEL_TARGET_SWEEP',JSON.stringify(reports));
});
test('pixel target cache obeys memory budget, evicts cold sizes, and context restoration never reuses a stale GPU texture',()=>{
 const {renderer,calls}=pixelGl(3840,2160),layer=createVolumePixelDepthLayer(renderer),camera={width:3840,height:2160,distance:580,scale:768};let c=layer.begin(camera);assert.equal(c.step,2);assert.equal(layer.metrics.targets,1);const oldId=calls.clears.at(-1).id;layer.restore(c);c=layer.begin({...camera,scale:1200});assert.equal(c.step,3);assert.equal(layer.metrics.targets,1);assert.ok(layer.metrics.retainedPixels<=VOLUME_PIXEL_TARGET_BUDGET);assert.equal(calls.deletedFbos,1);layer.restore(c);c=layer.begin(camera);assert.notEqual(calls.clears.at(-1).id,oldId);assert.equal(layer.metrics.evictions,2);layer.restore(c);const before=calls.clears.at(-1).id;layer.reset();assert.equal(layer.metrics.targets,0);c=layer.begin(camera);assert.notEqual(calls.clears.at(-1).id,before);layer.restore(c);layer.destroy();assert.equal(layer.enabled,false);
});

test('incomplete cold target disables the optional batch layer and releases both the failed and retained framebuffer',()=>{
 const {renderer,calls}=pixelGl(1900,950,{failOn:2}),layer=createVolumePixelDepthLayer(renderer),camera={width:1900,height:950,distance:580,scale:768};const c=layer.begin(camera);assert.ok(c);layer.restore(c);assert.equal(layer.begin({...camera,scale:1200}),null);assert.equal(layer.enabled,false);assert.equal(layer.metrics.targets,0);assert.equal(calls.deletedFbos,2);assert.equal(calls.deletedTextures,4);assert.equal(layer.begin(camera),null);layer.destroy();
});
