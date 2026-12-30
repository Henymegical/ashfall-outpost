import {withYaw} from './projection.js';
import {createTerrain,withTerrain} from '../shared/simulation/terrain.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {relativeHeightScale,projectHeightLens,unprojectHeightLens,makeHeightField} from './height-perspective.js';
test('the same elevation keeps normal size; lower shrinks and higher grows',()=>{
  for(const height of [-72,0,96]){
    assert.equal(relativeHeightScale(height,height,150),1);
    assert.ok(relativeHeightScale(height-70,height,150)<.95);
    assert.ok(relativeHeightScale(height+70,height,150)>1.05);
  }
});
test('lens ground projection and pointer inverse agree for slopes and plateaus',()=>{
  const field=makeHeightField(2240,1920,24),focus={x:1400,y:300};
  for(const reference of [-72,0,96])for(let x=350;x<2400;x+=130)for(let y=-400;y<1200;y+=150){
    const p={x,y},q=projectHeightLens(p,focus,reference,field.heightAt),back=unprojectHeightLens(q,focus,reference,field.heightAt);
    assert.ok(Math.hypot(back.x-x,back.y-y)<.6,`${x},${y} error ${Math.hypot(back.x-x,back.y-y)}`);
  }
});
test('rotating field reuses buffers without leaking geometry from another seed or yaw',()=>{
  const workspace={};
  let data,blur;
  for(const seed of [54,937])withTerrain(createTerrain(seed),()=>{
    for(const yaw of [-30,-7,15,37,60,150,240])withYaw(yaw,()=>{
      const f=makeHeightField(2240,1920,12,true,workspace);
      if(data){assert.equal(f.data,data);assert.equal(workspace.blur,blur);}
      data=f.data;blur=workspace.blur;
      const fresh=makeHeightField(2240,1920,12,true);
      assert.equal(f.x,fresh.x);assert.equal(f.y,fresh.y);
      assert.deepEqual(f.data,fresh.data);
    });
  });
});

test('integer height blur is byte-identical to the former separable calculation',async()=>{
 const {blurHeightSamples}=await import('./height-perspective.js');
 for(const [w,h] of [[1,1],[2,4],[4,2],[5,5],[19,27],[256,190]]){
   const data=Uint8Array.from({length:w*h},(_,i)=>(i*31+((i*i)>>>2)+17)%256),expected=data.slice(),tmp=new Float32Array(data.length);
   for(let j=0;j<h;j++)for(let i=0;i<w;i++){
     const n=j*w+i;tmp[n]=(data[j*w+Math.max(0,i-2)]+4*data[j*w+Math.max(0,i-1)]+6*data[n]+4*data[j*w+Math.min(w-1,i+1)]+data[j*w+Math.min(w-1,i+2)])/16;
   }
   for(let j=0;j<h;j++)for(let i=0;i<w;i++)expected[j*w+i]=Math.round((tmp[Math.max(0,j-2)*w+i]+4*tmp[Math.max(0,j-1)*w+i]+6*tmp[j*w+i]+4*tmp[Math.min(h-1,j+1)*w+i]+tmp[Math.min(h-1,j+2)*w+i])/16);
   assert.deepEqual(blurHeightSamples(data,w,h,{}),expected);
 }
});
