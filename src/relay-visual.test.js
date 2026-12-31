import test from 'node:test';
import assert from 'node:assert/strict';
import {relayPodOrder,relayBaseSegments,paintRelayBeacon} from './relay-visual.js';
import {basis} from './projection.js';

test('relay side pods are sorted behind or in front of housing for every atlas angle',()=>{
  for(let yaw=-30;yaw<330;yaw+=10){
    const [far,near]=relayPodOrder(yaw),{s,tilt}=basis(yaw);
    assert.equal(far,-near);
    assert.ok(far*s*tilt<=1e-12);
    assert.ok(near*s*tilt>=-1e-12);
  }
  assert.deepEqual([-30,60,150,240].map(relayPodOrder),[[1,-1],[-1,1],[-1,1],[1,-1]]);
});

test('core lower light strips follow only visible chassis faces at all angles',()=>{
 for(let yaw=0;yaw<360;yaw+=10){const seg=relayBaseSegments(128,128,yaw);assert.ok(seg.length>=2&&seg.length<=4);
  for(const {p,q} of seg){assert.ok(p[0]===q[0]||p[1]===q[1]);assert.ok(p.every(Number.isFinite)&&q.every(Number.isFinite));}
 }
 assert.equal(relayBaseSegments(128,128,0).length,2);
 assert.equal(relayBaseSegments(128,128,-30).length,4);
});

test('relay beacon has a complete one-pixel dark frame in every snapped position',()=>{
 for(const on of [false,true])for(const x of [-10.7,-.8,0,.8,10.7]){
  const cells=new Map();let color;const g={step:1.6,fillStyle(c){color=c;return this;},span(x,y,w,h=1){for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)cells.set(`${i},${j}`,color);}};
  paintRelayBeacon(g,{x,y:x*.74},on);
  const l=Math.round(x/g.step)-2,t=Math.round(x*.74/g.step)-2;
  assert.equal(cells.size,25);
  for(let j=0;j<5;j++)for(let i=0;i<5;i++){
   const border=i===0||i===4||j===0||j===4;
   assert.equal(cells.get(`${l+i},${t+j}`),border?0x191c25:on?(j===1?0xffe6ba:0xe89e56):0x60404b);
  }
 }
});
import {relayBeaconOn,relayBeaconIntensity} from './relay-visual.js';
test('beacon pixel visibility and glow use one animation phase',()=>{
 for(let frame=0;frame<100;frame++){const p={powered:true,frame};assert.equal(relayBeaconOn(p),relayBeaconIntensity(p)===1);}assert.equal(relayBeaconOn({powered:false,frame:1}),false);
});
