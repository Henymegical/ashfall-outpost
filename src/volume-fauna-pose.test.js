import test from 'node:test';import assert from 'node:assert/strict';
import {createFaunaPosePainter,volumeFaunaPoseSize} from './volume-fauna-pose.js';
import {PIXEL_SIZE,PixelBrush} from './pixel-brush.js';
test('live pose raster uses the same integer PixelBrush spans and tight visible bounds',()=>{const calls=[],ctx={fillStyle:'',globalAlpha:1,clearRect(...x){calls.push(['clear',...x]);},fillRect(...x){calls.push(['fill',...x,this.fillStyle,this.globalAlpha]);}};const size=volumeFaunaPoseSize('shellback'),p=createFaunaPosePainter(ctx,size),brush=new PixelBrush(p,PIXEL_SIZE);p.clear();brush.fillStyle(0x779966,.4).fillRect(-3.2,-4.8,6.4,3.2);brush.fillStyle(0x112233).fillRect(0,-1.6,1.6,1.6);assert.deepEqual(calls[1],['fill',30,37,4,2,'#779966',.4]);assert.deepEqual(calls[2],['fill',32,39,1,1,'#112233',1]);assert.deepEqual(p.bounds,{x0:30,y0:37,x1:34,y1:40});assert.equal(p.count,2);assert.equal(p.dirty,true);p.markUploaded();assert.equal(p.dirty,false);p.clear();assert.equal(p.bounds,null);assert.equal(p.count,0);assert.equal(p.dirty,true);});
test('larger lash poses remain bounded and ordinary creatures do not allocate large canvases',()=>{const a=volumeFaunaPoseSize('grazer'),b=volumeFaunaPoseSize('roottrap');assert.deepEqual(a,{w:64,h:64,ox:32,oy:40});assert.ok(b.w*PIXEL_SIZE>2*96&&b.h*PIXEL_SIZE>180);});

import {drawSpecialCaveCreature} from './cave-creature-art.js';
test('all special cave creatures fit the coherent raster through facing, motion and attacks',()=>{for(const kind of ['lamellid','spitter','skitter','bell','spindle','warden','crusher','burrower','prism'])for(const direction of [{x:1,y:0},{x:0,y:1},{x:-1,y:0},{x:0,y:-1}])for(const attack of [0,.5,1]){const size=volumeFaunaPoseSize(kind),ctx={fillStyle:'',globalAlpha:1,clearRect(){},fillRect(){}},p=createFaunaPosePainter(ctx,size),brush=new PixelBrush(p,PIXEL_SIZE);p.clear();assert.equal(drawSpecialCaveCreature(brush,false,{species:kind,time:1200,direction,moving:true,gait:1,walkPhase:2,attack,brace:attack,dash:attack,exposed:1,fury:true}),true);const b=p.bounds;assert.ok(b&&p.count>10&&b.x0>0&&b.y0>0&&b.x1<size.w&&b.y1<size.h,kind+' pose must not clip texture bounds '+JSON.stringify(b));}});

import {createDeferredFaunaPosePainter,createVolumeFaunaPoseView} from './volume-fauna-pose.js';
const recording=()=>{const calls=[];return {calls,fillStyle:'',globalAlpha:1,clearRect(...x){calls.push(['clear',...x]);},fillRect(...x){calls.push(['fill',...x,this.fillStyle,this.globalAlpha]);}};};
function exactPacket(p,alpha=.4){
 p.clear();p.fillStyle(0x779966,alpha).fillRect(-3.2,-4.8,6.4,3.2).fillRect(-500,-500,501,502);p.fillStyle(0x112233).fillRect(0,-1.6,1.6,1.6);
 p.fillStyle(0xabcdef,.37).fillRect(-1.6,-4.8,4.8,4.8).fillRect(500,500,3,3);
 p.fillStyle(0xabcdef,.37).fillRect(-1.6,-4.8,4.8,4.8);
}
test('deferred pose exactly replays clipped spans, overlap ordering and alpha; identical packet touches no canvas',()=>{
 const size=volumeFaunaPoseSize('grazer'),a=recording(),b=recording(),immediate=createFaunaPosePainter(a,size),deferred=createDeferredFaunaPosePainter(b,size);
 exactPacket(immediate);exactPacket(deferred);assert.equal(b.calls.length,0);assert.equal(deferred.commit(),true);
 assert.deepEqual(b.calls,a.calls);assert.deepEqual(deferred.bounds,immediate.bounds);assert.equal(deferred.count,immediate.count);
 const n=b.calls.length;exactPacket(deferred);assert.equal(deferred.commit(),false);assert.equal(b.calls.length,n);
 a.calls.length=b.calls.length=0;exactPacket(immediate,.40000000000001);exactPacket(deferred,.40000000000001);assert.equal(deferred.commit(),true);assert.deepEqual(b.calls,a.calls);
 a.calls.length=b.calls.length=0;immediate.clear();deferred.clear();assert.equal(deferred.commit(),true);assert.deepEqual(b.calls,a.calls);
 deferred.clear();assert.equal(deferred.commit(),false);
});
test('bounded packet overflow falls back exactly and never falsely reuses an overflow pose',()=>{
 const size=volumeFaunaPoseSize('grazer'),a=recording(),b=recording(),i=createFaunaPosePainter(a,size),d=createDeferredFaunaPosePainter(b,size,{maxSpans:2});
 for(let n=0;n<3;n++){a.calls.length=b.calls.length=0;exactPacket(i);exactPacket(d);assert.ok(d.commit());assert.deepEqual(b.calls,a.calls);}
 i.clear();d.clear();i.fillStyle(7,.5).fillRect(0,0,1.6,1.6);d.fillStyle(7,.5).fillRect(0,0,1.6,1.6);assert.ok(d.commit());d.clear().fillStyle(7,.5).fillRect(0,0,1.6,1.6);assert.equal(d.commit(),false);
});
test('production texture refresh and upload counters occur for changed packets only',()=>{
 let uploads=0,filters=0;const ctx=recording(),texture={context:ctx,setFilter(){filters++;},refresh(){uploads++;}};
 const view={setOrigin(){return this;},once(){}};
 const scene={textures:{createCanvas(){return texture;}},add:{image(){return view;}}};
 const p=createVolumeFaunaPoseView(scene,'human');exactPacket(p);assert.ok(p.uploadFaunaPose());assert.equal(uploads,1);assert.equal(p.volumeFaunaPaints,1);assert.equal(p.volumeFaunaUploadBytes,96*96*4);
 const n=ctx.calls.length;exactPacket(p);assert.equal(p.uploadFaunaPose(),false);assert.equal(uploads,1);assert.equal(filters,2);assert.equal(ctx.calls.length,n);assert.equal(p.volumeFaunaPaints,1);
 exactPacket(p,.5);assert.ok(p.uploadFaunaPose());assert.equal(uploads,2);assert.equal(p.volumeFaunaPaints,2);assert.equal(p.uploadFaunaPose(),false);
});
