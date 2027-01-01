import test from 'node:test';
import assert from 'node:assert/strict';
import {createGraphicsSettings,GRAPHICS_DEFAULTS} from './graphics-settings.js';
test('each effect toggles independently, persists and the shader is absent when no GPU effects are selected',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)},s=createGraphicsSettings(storage);
 assert.equal(s.shaderActive,false);s.set('bloom',true);assert.equal(s.shaderActive,true);assert.equal(s.enabled('grade'),false);
 s.set('grade',true);s.set('bloom',false);assert.equal(s.shaderActive,true);s.set('grade',false);assert.equal(s.shaderActive,false);
 s.set('lights',false);assert.equal(createGraphicsSettings(storage).enabled('lights'),false);s.reset();assert.deepEqual(s.state,GRAPHICS_DEFAULTS);
});

test('camera lock persists independently and never enables a postprocess shader',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)},s=createGraphicsSettings(storage);
 assert.equal(s.enabled('cameraLock'),false);s.set('cameraLock',true);assert.equal(s.shaderActive,false);
 assert.equal(createGraphicsSettings(storage).enabled('cameraLock'),true);s.reset({preserveCamera:true});assert.equal(s.enabled('cameraLock'),true);s.reset();assert.equal(s.enabled('cameraLock'),false);
});

test('stellar and cave shadow options persist independently without enabling postprocessing',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)},s=createGraphicsSettings(storage);
 assert.equal(s.enabled('starShadows'),true);assert.equal(s.enabled('caveShadows'),true);
 s.set('caveShadows',false);assert.equal(s.enabled('starShadows'),true);assert.equal(s.shaderActive,false);
 const restored=createGraphicsSettings(storage);assert.equal(restored.enabled('caveShadows'),false);assert.equal(restored.enabled('starShadows'),true);
 restored.set('starShadows',false);restored.set('caveShadows',true);assert.equal(restored.enabled('starShadows'),false);assert.equal(restored.shaderActive,false);
});
