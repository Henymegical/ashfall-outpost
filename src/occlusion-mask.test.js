import {pixelImage} from './pixel-brush.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {alphaCoverage,prepareOcclusionMask,spriteCoverage,coverageNeedsReadback} from './occlusion-mask.js';
test('prepared sprite mask preserves the exact original alpha threshold',()=>{
 const raw=new Uint8ClampedArray(256*4);for(let i=0;i<256;i++)raw[i*4+3]=i;
 const mask=alphaCoverage(raw);assert.equal(mask.length,256);
 for(let i=0;i<256;i++)assert.equal(mask[i],+(i>175));
});
test('sprite mask is read only once and reused on encounter',()=>{
 let reads=0;const source={width:2,height:1,getContext:()=>({getImageData:()=>{reads++;return {data:new Uint8ClampedArray([0,0,0,0,0,0,0,200])};}})};
 const mask=prepareOcclusionMask(source);assert.deepEqual([...mask],[0,1]);assert.equal(spriteCoverage(source),mask);assert.equal(prepareOcclusionMask(source),mask);assert.equal(reads,1);
});

test('idle atlas preparation paints the actual texture and mask once without creating a scene object',()=>{
 let reads=0,paints=0,refreshes=0,objects=0;const textures=new Map();
 const scene={textures:{exists:key=>textures.has(key),get:key=>textures.get(key),createCanvas(key,width,height){
  const data=new Uint8ClampedArray(width*height*4);data[3]=255;
  const context={translate(){},fillRect(){paints++;},getImageData(){reads++;return {data};}};
  const source={width,height,getContext:()=>context};
  const tex={context,getSourceImage:()=>source,refresh(){refreshes++;},setFilter(){}};textures.set(key,tex);return tex;
 }},add:{image(){objects++;throw Error('texture-only path allocated a scene object');}}};
 const draw=()=>pixelImage(scene,'idle-atlas',0,0,-4,-4,4,4,g=>g.fillStyle(0xffffff).fillRect(-3,-3,3,3),null,true,true);
 const tex=draw();assert.equal(tex,draw());assert.equal(objects,0);assert.equal(paints,1);assert.equal(refreshes,1);assert.equal(reads,1);
 assert.equal(spriteCoverage(tex.getSourceImage())[0],1);
});

test('alpha scratch mirrors rectangles but never reads original artwork canvas',()=>{
 const calls=[];let scratchAlpha=[170,181],originalAlpha=[0,255];
 const fake=(name)=>{
  const context={alpha:1,translate:(...a)=>calls.push([name,'translate',...a]),fillRect(...a){calls.push([name,'fillRect',this.globalAlpha,...a]);},getImageData(){calls.push([name,'read']);const a=name==='scratch'?scratchAlpha:originalAlpha;return {data:new Uint8ClampedArray([0,0,0,a[0],0,0,0,a[1]])};}};
  return context;
 };
 const scratch={getContext(kind,options){assert.equal(kind,'2d');assert.equal(options.willReadFrequently,true);return fake('scratch');}};
 const old=globalThis.document;globalThis.document={createElement(tag){assert.equal(tag,'canvas');return scratch;}};
 try{
  const original=fake('original'), source={width:2,height:1,getContext:()=>original};
  const tex={context:original,getSourceImage:()=>source,refresh(){calls.push(['texture','refresh']);},setFilter(){}};
  let exists=false;const scene={textures:{exists:()=>exists,get:()=>tex,createCanvas(){exists=true;return tex;}}};
  pixelImage(scene,'same-art',0,0,-1,-1,1,1,g=>g.fillStyle(0x33ffee,.75).fillRect(-3,-3,3,3),null,true,true);
  assert.deepEqual([...spriteCoverage(source)],[0,1]);
  assert.deepEqual(calls.filter(a=>a[0]==='original').map(a=>a.slice(1)),calls.filter(a=>a[0]==='scratch'&&a[1]!=='read').map(a=>a.slice(1)));
  assert.equal(calls.filter(a=>a[1]==='read').length,1);assert.deepEqual(calls.find(a=>a[1]==='read'),['scratch','read']);
  // CPU/GPU source-over can disagree at 175 versus 176: keep exact source.
  scratchAlpha=[175,0];originalAlpha=[176,0];calls.length=0;
  const source2={...source};tex.getSourceImage=()=>source2;exists=false;
  pixelImage(scene,'borderline-art-new-source',0,0,-1,-1,1,1,g=>g.fillStyle(0xffffff,.69).fillRect(-3,-3,3,3),null,true,true);
  assert.deepEqual([...spriteCoverage(source2)],[1,0]);
  assert.ok(calls.some(a=>a[0]==='original'&&a[1]==='read'));
 }finally{if(old===undefined)delete globalThis.document;else globalThis.document=old;}
});

test('near-threshold scratch alpha requires exact original coverage',()=>{
 for(let alpha=0;alpha<256;alpha++)assert.equal(coverageNeedsReadback(new Uint8ClampedArray([0,0,0,alpha])),alpha>=171&&alpha<=180);
});
