import test from 'node:test';
import assert from 'node:assert/strict';
import {AtmosphereCameraMotion,atmosphereTransform,wrapPhase} from './atmosphere-motion.js';
const layer={scale:[4,2],zoomPower:1,parallax:1,vx:.004,vy:.001};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
test('fog samples its world centre independently of zoom or viewport size',()=>{
  for(const zoom of [.6,1,1.8,2.5]){
    const t=atmosphereTransform(840,-300,1280,800,zoom,0,layer);
    close(t.phaseX+640/t.scaleX,840/4);
    close(t.phaseY+400/t.scaleY,-300/2);
  }
  const t=atmosphereTransform(840,-300,960,540,1,0,layer);
  close(t.phaseX+480/t.scaleX,840/4);
});
test('fog depth layers move at different rates as the camera travels',()=>{
  for(const p of [.68,1,1.24]){
    const l={...layer,parallax:p},a=atmosphereTransform(0,0,800,600,1,0,l),b=atmosphereTransform(200,40,800,600,1,0,l);
    close((b.phaseX-a.phaseX)*4,200*p);
    close((b.phaseY-a.phaseY)*2,40*p);
  }
});
test('wind progresses independently of camera and phase wraps periodically',()=>{
  const a=atmosphereTransform(0,0,800,600,1,0,layer),b=atmosphereTransform(0,0,800,600,1,1000,layer);
  close((a.phaseX-b.phaseX)*4,4);close((a.phaseY-b.phaseY)*2,1);
  close(wrapPhase(-1,256),255);close(wrapPhase(257,256),1);
});
test('stationary full orbit never drags fog or motes across the screen',()=>{
  const motion=new AtmosphereCameraMotion(),p={x:1700,y:1100};
  const origin=motion.sample(2200,140,-30,p,70);
  for(let yaw=-29;yaw<=330;yaw++){
    const a=yaw*Math.PI/180;
    const t=motion.sample(p.x*Math.cos(a)-p.y*Math.sin(a),(p.x*Math.sin(a)+p.y*Math.cos(a))*Math.SQRT1_2-70,yaw,p,70);
    close(t.x,origin.x);close(t.y,origin.y);
  }
});
test('walking during orbit moves the atmosphere only by local actor displacement',()=>{
  const motion=new AtmosphereCameraMotion();
  motion.sample(2100,700,-30,{x:1600,y:900},20);
  const t=motion.sample(-500,1200,0,{x:1606,y:904},22);
  close(t.x,2106);close(t.y,700+4*Math.SQRT1_2-2);
  const u=motion.sample(-490,1205,0,{x:1610,y:909},22);
  close(u.x,t.x+10);close(u.y,t.y+5);
});
