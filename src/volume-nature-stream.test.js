import {test} from 'node:test';
import assert from 'node:assert/strict';
import {volumeNatureRadius,volumeNatureOpacity} from './volume-nature-stream.js';
test('preload covers normal and ultrawide view at maximum zoom plus motion guard',()=>{
 for(const [w,h] of [[1280,720],[1920,1080],[2560,1080],[3440,1440],[2560,720]]){
  const half=1150*Math.tan(55*Math.PI/360),visible=Math.hypot(half*w/h,half/Math.sin(Math.PI/4));
  assert.ok(volumeNatureRadius(w,h)>=visible+150,`${w}x${h}`);
 }
 assert.equal(volumeNatureRadius(400,800),1850);assert.equal(volumeNatureRadius(8000,400),2800);
});
test('new distant nature fades smoothly without hiding nearby collision',()=>{
 assert.equal(volumeNatureOpacity(0,1500),0);assert.equal(volumeNatureOpacity(140,1500),.5);assert.equal(volumeNatureOpacity(280,1500),1);assert.equal(volumeNatureOpacity(0,100),1);
});
