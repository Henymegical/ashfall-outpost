import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PixelBrush} from './pixel-brush.js';
import {landmarkArtHeight,paintRemoteLandmark} from './remote-landmark-art.js';
const art=(style,w,seed)=>{
 const ops=[];let color,alpha;const r=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const g=new PixelBrush({fillStyle(c,a){color=c;alpha=a;},fillRect(x,y,w,h){ops.push([x,y,w,h,color,alpha]);}});
 paintRemoteLandmark(g,w,Math.round(w*.77),r,style);return ops;
};
test('tall landmark art is deterministic, varied, pixel-aligned and fits its real contact-origin texture',()=>{
 for(const style of ['landmark-basalt','landmark-quartz','landmark-canopy','landmark-reed']){
  for(const w of [56,60,64,68,72,76,80]){
   const h=Math.round(w*.77),height=landmarkArtHeight(style,w);
   for(let seed=1;seed<=17;seed++){
    const ops=art(style,w,10000+seed*7919),bounds={l:Math.min(...ops.map(o=>o[0])),r:Math.max(...ops.map(o=>o[0]+o[2])),t:Math.min(...ops.map(o=>o[1])),b:Math.max(...ops.map(o=>o[1]+o[3]))};
    assert.ok(bounds.t< -w*.60,style+' tall silhouette');
    assert.ok(bounds.t>=-height-12&&bounds.l>=-w*.9&&bounds.r<=w*.9&&bounds.b<=h*.58+8,JSON.stringify({style,w,bounds,height}));
    assert.ok(ops.every(o=>o.slice(0,4).every(v=>Math.abs(v/1.6-Math.round(v/1.6))<1e-8)));
    assert.deepEqual(ops,art(style,w,10000+seed*7919));
   }
   assert.notDeepEqual(art(style,w,12345),art(style,w,54321));
  }
 }
});
