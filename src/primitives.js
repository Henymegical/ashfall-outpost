import {missionDepartureVisual} from '../shared/simulation/volume-mission-yard.js';
import {volumeFurnaceRate} from '../shared/simulation/volume-thermal.js';
import {beltTrackPoint} from './belt-track-geometry.js';
import {volumePropStyle} from './volume-prop-style.js';
import {DOCK_CHARGE_MS} from '../shared/simulation/surface-transport.js';
import {surfaceOreKey,surfaceOrePalette} from '../shared/simulation/surface-geology.js';
import {totalCargo} from '../shared/simulation/inventory.js';
import {surfaceMouthAnchor} from "../shared/simulation/underground-topology.js";
import {materialColors,smeltingJob} from '../shared/simulation/materials.js';
import {surfaceChunks,chunkDistance,chunksToPrepare,chunksToRetire,groundViewRadius} from './surface-chunks.js';
import {surfaceMaterialPlan,paintSurfaceCanvas,compareSurfacePixels} from './surface-material-bake.js';
import {createSurfaceMaterialPrep} from './surface-material-prep.js';
import {frontierArtStyle} from './frontier-art.js';
import {landmarkStyle,landmarkArtHeight,paintRemoteLandmark} from './remote-landmark-art.js';
import {advanceDrillMotion,drillShake} from './drill-motion.js';
import {graphicsSettings} from './graphics-settings.js';
import {nearCamera} from './render-culling.js';
import {paintEquipmentLights} from './equipment-lighting.js';
import {stoneContactShadow,anchoredShadowOffset} from './contact-shadow.js';
import {drillForegroundSide,mergeRows,withDrillMask} from './drill-occlusion.js';
import {meshEnabled,createBuildingMeshView} from './building-mesh-renderer.js';
import {relayPodOrder,relayBaseSegments,paintRelayBeacon,relayBeaconOn} from './relay-visual.js';
import {explorerVisualState} from './actor-visual-state.js';
import {isSurfaceBillboard,isSurfaceDecal} from './surface-billboard.js';
import {groundDecal} from './ground-decal.js';
import {creatureHitTint} from './creature-motion.js';
import {drawSpecialCaveCreature} from './cave-creature-art.js';
import { directions, outputs, items, outputPort } from './factory.js';
import { PLAYER_SCALE } from './world.js';
import { PixelBrush, pixelImage, PIXEL_SIZE } from './pixel-brush.js';
import Phaser from 'phaser';
import {lightPool,fitGroundLight} from './atmosphere.js';
import {groundMesh} from './ground-mesh.js';
import { footprint, project, cameraSettings, withYaw, BASE_YAW } from './projection.js';
import {activeTerrain,terrainHeight,projectSurface} from '../shared/simulation/terrain.js';
import {paintSurfaceRelief} from './terrain-visual.js';

const C = {
  ink: 0x151926, shadow: 0x121520, dark: 0x303541, side: 0x56515c,
  metal: 0xa37866, light: 0xdbab88, edge: 0xffd69f, steel: 0x829394,
  pale: 0xd9bfae, amber: 0xffb66e, lamp: 0xffe6a3, teal: 0x80e0cd,
};

const point = (x, y, z = 0) => {
  const p = project(x, y);
  return { x: p.x, y: p.y - z*Math.cos(cameraSettings.pitch*Math.PI/180)/Math.SQRT1_2 };
};
const xy = (x, y) => ({ x, y });
const poly = (g, color, pts, outline = false, alpha = 1) => {
  g.fillStyle(color, alpha).fillPoints(pts, true);
  if (outline) g.lineStyle(1.3, C.ink, 0.94).strokePoints(pts, true);
};
const path = (g, color, width, pts, alpha = 1) =>
  g.lineStyle(width, color, alpha).strokePoints(pts, false);
const line = (g, color, width, a, b, alpha = 1) =>
  g.lineStyle(width, color, alpha).lineBetween(a.x, a.y, b.x, b.y);
function ellipse(g, x, y, w, h, color, outline = false, alpha = 1) {
  g.fillStyle(color, alpha).fillEllipse(x, y, w, h);
  if (outline) g.lineStyle(1.3, C.ink).strokeEllipse(x, y, w, h);
}
function box(g, x, y, w, h, z, height, palette = [C.metal,C.side,C.dark]) {
  const b = [point(x,y,z),point(x+w,y,z),point(x+w,y+h,z),point(x,y+h,z)];
  const t = [point(x,y,z+height),point(x+w,y,z+height),point(x+w,y+h,z+height),point(x,y+h,z+height)];
  for(let i=0;i<4;i++){
    const j=(i+1)%4;
    if(b[i].x>b[j].x)poly(g,palette[i%2?2:1],[b[i],t[i],t[j],b[j]],true);
  }
  if(height>14&&h>17&&Math.abs(project(1,0).y)>.08){
    const side=project(1,0).y>0?x+w:x;
    const seam=(v,t)=>point(side,y+v*h,z+t*height);
    for(const v of [.14,.78]){
      line(g,C.ink,3,seam(v,.12),seam(v,.88));
      line(g,C.steel,1.4,seam(v,.16),seam(v,.82),.67);
    }
    for(let i=0;i<4;i++){
      const t=.24+i*.12;
      line(g,0x211d2b,2,seam(.24,t),seam(.64,t));
    }
    line(g,C.amber,1.6,seam(.24,.76),seam(.46,.76),.86);
  }
  if(height>14&&w>16&&project(0,-1).y>.04){
    // Recessed service grille and rivets on the back of industrial housings.
    for(let i=0;i<4;i++){
      const a=point(x+w*.16,y,z+height*(.26+i*.13));
      const b=point(x+w*.65,y,z+height*(.26+i*.13));
      line(g,C.ink,2,a,b,.85);
      line(g,C.steel,1,xy(a.x,a.y-1),xy(b.x,b.y-1),.43);
    }
    bolt(g,x+w*.85,y,z+height*.72);
    bolt(g,x+w*.85,y,z+height*.25);
  }
  poly(g,palette[0],t,true);
  path(g,C.edge,1,[t[1],t[0],t[3]],0.55);
  return t;
}
// Panels are laid on the visible front face, not on screen-aligned rectangles.
function panel(g,x,y,w,z,h,color,outline=true) {
  if(project(0,1).y<=.04)return;
  poly(g,color,[point(x,y,z),point(x+w,y,z),point(x+w,y,z+h),point(x,y,z+h)],outline);
}
function bolt(g,x,y,z) {
  const p=point(x,y,z);
  ellipse(g,p.x,p.y,3.8,3.2,C.ink);
  ellipse(g,p.x-.45,p.y-.6,1.8,1.6,C.light);
}
function post(g,x,y,z,h,r=3,color=C.steel) {
  const p=point(x,y,z);
  g.fillStyle(C.ink).fillRect(p.x-r-1,p.y-h,r*2+2,h);
  g.fillStyle(color).fillRect(p.x-r,p.y-h,r*2,h);
  g.fillStyle(C.light,.7).fillRect(p.x-r,p.y-h,Math.max(1,r*.55),h);
  ellipse(g,p.x,p.y-h,r*2,r*1.35,color,true);
}
function shadow(g,w,h,extra=0) {
  const raw=project(7+extra,10),sun=anchoredShadowOffset(raw.x,raw.y,w,h);
  for(let i=3;i>0;i--)ellipse(g,sun.x*i/3,sun.y*i/3,w*(.92+i*.1),h*(.69+i*.09),C.shadow,false,.15);
  ellipse(g,sun.x,sun.y,w*1.06,h*.68,C.shadow,false,.28);
  ellipse(g,1,1,w*.88,h*.62,0x211a26,false,.48);
}
function rnd(seed) {
  let n=seed>>>0;
  return ()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
}
const pick=(rng,arr)=>arr[Math.floor(rng()*arr.length)];

export function ground(scene,width,height,indoors=false) {

  const relief=!indoors&&scene.surfaceRelief;
  // The rock material has one stable authoring yaw, independent of the
  // angle at which the player entered or returned to the surface.
  if(relief&&cameraSettings.yaw!==BASE_YAW)return withYaw(BASE_YAW,()=>ground(scene,width,height,indoors));
  // The old basin retains its original material. Bounded frontier tiles each
  // have their own texture and culled terrain mesh; no giant world image.
  if(relief&&width>2240){
    scene.surfaceGroundStream?.dispose?.();
    const chunks=surfaceChunks(width,height),loaded=new Set(),views=new Map(),terrain=activeTerrain;
    const prep=terrain.seed===null?null:createSurfaceMaterialPrep(terrain),streamState={chunks,loaded,prep,views,verifyNext:false};
    const measure=(key,ms)=>{if(!prep)return;const a=prep.metrics[key];a.push(ms);if(a.length>32)a.shift();};
    const buildChunk=chunk=>withYaw(BASE_YAW,()=>{
      const {x,y,w,h,id}=chunk;if(loaded.has(id))return;loaded.add(id);
      const plan=surfaceMaterialPlan(terrain.seed,width,height,chunk),key=plan.key,start=performance.now();
      let prepared=null,painted=false,created=false,verificationMs=0;
      try{
        if(!scene.textures.exists(key)){
          prepared=prep?.take(chunk)??null;
          const texture=scene.textures.createCanvas(key,plan.width,plan.height),ctx=texture.context;created=true;
          if(prepared){
            ctx.putImageData(new ImageData(prepared.pixels,plan.width,plan.height),0,0);
            // QA compares independently painted actual HTML-canvas bytes
            // against both worker output and the uploaded main canvas.
            if(streamState.verifyNext){
              streamState.verifyNext=false;const verifyStart=performance.now(),canvas=document.createElement('canvas');canvas.width=plan.width;canvas.height=plan.height;
              const reference=canvas.getContext('2d',{willReadFrequently:true});paintSurfaceCanvas(reference,plan);
              const expected=reference.getImageData(0,0,plan.width,plan.height).data,actual=ctx.getImageData(0,0,plan.width,plan.height).data;
              prep.metrics.lastComparison={key,worker:compareSurfacePixels(expected,prepared.pixels),uploaded:compareSurfacePixels(expected,actual),bytes:expected.length};verificationMs=performance.now()-verifyStart;
            }
          }else{paintSurfaceCanvas(ctx,plan);painted=true;}
          texture.refresh();texture.setFilter(1);
        }else prep?.discard(chunk);
        const image=scene.add.image(0,0,key).setScale(PIXEL_SIZE).setOrigin(plan.ox/plan.width,plan.oy/plan.height).setDepth(-3);
        groundMesh(image,w,h,true,{x,y},{seams:[surfaceMouthAnchor(activeTerrain)]});views.set(id,{image,key,outer:chunk.outer});
        if(prepared)measure('uploadMs',performance.now()-start-verificationMs);else if(painted)measure('syncMs',performance.now()-start);
      }catch(error){loaded.delete(id);if(created&&scene.textures.exists(key))scene.textures.remove(key);throw error;}
    });
    const camera=scene.cameras.main,radius=()=>groundViewRadius(camera.width,camera.height,Math.min(camera.zoom,scene.zoom??camera.zoom));
    for(const c of chunksToPrepare(chunks,loaded,scene.position??{x:1120,y:1010},radius(),true))buildChunk(c);
    let last=-Infinity;
    const stream=time=>{
      if(scene.journey?.view||!scene.surfaceRelief||scene.zone&&scene.zone!=='surface'||!scene.position)return;
      const viewRadius=radius(),position=scene.motion?.position??scene.position,needed=chunksToPrepare(chunks,loaded,position,viewRadius);
      // Actual visible tiles cannot be deferred: use an exact prepared tile
      // if available, otherwise the same synchronous material as before.
      for(const c of needed.filter(c=>c.distance<=viewRadius))buildChunk(c);
      const ahead=needed.filter(c=>!loaded.has(c.id));prep?.update(ahead);
      if(time-last>160){
        // While the worker is healthy, expensive CPU paint never blocks an
        // ahead-of-camera frame. At most one ready upload per interval.
        const c=prep?.enabled?ahead.find(c=>prep.has(c)):ahead[0];
        if(c){buildChunk(c);last=time;}
      }
      if(width>5120||height>4480)for(const c of chunksToRetire(chunks,loaded,position,viewRadius)){
        const v=views.get(c.id);v?.image.destroy();if(v)scene.textures.remove(v.key);views.delete(c.id);loaded.delete(c.id);
      }
    };
    scene.events.on('preupdate',stream);const dispose=()=>{scene.events.off('preupdate',stream);scene.events.off('shutdown',dispose);prep?.dispose();
      if(width>5120||height>4480)for(const [id,v] of views)if(v.outer){if(v.image?.scene)v.image.destroy();scene.textures.remove(v.key);views.delete(id);loaded.delete(id);}
      if(scene.surfaceGroundStream?.loaded===loaded)scene.surfaceGroundStream=null;};
    streamState.dispose=dispose;scene.events.once('shutdown',dispose);scene.surfaceGroundStream=streamState;
    return;
  }
  const corners=footprint(0,0,width,height);
  const bounds=relief?{left:Math.min(...corners.map(p=>p.x)),right:Math.max(...corners.map(p=>p.x)),top:Math.min(...corners.map(p=>p.y)),bottom:Math.max(...corners.map(p=>p.y))}:{left:0,top:corners[1].y,right:corners[2].x,bottom:corners[3].y};
  const image=pixelImage(scene,relief?'terrain-relief-v9-'+activeTerrain.seed:'terrain-'+indoors,0,0,bounds.left-4,bounds.top-4,bounds.right+4,bounds.bottom+4,
    g=>paintGround(g,width,height,indoors,relief)).setDepth(-3);
  if(relief)groundMesh(image,width,height,true);
}

function paintGround(g,width,height,indoors,relief) {
  const random=rnd(indoors?1901:5617);
  if(relief){paintSurfaceRelief(g,width,height);return;}
  poly(g,indoors?0x35313c:0x382d41,footprint(0,0,width,height));
  if (indoors) {
    for(let x=0;x<width;x+=80) for(let y=0;y<height;y+=80) {
      const w=Math.min(80,width-x), h=Math.min(80,height-y);
      poly(g,pick(random,[0x393540,0x403943,0x37333e,0x3d3641]),footprint(x+1,y+1,w-2,h-2));
      path(g,0x62545e,1,[point(x+2,y+h-2),point(x+2,y+2),point(x+w-2,y+2)],.5);
      if(random()<.18) {
        for(let i=8;i<56;i+=9) line(g,0x27232c,2,point(x+i,y+22),point(x+i,y+56));
      }
    }
    return;
  }
  const groundPoint=relief?projectSurface:point;
  // Mineral strata and fractured basalt: baked once per terrain texture.
  for(let i=0;i<160;i++){
    const x=45+random()*(width-90),y=45+random()*(height-90);
    const p=groundPoint(x,y),size=18+random()*54;
    const ash=pick(random,[0x302a3b,0x423547,0x3a3946,0x333f43]);
    ellipse(g,p.x,p.y,size*1.7,size*.64,ash,false,.53);
    for(let n=0;n<3;n++){
      const a=groundPoint(x+(n-1)*11,y+random()*9);
      const b=groundPoint(x+(n-1)*11+size*.26,y+size*.23);
      line(g,0x211e2c,1.5,a,b,.56);
      line(g,0x79616e,1,xy(a.x,a.y+2),xy(b.x,b.y+2),.23);
    }
    if(i%5===0) {
      const q=groundPoint(x+8,y+5);
      ellipse(g,q.x,q.y,16,6,0x53756f,false,.17);
      g.fillStyle(0x87b7a4,.48).fillRect(q.x-2,q.y,3,2);
    }
  }
  // Pools of ash, scattered chips and small tufts leave open space between landmarks.
  for(let i=0;i<320;i++){
    const p=groundPoint(80+random()*(width-160),80+random()*(height-160));
    const radius=18+random()*54;
    const color=pick(random,[0x403145,0x332a3e,0x3e3044]);
    for(let j=0;j<4;j++){
      ellipse(g,p.x+(random()-.5)*radius,p.y+(random()-.5)*radius*.45,
        radius*(.5+random()),radius*(.12+random()*.23),color);
    }
  }
  for(let i=0;i<1450;i++){
    const p=groundPoint(16+random()*(width-32),16+random()*(height-32));
    const color=pick(random,[0x584054,0x2a2336,0x47374d]);
    for(let j=0;j<3;j++){
      const x=p.x+random()*14,y=p.y+random()*7;
      g.fillStyle(color).fillRect(x,y,2+random()*4,2);
      if(j===0 && random()<.24) g.fillStyle(0x795061).fillRect(x,y-2,2,2);
    }
  }
  for(let i=0;i<185;i++){
    const p=groundPoint(20+random()*(width-40),20+random()*(height-40));
    for(let j=-1;j<2;j++){
      const x=p.x+j*3,y=p.y-Math.round(random()*3)*2;
      line(g,0x271f33,2,xy(p.x+j*2,p.y),xy(x+j*2,y-3));
      g.fillStyle(0x895064).fillRect(x+j*2,y-4,2,2);
    }
  }
}

function ore(g,w,h,r,material='ore') {
  const palette=surfaceOrePalette[material];
  // Mineral fragments sit directly in the ash, with no solid tile underneath.
  for(let i=0;i<11;i++){
    const p=i<4?point((i%2?1:-1)*w*.43,(i<2?1:-1)*h*.43):point((r()-.5)*w*.88,(r()-.5)*h*.88),s=1.8+r()*3.6;
    const z=1+r()*(material==='crystal'?3.5:2.5);
    ellipse(g,p.x+1,p.y+1,s*2.7,s*1.3,0x252231,false,.65);
    poly(g,palette?.side??0x62584f,[xy(p.x-s,p.y),xy(p.x-s*.55,p.y-z),xy(p.x+s*.4,p.y-z-1),xy(p.x+s,p.y),xy(p.x+s*.25,p.y+s*.4)]);
    poly(g,pick(r,palette?.top??[0x978879,0xb0a391,0x807367]),[xy(p.x-s*.55,p.y-z),xy(p.x+s*.4,p.y-z-1),xy(p.x+s*.65,p.y-1),xy(p.x-s*.2,p.y-.5)]);
    if(i%3===0) line(g,palette?.edge??0xcac0ad,1,xy(p.x-s*.5,p.y-z),xy(p.x+s*.25,p.y-z-1));
  }
}

function chassis(g,w,h) {
  shadow(g,(w+h)*.67,(w+h)*.38);
  box(g,-w*.44,-h*.43,w*.88,h*.86,0,6,[0x725964,0x42343e,0x332935]);
  for(const x of [-w*.39,w*.27]) for(const y of [-h*.37,h*.25]){
    box(g,x,y,w*.12,h*.12,5,7,[0x9a7778,0x644953,0x473641]);
    bolt(g,x+w*.06,y+h*.06,12);
  }
  // Distinct hazard marking and service strip at each base's visible edge.
  panel(g,-w*.31,h*.43+.2,w*.62,1,3,0x343b45,false);
  for(let i=0;i<5;i++){
    const x=-w*.28+i*w*.115;
    panel(g,x,h*.43+.4,w*.045,2,2,i%2?0x584b48:0xcb9b65,false);
  }
}
export function relay(g,w,h) {
  chassis(g,w,h);
  const x=-w*.35,y=-h*.27,a=w*.7,b=h*.55;
  // The pods are attached to opposite X faces, outside the main housing.
  // Their depth order follows the view direction, not the declaration order.
  const [rear,front]=relayPodOrder(cameraSettings.yaw);
  const pod=side=>side<0
    ?box(g,-w*.46,-h*.04,w*.11,h*.27,6,18,[0x80626b,0x51404d,0x392c39])
    :box(g,w*.35,h*.08,w*.10,h*.23,6,19,[0x8e5153,0x683c48,0x472d3a]);
  pod(rear);
  box(g,x,y,a,b,6,36);
  box(g,x-2,y-2,a+4,b+4,42,6,[C.light,C.side,C.dark]);
  box(g,x+5,y+5,a-10,b-10,48,4,[0x7d5965,0x604653,0x4d3948]);
  // Recessed maintenance hatch, oxide stripe and compressor slats.
  panel(g,x,y+b,a,27,8,0x9e4c52,false);
  if(project(-1,0).y>0)for(let i=0;i<4;i++) {
    line(g,C.ink,3,point(x,y+8,15+i*5),point(x,y+27,15+i*5));
  }
  for(const u of [-31,24]){
    box(g,u,-24,7,48,52,2,[0xb58078,0x624456,C.dark]);
  }
  panel(g,-19,y+b+.2,38,7,30,C.dark);
  panel(g,-15,y+b+.5,30,9,24,0x72515d);
  panel(g,-12,y+b+.7,24,31,5,0x402d37);
  panel(g,-13,y+b+1,26,10,5,0x412f43,false);
  panel(g,-1,y+b+1,2,14,15,C.ink,false);
  if(project(0,1).y>0)for(const dx of [-28,32]) {
    panel(g,dx,y+b+.5,8,7,31,0xa27b7b);
    bolt(g,dx+4,y+b+1,32);
  }
  for(let i=0;i<4;i++) panel(g,x+.8,y+b+.6,10,12+i*5,2,0x2a2530,false);
  pod(front);
  post(g,-w*.23,h*.05,52,30,3.5,0x9e7976);
  post(g,-w*.23,h*.05,82,7,1.7,C.steel);
  post(g,-w*.23,h*.05,89,2,2.7,0x62545b);
  box(g,-w*.23-3.6,h*.05-3.6,7.2,7.2,91,6,[0x51404a,0x302a35,0x242530]);
  box(g,-w*.23-3.8,h*.05-3.8,7.6,7.6,97,1.4,[0x76565b,0x302a35,C.ink]);
  const p=point(w*.1,-h*.08,52);
  ellipse(g,p.x,p.y,32,14,C.dark,true);
  post(g,w*.1,-h*.08,52,19,4);
  const d=point(w*.1,-h*.08,72);
  poly(g,C.side,[xy(d.x-20,d.y-5),xy(d.x+10,d.y-15),xy(d.x+19,d.y-6),xy(d.x+3,d.y+9)],true);
  ellipse(g,d.x-1,d.y-5,34,19,0xdb9f89,true);
  ellipse(g,d.x-3,d.y-7,25,12,0x865567);
  line(g,C.edge,1.4,xy(d.x-14,d.y-9),xy(d.x+6,d.y-13));
  line(g,C.ink,3,xy(d.x,d.y-5),xy(d.x+8,d.y-19));
  ellipse(g,d.x+8,d.y-19,5,5,C.light,true);
}
function machine(g,w,h) {
  chassis(g,w,h);
  box(g,-23,-22,46,43,6,19,[0xad765e,0x81504b,C.dark]);
  box(g,-23,-20,32,36,25,5,[0x8a7074,0x614658,C.dark]);
  for(const x of [13,21]){
    post(g,x,-12,24,21,3);
    post(g,x,-12,43,4,4,C.dark);
  }
  for(let i=0;i<4;i++) panel(g,-19+i*6,22,3,10,10,C.ink,false);
  panel(g,8,22,12,10,10,C.dark);
  path(g,C.ink,6,[point(-24,-14,19),point(-28,-14,19),point(-28,12,19),point(-24,12,9)]);
  path(g,0xb47c66,3,[point(-24,-14,19),point(-28,-14,19),point(-28,12,19),point(-24,12,9)]);
  const p=point(-7,-2,31);
  ellipse(g,p.x,p.y,29,20,C.ink,true);
  ellipse(g,p.x,p.y,23,15,0x453747);
}
function furnace(g,w,h){
  chassis(g,w,h);
  box(g,-23,-23,46,46,5,26,[0x916267,0x764750,0x423243]);
  box(g,-25,-25,50,50,30,5,[0xb58071,0x68434c,C.dark]);
  for(const x of [-21,15]) panel(g,x,24,6,6,24,0x97706b);
  panel(g,-13,24,26,8,17,C.ink);
  for(let i=0;i<3;i++) panel(g,-10,25,20,10+i*5,2,0x754443,false);
  post(g,10,-10,35,23,8,0x644755);
  post(g,10,-10,52,6,10,0x98675d);
  const p=point(10,-10,59);
  ellipse(g,p.x,p.y,14,8,C.ink);
  for(let j=0;j<4;j++) line(g,C.ink,3,point(-18,-12+j*7,36),point(-5,-12+j*7,36));
}
function crate(g,w,h){
  chassis(g,w,h);
  const a=w*.39,b=h*.39;
  box(g,-a,-b,a*2,b*2,5,21,[0x80908c,0x506365,0x33404d]);
  box(g,-a-1,-b-1,a*2+2,b*2+2,26,4,[0x9ca49a,0x657578,0x525569]);
  for(const x of [-a*.65,a*.4]){
    box(g,x,-b-1,4,b*2+2,30,2,[0x544658,C.dark,C.ink]);
    panel(g,x,b+1,4,6,23,C.dark);
    panel(g,x,b+2,4,18,6,0xc89068);
  }
  panel(g,-5,b+2,10,12,8,C.ink);
  line(g,0x536064,2,point(-6,0,32),point(6,0,32));
}
// Two smaller machines use the same authored 2.5D primitives and pixel grid.
function synth(g,w,h){
  chassis(g,w,h);
  box(g,-25,-22,50,44,6,22,[0x826472,0x554650,0x393440]);
  box(g,-24,-21,48,42,28,5,[0xbb9182,0x70515d,0x4c3b48]);
  box(g,-12,-12,24,24,33,5,[0x584b61,0x3e3548,0x292a37]);
  // Recessed resonant core with four heavy contact posts.
  for(const [x,y] of [[-12,-12],[-12,8],[8,-12],[8,8]])post(g,x,y,37,8,2.4,0xb38b75);
  post(g,0,0,36,14,7,0x6a556f);
  const p=point(0,0,48);
  poly(g,0x302a3b,[xy(p.x-8,p.y),xy(p.x-4,p.y-11),xy(p.x+5,p.y-9),xy(p.x+9,p.y),xy(p.x+1,p.y+4)],true);
  poly(g,0xb18cab,[xy(p.x-6,p.y-1),xy(p.x-3,p.y-9),xy(p.x+4,p.y-7),xy(p.x+6,p.y),xy(p.x+1,p.y+2)]);
  line(g,0xe3c4d2,1.6,xy(p.x-3,p.y-7),xy(p.x+1,p.y-8));
  panel(g,-19,22.7,15,12,10,C.ink);panel(g,-17,23,11,14,6,0x575766,false);
  for(let i=0;i<4;i++)panel(g,5+i*4,22.8,2,13,12,0x2d2834,false);
  for(const y of [-16,13])box(g,23,y,5,7,10,14,[0x9c7d72,0x6f5058,0x493744]);
}
function repairbay(g,w,h){
  chassis(g,w,h);
  box(g,-25,-23,50,46,6,16,[0x826b63,0x64504f,0x463b43]);
  box(g,-24,-22,48,44,22,4,[0xaaa18d,0x6e625d,0x4c494c]);
  box(g,-21,-19,20,34,26,13,[0x6e7472,0x505c5e,0x33404a]);
  box(g,1,-17,20,30,26,7,[0x997c69,0x755855,0x4e3e49]);
  post(g,10,-10,33,8,4,0x8c817b);post(g,10,9,33,8,4,0x8c817b);
  for(const z of [8,12,16,20])panel(g,-18,23.2,15,z,2,0x2d303a,false);
  for(const x of [3,11,19])panel(g,x,23.3,3,11,12,0xc38d61,false);
}
function medbay(g,w,h){
  chassis(g,w,h);
  box(g,-25,-22,50,44,6,24,[0x738a89,0x4b6065,0x33404e]);
  box(g,-26,-23,52,46,30,4,[0xb0afa1,0x697b7e,0x4b5964]);
  // Clear angled medical display and a recessed field-kit cartridge.
  box(g,-19,-13,28,23,34,4,[0x36505b,0x293844,0x222b37]);
  box(g,13,-13,8,25,34,7,[0x8c9996,0x54636e,0x343b4a]);
  for(const y of [-9,-3,3])box(g,14,y,6,2,41,1,[0xa2b4a8,0x5d6668,0x394751]);
  panel(g,-18,22.8,18,11,13,0x303744);
  panel(g,-16,23,14,13,9,0x5e7977,false);
  panel(g,8,22.8,13,12,12,0x374957);
  panel(g,13,23.1,3,14,8,0xdcbd89,false);panel(g,10,23.1,9,17,3,0xdcbd89,false);
}
// Two utility machines have distinct profiles: squat numbered storage
// cells versus a tall resonant coil. Both remain sprites on a 2×2 footprint.
function missionyard(g,w,h){
  chassis(g,w,h);box(g,-w*.36,-h*.35,w*.72,h*.7,6,6,[0x777e81,0x444c57,0x373d48]);
  for(const x of [-w*.39,w*.31]){box(g,x,-h*.36,w*.08,h*.72,12,6,[0xab8b72,0x66505b,0x493d48]);for(const y of [-h*.29,h*.22])box(g,x,y,w*.08,10,18,59,[0x86969a,0x4c5c67,0x344351]);box(g,x,-h*.30,w*.08,h*.61,77,5,[0xb19a84,0x6d6467,0x4a4b51]);}
  box(g,-w*.32,h*.27,w*.64,7,77,5,[0xbca18a,0x6e6264,0x47474e]);box(g,-w*.29,h*.31,25,11,12,17,[0xac9380,0x68585c,0x46525b]);
}
function cooler(g,w,h){
  chassis(g,w,h);box(g,-26,-23,52,46,6,9,[0x777e81,0x535f69,0x333e4b]);
  box(g,-25,-22,50,5,15,34,[0x8c9996,0x4e6268,0x3c4651]);
  for(let i=0;i<7;i++)box(g,-23+i*7.5,-17,2.8,24,16,30,[0x9caeaa,0x627b7c,0x414f5d]);
  box(g,-25,7,50,5,15,34,[0x8c9996,0x4e6268,0x3c4651]);
  for(const z of [21,38])box(g,-25,12,50,3,z,3,[0xca9b77,0x8e665c,0x614957]);
  box(g,-24,17,20,10,15,14,[0x9badaa,0x50696e,0x3c535e]);box(g,3,17,20,10,15,11,[0xbab5a3,0x777b76,0x49535a]);
  panel(g,-21,27.1,14,20,6,0x5c979b);
}
function battery(g,w,h){
  chassis(g,w,h);
  box(g,-25,-23,50,46,6,16,[0x777e81,0x535f69,0x333e4b]);
  box(g,-24,-22,48,44,22,4,[0xb0a595,0x746e6c,0x50515c]);
  for(const x of [-18,-1,16]){
    box(g,x-6,-18,12,30,26,13,[0x7d8c88,0x475c63,0x384651]);
    box(g,x-7,-19,14,32,39,3,[0xa4a99e,0x717e7e,0x4c5a62]);
    for(const y of [-12,7])post(g,x,y,42,4,3.8,0x9a7661);
    panel(g,x-4,23.1,8,10,10,0x26323d);
  }
  box(g,-22,-3,44,5,44,3,[0xa18b72,0x735f5b,0x4d444b]);
  panel(g,-18,23.5,35,5,3,0x9a8072,false);
}
function dampener(g,w,h){
  chassis(g,w,h);
  box(g,-24,-24,48,48,6,19,[0x867b8d,0x5c536c,0x3c394e]);
  box(g,-26,-25,52,50,25,4,[0xbb9c87,0x7e6a76,0x514b60]);
  box(g,-12,-12,24,24,29,6,[0x6a6279,0x49465d,0x302d40]);
  for(const [x,y] of [[-13,-13],[13,-13],[13,13],[-13,13]])post(g,x,y,35,14,4.1,0x777184);
  post(g,0,0,35,20,7,0x61576f);
  for(const z of [40,47,54]){
    const p=point(0,0,z);ellipse(g,p.x,p.y,25-(z-40)*.31,13-(z-40)*.16,0x302e3c,true);
    ellipse(g,p.x,p.y-1,19-(z-40)*.24,8-(z-40)*.11,0x6f647c);
  }
  post(g,0,0,54,9,3.4,0xa48dbe);
  for(const x of [-17,-9,-1,7,15])panel(g,x,24.5,4,12,8,0x383344,false);
}
function feeder(g,w,h){
  chassis(g,w,h);
  box(g,-13,-13,26,26,5,8,[0x777b83,0x535763,0x373743]);
  box(g,-10,-10,20,20,13,9,[0x9ca49a,0x59666e,0x3e4a52]);
  box(g,-8,-8,16,16,22,3,[0x514b59,0x393844,0x292e3a]);
  for(const x of [-10,7])post(g,x,-10,13,12,2.1,0x9b8270);
  panel(g,-8,13.2,15,7,5,0x2d3440);
}
function workbench(g,w,h){
  chassis(g,w,h);
  box(g,-25,-23,50,46,6,18,[0x777e81,0x535f69,0x333e4b]);
  box(g,-26,-24,52,48,24,5,[0x9da098,0x666d71,0x424a55]);
  box(g,-20,-16,20,20,29,6,[0x5c6770,0x414f5d,0x303641]);
  box(g,9,-18,11,30,29,14,[0x817f7d,0x5d616b,0x404550]);
  post(g,-10,11,29,15,4,0xb5967a);post(g,1,11,29,15,4,0x977867);
  box(g,-18,-20,38,5,43,9,[0x8c7c75,0x604e58,0x413742]);
  for(const x of [-14,-6,2,10])panel(g,x,24.3,4,10,9,0x29323d,false);
  panel(g,-19,24.5,10,20,5,0xa18269);
}
// A compact reaction chamber with organic membrane tubes and mineral sockets.
function fabricator(g,w,h){
  chassis(g,w,h);
  box(g,-25,-23,50,46,6,20,[0x777e81,0x535f69,0x333e4b]);
  box(g,-24,-22,48,44,26,4,[0xb19d83,0x766963,0x4c494d]);
  box(g,-19,-16,15,32,30,17,[0x766b84,0x55516c,0x36374d]);
  box(g,4,-18,18,36,30,19,[0x677e78,0x405e60,0x354752]);
  for(const z of [34,39,44]){panel(g,7,18.3,12,z,2,0xa7b29c,false);panel(g,-15,16.3,8,z,2,0xb7a6bf,false);}
  for(const y of [-12,9]){path(g,C.ink,6,[point(-4,y,47),point(1,y,55),point(13,y,51)]);path(g,0xb6ab92,3.2,[point(-4,y,47),point(1,y,55),point(13,y,51)]);}
  post(g,-8,0,47,10,5,0xa78aab);post(g,14,0,49,7,4,0x9ca9a0);
  panel(g,-18,23.5,15,12,10,0x2d3940);panel(g,7,23.5,11,11,9,0x554958);
}
// A steel-blue, copper-accented precision assembly bench: a rotating head
// over a slotted work tray and a visibly separate conductor spool.
function assembler(g,w,h){
  chassis(g,w,h);
  box(g,-25,-23,50,46,6,14,[0x777e81,0x535f69,0x333e4b]);
  box(g,-25,-23,50,46,20,5,[0x9ca6a2,0x66767b,0x424e56]);
  box(g,-20,-16,28,32,25,3,[0x536b72,0x3e555d,0x303b45]);
  for(let y=-13;y<=13;y+=8)box(g,-19,y,26,2,28,2,[0x80999b,0x455b61,0x39464d]);
  box(g,11,-18,11,36,25,30,[0x6d8287,0x475f68,0x354751]);
  box(g,-19,-17,40,9,47,10,[0x8c9795,0x596c73,0x394a54]);
  post(g,-15,-10,28,19,3.8,0xc0a086);post(g,1,-10,28,19,3.8,0xa48a78);
  box(g,-20,11,16,10,28,8,[0xbe876d,0x835b50,0x4c3b42]);
  for(const z of [29,32,35])panel(g,-17,21.5,10,z,2,0xdcab82,false);
  panel(g,9,23.5,11,9,9,0x435762);
}
// A compact installed freight gantry, visually distinct from the naturally
// empty cave mouth. Draw it only as a player-built surface machine.
function freight(g,w,h){
  chassis(g,w,h);
  box(g,-25,-23,50,46,6,9,[0x777e81,0x535f69,0x333e4b]);
  box(g,-20,-16,38,33,15,7,[0x434d5a,0x303743,0x252b37]);
  box(g,-18,-14,34,29,22,3,[0x7d7772,0x56545a,0x3c404b]);
  for(const x of [-23,17])for(const y of [-19,13])box(g,x,y,6,6,15,36,[0x9a8b7b,0x625e60,0x47454e]);
  box(g,-23,-19,46,6,51,7,[0xb19a83,0x756861,0x514b50]);
  box(g,-7,-13,14,24,48,8,[0x7b8886,0x4d6264,0x354752]);
  for(const x of [-14,-6,2,10])panel(g,x,23.5,4,10,7,0xb79a72,false);
}
function dock(g,w,h){
  shadow(g,w*.82,h*.63);box(g,-w*.46,-h*.43,w*.92,h*.86,0,6,[0x777079,0x4b4352,0x30313e]);
  box(g,-w*.40,-h*.33,w*.56,h*.66,6,6,[0x586e73,0x3c4b57,0x293640]);
  // The receiving cradle is open above, with downward contact shadow,
  // inset rubberized pad and warm edge marks.
  const pad=point(-w*.12,0,14.5);ellipse(g,pad.x,pad.y,36,19,0x384f59,true);
  ellipse(g,pad.x,pad.y,28,14,0x657d7e,true);ellipse(g,pad.x,pad.y,19,10,0x2a414b,true);
  for(const sign of [-1,1]){
    const x=-w*.12+sign*21;box(g,x-3,-h*.31,6,6,12,9,[0xb19a84,0x6a5a58,0x413d46]);
    post(g,x,-h*.31+3,21,22,1.9,0x829394);box(g,x-3,-h*.31,6,6,43,3,[0xb4c9c4,0x536e71,C.dark]);
    box(g,x-2,h*.33-3,4,6,12,5,[0xd3ac70,0x6e6250,C.dark]);
  }
  const bx=w*.25,by=-h*.31;
  box(g,bx-11,by,22,h*.62,6,25,[0xa08676,0x6b575b,0x433e49]);
  box(g,bx-9,by+2,18,h*.62-4,31,3,[0x8c9793,0x54676b,C.dark]);
  panel(g,bx-7,by+h*.62+.4,14,12,13,0x344c55);
  for(let i=0;i<3;i++)panel(g,bx-8+i*6,by+h*.62+.8,4,27,2,0x9caf9e,false);
  post(g,bx-7,by+2,34,13,1.6,C.steel);box(g,bx-10,by-1,6,6,47,2,[0xb7d2c3,0x6d8784,C.dark]);
}
function caveprobe(g,w,h){
 chassis(g,w,h);box(g,-13,-13,26,26,3,7,[0x677c83,0x435865,0x333e49]);
 box(g,-10,-10,20,20,10,9,[0xa4a69a,0x67777a,0x454e56]);
 box(g,-9,-5,18,10,19,7,[0xa8886d,0x786357,0x4c494d]);
 post(g,-8,0,19,9,3.8,0x8ba7a0);panel(g,-7,13.4,8,7,5,0xaec9b1);
}
function beacon(g,w,h){
  chassis(g,w,h);box(g,-10,-10,20,20,5,12,[0x808781,0x54666a,0x354550]);
  post(g,0,0,17,40,3.4,0x9b9790);for(const [x,y] of [[-8,-8],[8,-8],[8,8],[-8,8]]){path(g,C.ink,3.2,[point(x,y,9),point(0,0,30)]);path(g,0x837b79,1.6,[point(x,y,9),point(0,0,30)]);}
  box(g,-5,-5,10,10,57,8,[0x8c968c,0x596a70,0x374852]);post(g,0,0,65,6,2.1,0x9fab9f);
}
function belt(g){
  // The actual strip is drawn dynamically, including its curved chassis.
}
// The same painter can supply a whole conveyor, its static carrier body,
// the globally synchronized moving slats, or the individual cargo layer.
export function beltTrack(g,p,t,options={}){
  const sample=(u,offset=0,z=4)=>point(...beltTrackPoint(p.dir,p.inDir??p.dir,u,offset,z));
  const edge=(offset,z)=>Array.from({length:17},(_,i)=>sample(i/16,offset,z));
  const ribbon=(width,z)=>[...edge(-width,z),...edge(width,z).reverse()];
  if(!options.slatsOnly){
    poly(g,0x211c29,ribbon(12.8,0));
    for(const v of [-12,12])poly(g,0x453944,[...edge(v,0),...edge(v,4).reverse()]);
    poly(g,0x86736e,ribbon(12,4));
    poly(g,0x34313b,ribbon(9,4.5));
  }
  if(!options.bodyOnly){
    const phase=p.powered?(p.animTime??t*90)/900%1:0;
    for(let i=0;i<7;i++){
      const u=(i/7+phase)%1;
      line(g,0x5f5960,2,sample(u,-8.5,5),sample(u,8.5,5));
      if(i%2===0)line(g,0x827575,1,sample(u,-7,5.4),sample(u,7,5.4));
    }
  }
  if(!options.slatsOnly)for(const v of [-11,11]){
    path(g,0x302a35,3,edge(v,5));
    path(g,v<0?0xbaa098:0x81706e,1.3,edge(v,6));
  }
  if(!options.bodyOnly&&!options.slatsOnly&&!options.noCargo)paintBeltCargo(g,p,sample);
}
export function beltCargoKey(p){return Object.keys(materialColors).find(k=>p[k]>0)??null;}
export function paintBeltCargoArt(g,cargo,a){
  const c=materialColors[cargo];if(c===undefined)return;
  if(cargo==='wire'){ellipse(g,a.x,a.y-1,8,5,0x302932,true);ellipse(g,a.x,a.y-2,6,3,c,true);ellipse(g,a.x,a.y-2,2.4,1.5,0x483e43,false);}
  else if(cargo==='water'){g.fillStyle(0x302932).fillRect(a.x-4,a.y-7,8,9);g.fillStyle(0x7d9eae).fillRect(a.x-3,a.y-6,6,7);g.fillStyle(c).fillRect(a.x-2,a.y-3,4,4);g.fillStyle(0xe4d2a4).fillRect(a.x-2,a.y-7,4,1);g.fillStyle(0xc5deea).fillRect(a.x-2,a.y-3,1,3);}
  else if(cargo==='ice'){poly(g,0x354854,[xy(a.x-5,a.y),xy(a.x-3,a.y-5),xy(a.x+2,a.y-6),xy(a.x+5,a.y-2),xy(a.x+2,a.y+2)]);poly(g,c,[xy(a.x-3,a.y-4),xy(a.x+2,a.y-5),xy(a.x+4,a.y-2),xy(a.x-2,a.y+1)]);g.fillStyle(0xdfeced).fillRect(a.x-2,a.y-4,2,1);}
  else if(cargo==='cell'){g.fillStyle(0x302932).fillRect(a.x-3,a.y-6,6,8);g.fillStyle(c).fillRect(a.x-2,a.y-5,4,5);g.fillStyle(0xe4d2a4).fillRect(a.x-1,a.y-6,2,1);}
  else if(['circuit','contact','mechanism'].includes(cargo)){poly(g,0x302932,[xy(a.x-5,a.y-1),xy(a.x+1,a.y-5),xy(a.x+5,a.y-2),xy(a.x-1,a.y+3)]);poly(g,c,[xy(a.x-4,a.y-1),xy(a.x+1,a.y-4),xy(a.x+4,a.y-2),xy(a.x-1,a.y+1)]);g.fillStyle(0xe0c598).fillRect(a.x-1,a.y-2,2,1);}
  else {poly(g,0x302932,[xy(a.x-4,a.y),xy(a.x-2,a.y-4),xy(a.x+3,a.y-3),xy(a.x+5,a.y),xy(a.x+1,a.y+2)]);
    poly(g,c,[xy(a.x-2,a.y-3),xy(a.x+2,a.y-4),xy(a.x+4,a.y-1),xy(a.x-2,a.y+1)]);}
}
export function paintBeltCargo(g,p,sample=(u,offset,z)=>point(...beltTrackPoint(p.dir,p.inDir??p.dir,u,offset,z))){
 const cargo=beltCargoKey(p);if(cargo)paintBeltCargoArt(g,cargo,sample(Math.min(1,p.elapsed/900),0,8));
}
function transport(g,p,t){
  if(p.kind==='belt')beltTrack(g,p,t);
}
// The original projected chevron is anchored to the selected outlet cell.
// It stays legible even when the back face is hidden.
function outputIndicator(g,p){
  const [dx,dy]=directions[p.dir],port=outputPort(p);
  const x=port.x-p.x-p.w/2,y=port.y-p.y-p.h/2;
  const at=(u,v)=>point(x+dx*u-dy*v,y+dy*u+dx*v,5);
  const arrow=[at(-9,-5),at(-2,0),at(-9,5)];
  path(g,C.ink,5,arrow);
  path(g,p.powered?0xffc483:0x94818a,2,arrow);
}
function drillRail(g,w,h,side){
  const x=side<0?-w*.43:w*.29;
  box(g,x,-h*.39,w*.14,h*.78,3,11,[0x63505c,0x43333f,0x2d2731]);
  for(let i=0;i<5;i++) box(g,x-1,-h*.38+i*h*.15,w*.16,3,14,2,[0x9a7479,0x553e4b,0x44333e]);
}
function drillCabinet(g,w,h){
  box(g,-w*.43,-h*.37,w*.18,h*.26,14,14,[0x9d7770,0x694e56,0x493b48]);
  box(g,-w*.43,-h*.37,w*.18,h*.17,28,3,[C.steel,0x544652,0x40333f]);
}
function drillSupport(g,w,side){
  const x=side*w*.36;
  box(g,x-5,-5,10,10,14,31,[0x9b8585,0x66505e,0x493b48]);
  box(g,x-6,-6,12,12,12,5,[0x9a7778,0x69515a,0x41343e]);
  box(g,x-6,-6,12,12,42,5,[C.light,C.side,C.dark]);
}
const drillMasks=new Map();
export function drillFrontMask(w,h,yaw){
  const angle=(yaw%360+360)%360,key=w+':'+h+':'+angle;
  if(!drillMasks.has(key)){
    const g=new PixelBrush({fillStyle(){},fillRect(){}});g.opaqueRows=new Map();
    withYaw(yaw,()=>{
      const side=drillForegroundSide(yaw);
      drillRail(g,w,h,side);if(side<0)drillCabinet(g,w,h);drillSupport(g,w,side);
    });
    drillMasks.set(key,mergeRows(g.opaqueRows));
  }
  return drillMasks.get(key);
}
function drill(g,w,h) {
  // Both runners are still part of the original cached 2.5D frame.
  shadow(g,w*.75,h*.48);
  drillRail(g,w,h,-1);drillRail(g,w,h,1);drillCabinet(g,w,h);
  drillSupport(g,w,-1);drillSupport(g,w,1);
  const x=0,y=0;
  box(g,-w*.43,y-6,w*.86,12,45,7,[0xa68b82,0x73535b,0x4b3544]);
  box(g,x-9,y-9,18,18,50,11,[0xbb8b76,0x785457,0x4b3544]);
  box(g,x-7,y-7,14,14,61,3,[0x8c8586,0x61555e,0x40343e]);
  for(let i=0;i<3;i++)line(g,0x4e3d48,1.3,point(x-4+i*4,y-5,65),point(x-4+i*4,y+5,65));
  bolt(g,-w*.36,y,53);
  bolt(g,w*.36,y,53);
}
function auger(g,w,h,phase,lift=0) {
  const x=0,y=0;
  const p=point(x,y,42), q=point(x,y,1+lift);
  // Solid steel core plus four broad, connected cutting flights. No fine
  // fragmented linework that dissolves into speckle when the camera zooms out.
  const top=p.y+2,bottom=q.y-6;
  poly(g,0x282731,[xy(p.x-5,top),xy(p.x+5,top),xy(p.x+4,bottom),xy(p.x,bottom+7),xy(p.x-4,bottom)],true);
  poly(g,0x70858a,[xy(p.x-3.5,top),xy(p.x+2.5,top),xy(p.x+2,bottom),xy(p.x,bottom+4),xy(p.x-3,bottom)]);
  poly(g,0x9eada9,[xy(p.x-3,top+1),xy(p.x,top+1),xy(p.x,bottom-1),xy(p.x-2,bottom-1)]);
  const offset=Math.floor(phase*2)/6*8;
  for(let i=-1;i<5;i++){
    const cy=top+3+i*8+offset-lift;
    if(cy<top-4||cy>bottom+2)continue;
    const clamp=v=>Math.max(top,Math.min(bottom,v));
    const r=7.6-Math.max(0,cy-top)*.09;
    const flight=[xy(p.x-r,clamp(cy-2)),xy(p.x+r,clamp(cy+2)),xy(p.x+r-1,clamp(cy+5)),xy(p.x-r+1,clamp(cy+2))];
    poly(g,0x292a34,flight,true);
    poly(g,0xb7b9ac,[flight[0],flight[1],xy(p.x+r-1,clamp(cy+3.5)),xy(p.x-r+1,clamp(cy+.5))]);
    poly(g,0x7d8f8e,[xy(p.x-r+1,clamp(cy+.5)),xy(p.x+r-1,clamp(cy+3.5)),flight[2],flight[3]]);
  }
  poly(g,0xa0aaa3,[xy(q.x-4,q.y-7),xy(q.x+4,q.y-7),xy(q.x,q.y+1)],true);
  // Visible bearing between the shaft and the underside of the beam.
  box(g,x-5,y-5,10,10,40,5,[0x9e8d86,0x685760,0x433742]);
}
function turret(g,w,h) {
  chassis(g,w,h);
  for(const [x,y] of [[-w*.28,h*.24],[w*.28,h*.24],[0,-h*.32]]) {
    line(g,C.ink,10,point(x,y,5),point(0,0,18));
    line(g,C.steel,5,point(x,y,6),point(0,0,18));
    box(g,x-5,y-5,10,10,4,4);
  }
  const p=point(0,0,12);
  ellipse(g,p.x,p.y,30,17,C.dark,true);
  ellipse(g,p.x,p.y-5,26,15,C.metal,true);
}
function ruin(g,w,h) {
  shadow(g,(w+h)*.73,(w+h)*.38);
  const x=-w*.46,y=-h*.43,a=w*.92,b=h*.85;
  box(g,x,y,a,b,0,10,[0x71606a,0x483b49,0x3a303c]);
  box(g,x+8,y+7,a-16,b-12,10,48,[0x7a606b,0x59434f,0x483543]);
  box(g,x+13,y+12,a-26,b-22,58,8,[0x9a7880,0x65505a,0x4b3b48]);
  const fy=y+b-4;
  panel(g,-w*.21,fy,w*.42,9,43,0x2c2831);
  panel(g,-w*.18,fy+.5,w*.36,11,38,0x4d3e48);
  for(let i=0;i<7;i++) panel(g,-w*.17,fy+1,w*.34,13+i*5,2,0x302a34,false);
  for(const xx of [-w*.24,w*.19]) panel(g,xx,fy+1,w*.05,9,46,0x98767b);
  panel(g,-w*.055,fy+1,w*.11,50,5,0xe9a46e);
  for(const xx of [-w*.40,w*.29,w*.29+w*.55,w*.36]) {
    panel(g,xx,fy+.5,w*.055,17,25,0x342b36);
    for(let z=20;z<40;z+=5) panel(g,xx+2,fy+1,w*.055-4,z,1.5,0x8b7075,false);
  }
  for(let i=0;i<5;i++) {
    const xx=x+28+i*(a-56)/5;
    line(g,0x523e4b,1.5,point(xx,y+16,66),point(xx,y+b-16,66));
  }
  box(g,x+19,y+18,36,32,66,8,[C.steel,C.side,C.dark]);
  post(g,w*.28,-h*.22,66,24,3,C.steel);
  const antenna=point(w*.28,-h*.22,90);
  ellipse(g,antenna.x,antenna.y,25,13,0x9a7a7e,true);
  const stepY=fy+2;
  for(let i=0;i<3;i++) box(g,-w*.2,stepY+i*7,w*.4,7,0,8-i*2,[0x78616a,0x4f3e4a,0x382c38]);
}
function lantern(g,w,h){
  shadow(g,25,15);
  box(g,-9,-9,18,18,0,4,[0x71646e,0x443746,0x332935]);
  box(g,-4,-4,8,8,4,5,[0x91817b,0x574b55,C.dark]);
  post(g,0,0,9,20,2.4,0x84737a);
  box(g,-5,-5,10,10,29,11,[0x63535b,0x3e3341,0x302a37]);
  box(g,-6,-6,12,12,40,3,[0x988075,0x594a50,0x453944]);
}
function rock(g,w,h,r,crystal=false,style='standard') {
  const n=crystal?(style==='talus-crystal'?4:style==='needle-crystal'?3:5):3;
  const variant=Math.floor(r()*3);
  const facets=style==='glass'?[0x879db3,0x535e80,0xe3f0f8]:style==='amethyst'?[0x9176be,0x574164,0xf2c5ff]:[[0x789fc3,0x494871,0xc8e1ff],[0x70b0a7,0x3f777b,0xc0ebe1],[0x8c98c5,0x575886,0xded6fb]][variant];
  const fragments=[];
  for(let i=0;i<n;i++){
    const p=point((r()-.5)*w*.6,(r()-.5)*h*.65);
    const s=w*(style==='talus-crystal'?.24+r()*.16:style==='needle-crystal'?.11+r()*.10:.16+r()*.16),z=crystal?(style==='glass'?18+r()*18:style==='talus-crystal'?5+r()*13:style==='needle-crystal'?21+r()*19:12+r()*21):(style==='basalt'?10+r()*15:style==='saltstone'?3+r()*7:6+r()*10);
    fragments.push({p,s,z});
  }
  // The fragment positions vary within each cell. Shade their real contact
  // patches first, not an arbitrary ellipse centered on the entire cell.
  for(const {p,s} of fragments)for(const sh of stoneContactShadow(p.x,p.y,s))
    ellipse(g,sh.x,sh.y,sh.w,sh.h,C.shadow,false,sh.alpha);
  if(crystal) ellipse(g,2,1,w*.9,h*.53,facets[0],false,.19);
  for(const {p,s,z} of fragments){
    const a=xy(p.x-s,p.y-2),b=xy(p.x-s*.4,p.y-z),c=xy(p.x+s*.31,p.y-z*.83),d=xy(p.x+s,p.y-3),e=xy(p.x+s*.26,p.y+s*.34),f=xy(p.x-s*.33,p.y+s*.39);
    if(crystal){
      poly(g,0x5c3249,[a,b,c,d,e,f],true);
      poly(g,facets[0],[a,b,xy(p.x,p.y-z*.18),f],true);
      poly(g,facets[1],[b,c,d,e,xy(p.x,p.y-z*.18)],true);
      line(g,facets[2],1.2,b,xy(p.x,p.y-z*.18));
      g.fillStyle(facets[2],.70).fillRect(b.x,b.y,2,2);
      line(g,facets[2],1,xy(p.x,p.y-z*.18),e,.38);
    }else{
      poly(g,0x473744,[a,b,c,d,e,f],true);
      poly(g,style==='basalt'?0x9b806d:style==='saltstone'?0xb4b3a5:0x82626d,[a,b,c,xy(p.x,p.y-z*.3)],true);
      poly(g,style==='saltstone'?0x7f847e:0x5e4856,[a,xy(p.x,p.y-z*.3),c,d,e,f],true);
      line(g,0xa27e84,1,a,b,.6);
    }
  }
}
function frontierPlant(g,w,h,r,style){
  shadow(g,w*.65,h*.44);
  const z=Math.min(53,26+w*.43),lean=(r()-.5)*8;
  if(style==='reed'){
    // Braided, reed-like marsh organism with a dark root bulb and pale seed
    // flags. One consistent natural billboard, no expensive 3D geometry.
    ellipse(g,0,-3,w*.48,13,0x303d3b,true);ellipse(g,-2,-5,w*.32,7,0x66765c);
    for(let i=0;i<5;i++){
      const x=(i-2)*w*.12,h=z*(.72+(i%3)*.14),bend=(r()-.5)*8,root=xy(x*.55,-2),mid=xy(x+bend*.55,-h*.55),tip=xy(x+bend,-h);
      path(g,C.ink,4.2,[root,mid,tip]);path(g,i%2?0x7d8e6e:0x9ca680,2.1,[root,mid,tip]);
      const side=i%2?1:-1;poly(g,0x3e5855,[mid,xy(mid.x+side*w*.30,mid.y-6),xy(tip.x+side*w*.12,tip.y+5),tip],true);
      line(g,0xaac09d,1.3,mid,tip);ellipse(g,tip.x,tip.y,5,8,0xb7bd8e,true);g.fillStyle(0xdce3aa,.9).fillRect(tip.x-1,tip.y-3,2,2);
    }
  }else if(style==='sail'){
    const root=xy(0,0),tip=xy(lean,-z),middle=xy(lean*.5,-z*.48);
    path(g,C.ink,6,[root,middle,tip]);path(g,0x777e70,3,[root,middle,tip]);
    for(const sign of [-1,1]){
      const a=xy(lean,-z*.87),b=xy(lean+sign*(w*.43),-z*.79),c=xy(lean+sign*w*.52,-z*.43),d=xy(lean+sign*w*.18,-z*.24);
      poly(g,0x26373e,[a,b,c,d,xy(lean,-z*.48)],true);
      poly(g,sign<0?0x628f80:0x456b66,[a,b,c,xy(lean+sign*w*.14,-z*.54)],true);
      for(let j=1;j<=4;j++){const f=j/5;line(g,0x9dc6a1,1,xy(lean,-z*.84),xy(lean+sign*w*(.43+.09*f),-z*(.79-.36*f)),.66);}
      line(g,0xb8caa0,1.3,a,b,.85);
    }
    poly(g,0x46534d,[xy(-8,1),xy(-2,-8),xy(2,-6),xy(9,1),xy(1,4)],true);
    g.fillStyle(0xd0c782,.85).fillRect(lean-1,-z,3.2,3.2);
  }else{
    // Arched stems with suspended bioluminescent fruit; no detached shadow.
    const palette=[0xa88daf,0x8db5a8,0xcaa88b];
    for(let i=0;i<3;i++){
      const f=i-1,x=lean+f*w*.28,y=-z*(i===1?1:.76),k=palette[i];
      const a=xy(f*3,0),b=xy(f*w*.12,y*.5),c=xy(x,y-4),d=xy(x+f*3,y+4);
      path(g,C.ink,6,[a,b,c,d]);path(g,0x706679,3,[a,b,c,d]);line(g,0xbca99e,1,b,c,.8);
      poly(g,0x332d42,[xy(d.x-5,d.y-2),xy(d.x-7,d.y+4),xy(d.x-2,d.y+11),xy(d.x+5,d.y+8),xy(d.x+6,d.y+1)],true);
      poly(g,k,[xy(d.x-3,d.y),xy(d.x-4,d.y+4),xy(d.x,d.y+9),xy(d.x+4,d.y+6),xy(d.x+3,d.y+1)]);
      g.fillStyle(0xe9e9c8,.88).fillRect(d.x-1,d.y+2,3.2,3.2);
    }
  }
}
function tree(g,w,h,r) {
  // The plant grows from a small central root; its canopy does not cast a
  // detached, dark oval the size of the whole placement cell.
  shadow(g,w*.65,h*.44);
  const form=Math.floor(r()*3);
  const height=Math.min(53,w*(.65+r()*.62)), lean=project((r()-.5)*w*.36,w*.13).x;
  const count=form===2?3:4+Math.floor(r()*2);
  const stemColor=[0x87405c,0x52726d,0x84645c][form];
  const budColor=[0xaf5068,0x70a294,0xb98a65][form];
  const coreColor=[0xf28476,0xb4e4b7,0xf6c48b][form];
  ellipse(g,lean*.25,0,w*.64,h*.32,budColor,false,.13);
  for(let i=0;i<count;i++){
    const f=i/(count-1)*2-1;
    const branch=project(f*w*.42,Math.sin(i*2.4)*w*.30);
    const x=lean+branch.x, y=branch.y*.46-height*(1-.5*Math.abs(f))*(.8+r()*.35);
    const stem=[xy(0,0),xy(f*w*.12,y*.26),xy(x*.9,y*.54),xy(x,y)];
    path(g,C.ink,6,stem);
    path(g,stemColor,3,stem);
    path(g,coreColor,1,[stem[1],stem[2],stem[3]],.50);
    if(form===1){
      for(const sign of [-1,1]){
        const a=stem[2], q=xy(a.x+sign*w*.13,a.y-7);
        poly(g,stemColor,[a,xy(q.x-sign*2,q.y-4),q,xy(a.x+sign*3,a.y+1)],true);
      }
    }
    const side=f<0?-1:1;
    const bud=[xy(x-4,y+6),xy(x-5,y-2),xy(x+side*4,y-8),xy(x+5,y),xy(x+2,y+5)];
    if(form===2){
      const capW=Math.max(5,w*.23);
      poly(g,0x4b3b40,[xy(x-capW,y+2),xy(x-capW*.54,y-4),xy(x+capW*.25,y-6),xy(x+capW,y-1),xy(x+capW*.56,y+3),xy(x-capW*.35,y+4)],true);
      poly(g,budColor,[xy(x-capW*.89,y+1),xy(x-capW*.45,y-3),xy(x+capW*.25,y-5),xy(x+capW*.9,y-1),xy(x+capW*.1,y+1)]);
      line(g,coreColor,1,xy(x-capW*.44,y-3),xy(x+capW*.14,y-4),.6);
    }else{
      poly(g,budColor,bud,true);
      g.fillStyle(coreColor,.75).fillRect(x-2,y-3,3,3);
    }
  }
  for(let j=-1;j<=1;j++){
    const x=j*w*.24;
    poly(g,0x64364e,[xy(0,2),xy(x-4,-3),xy(x+j*5,-10),xy(x+5,-3)],true);
  }
}
const heights = {relay:100,machine:52,crate:36,belt:5,furnace:70,drill:63,turret:34,ruin:99,rock:24,tree:54,crystal:35,deposit:0,lamp:43,synth:62,medbay:47,repairbay:52,battery:54,cooler:50,dampener:74,feeder:34,workbench:64,fabricator:66,beacon:84,assembler:64,freight:68,caveprobe:36,dock:49,missionyard:128};
const equipment = new Set(Object.keys(items));
export const isEquipmentProp=kind=>equipment.has(kind);
export function artAngle({kind,x,y}){
  const mechanical=equipment.has(kind);
  const step=mechanical?10:45;
  // Stagger the atlas swaps of distant foliage instead of allocating every
  // new variation in the very same frame. Cardinal views remain exact.
  const bias=mechanical?0:((Math.imul(x,71)^Math.imul(y,53))>>>0)%31-15;
  return BASE_YAW+Math.round((cameraSettings.yaw-BASE_YAW+bias)/step)*step;
}
const canonicalAtlasYaw=yaw=>BASE_YAW+((yaw-BASE_YAW)%360+360)%360;
export function propArtAngle(prop,surface=false){
  if(surface&&(isSurfaceBillboard(prop.kind)||isSurfaceDecal(prop.kind)))return BASE_YAW;
  // Texture keys already canonicalize yaw; use the same representative for
  // the painter itself. Otherwise sin(180°) and sin(-180°) can round a tiny
  // boundary differently depending on which direction first filled the cache.
  const yaw=artAngle(prop);return surface?canonicalAtlasYaw(yaw):yaw;
}
export function createProp(scene,prop,forceSprite=false,reuse=null,textureOnly=false) {
  const mesh=!textureOnly&&!forceSprite&&meshEnabled(scene,prop.kind,prop.w,prop.h);
  const snapped=mesh?cameraSettings.yaw:propArtAngle(prop,scene.surfaceRelief);
  if(cameraSettings.yaw!==snapped){
    const view=withYaw(snapped,()=>createProp(scene,prop,forceSprite,reuse,textureOnly));
    if(textureOnly)return view;
    const p=(scene.surfaceRelief?projectSurface:project)(prop.x+prop.w/2,prop.y+prop.h/2);
    if(scene.surfaceRelief&&isSurfaceBillboard(prop.kind)){
      const base=footprint(-prop.w/2,-prop.h/2,prop.w,prop.h);
      prop.front=p.y+Math.max(...base.map(v=>v.y));prop.top=p.y-prop.artHeight;
      view.setDepth(prop.kind==='deposit'?-2:10000+prop.front);
      prop.crystalLight?.setPosition(p.x,p.y);
    }
    return view.setPosition(p.x,p.y);
  }
  const {x,y,w,h,kind}=prop;
  const center=(scene.surfaceRelief?projectSurface:project)(x+w/2,y+h/2),base=footprint(-w/2,-h/2,w,h);
  const top=base.map(p=>xy(p.x,p.y-heights[kind]));
  const seed=Math.round(x*193+y*513);
  const variation=['tree','rock','crystal','deposit'].includes(kind)?Math.abs(seed+Math.floor(x/32)*7+Math.floor(y/32)*13)%17:0;
  const margin=Math.max(...base.map(p=>p.x))+18,dy=Math.max(...base.map(p=>p.y));
  const style=scene.surfaceRelief&&isSurfaceBillboard(kind)?(prop.volumeGrid?volumePropStyle(prop,variation):frontierArtStyle(activeTerrain,prop,variation)):'standard';
  const yaw=snapped,artHeight=landmarkArtHeight(style,w)??heights[kind];
  const view=mesh?createBuildingMeshView(scene,kind,w,h,center.x,center.y,heights[kind],kind==='belt'?{dir:prop.dir,inDir:prop.inDir??prop.dir,animated:Boolean(prop.powered)&&prop.volumeGrid,bodyOnly:Boolean(prop.powered)&&prop.volumeGrid}:{},reuse):pixelImage(scene,[kind==='relay'?'relay-v3':isSurfaceBillboard(kind)?kind+'-contact-v2-'+style:kind==='deposit'&&surfaceOreKey(prop)!=='ore'?'deposit-'+surfaceOreKey(prop):kind,w,h,variation,(yaw%360+360)%360].join('-'),center.x,center.y,
    -margin,-dy-artHeight-18,margin,dy+18,g=>{
      const r=rnd(w*431+variation*7919);
      if(landmarkStyle(style))paintRemoteLandmark(g,w,h,r,style);
      else if(kind==='deposit') ore(g,w,h,r,surfaceOreKey(prop));
      else if(kind==='rock'||kind==='crystal') rock(g,w,h,r,kind==='crystal',style);
      else if(kind==='tree') style==='standard'?tree(g,w,h,r):frontierPlant(g,w,h,r,style);
      else ({relay,machine,drill,turret,ruin,crate,belt,furnace,lamp:lantern,synth,medbay,repairbay,battery,cooler,dampener,feeder,workbench,fabricator,beacon,assembler,freight,caveprobe,dock,missionyard})[kind](g,w,h);
    },reuse,scene.surfaceRelief&&kind!=='deposit'&&kind!=='belt',textureOnly,Boolean(scene.volumePlanet&&(isSurfaceBillboard(kind)||isSurfaceDecal(kind))));
  if(textureOnly)return view;
  prop.view=view;
  if(scene.surfaceRelief&&isSurfaceDecal(kind))groundDecal(view,yaw);
  if(scene.surfaceRelief&&!scene.volumePlanet&&kind==='crystal'){
    const landmark=landmarkStyle(style),extent=(landmark?1.75:2.6)*w;
    const halo=lightPool(scene,center.x,center.y,extent,(landmark?1.08:1.8)*w,style==='glass'||landmark?0x9bbce2:style==='amethyst'?0xb48de0:0x78c6c2,landmark?.18:.32,-1.85,'field');
    halo.lightRefresh=()=>{const p=projectSurface(x+w/2,y+h/2);halo.setPosition(p.x,p.y);fitGroundLight(halo,x+w/2,y+h/2,extent,terrainHeight);};
    halo.orbitAnchor=()=>{if(halo.visible)halo.lightRefresh();};halo.orbitAnchor();
    view.on('destroy',()=>halo.destroy());
    prop.crystalLight=halo;
  }
  prop.front=center.y+dy;
  prop.artHeight=artHeight;
  prop.top=center.y-prop.artHeight;
  prop.halfWidth=margin-18;
  prop.artHalfWidth=prop.halfWidth;
  prop.viewYaw=yaw;
  view.setDepth(kind==='deposit'?-2:kind==='belt'?-1.5:10000+prop.front);
  if(equipment.has(kind)) updatePropHitArea(prop);
  return view;
}
// Mechanical pixel sprites are generated lazily by the same painter; on
// the first orbit the readback needed to prepare their occlusion masks can
// bunch into a few long frames. Prepare one missing nearby atlas texture
// per idle frame, with exactly the original Canvas pixels and mask.
export function warmEquipmentArt(scene){
  const warm=scene.surfaceArtWarm??={known:new Set(),queue:[],cursor:0};
  for(const p of scene.units??[]){
    if(!p.view?.scene||p.view.gpuMesh||p.w*p.h>4*32*32||(scene.volumePlanet?!p.view.visible:!nearCamera(scene,p.view.x,p.view.y,180)))continue;
    const id=`${p.kind}:${p.w}:${p.h}`;if(warm.known.has(id))continue;warm.known.add(id);
    const base=propArtAngle(p,true),prop={kind:p.kind,w:p.w,h:p.h,x:p.x,y:p.y};
    for(let i=1;i<=18;i++)for(const sign of i===18?[1]:[1,-1]){
      const yaw=canonicalAtlasYaw(base+sign*i*10);
      warm.queue.push({prop,yaw,key:[p.kind==='relay'?'relay-v3':p.kind,p.w,p.h,0,(yaw%360+360)%360].join('-')});
    }
  }
  while(warm.cursor<warm.queue.length){
    const entry=warm.queue[warm.cursor++];if(scene.textures.exists(entry.key))continue;
    withYaw(entry.yaw,()=>createProp(scene,entry.prop,true,null,true));return;
  }
}
export function updatePropHitArea(prop){
  const {w,h,kind,view}=prop,base=footprint(-w/2,-h/2,w,h);
  const top=base.map(p=>xy(p.x,p.y-heights[kind])),dy=Math.max(...base.map(p=>p.y));
  const front=base.findIndex(p=>p.y===dy),left=(front+1)%4,right=(front+3)%4;
  const area=new Phaser.Geom.Polygon([top[left],top[(front+2)%4],top[right],base[right],base[front],base[left]]
    .map(p=>xy(p.x/view.scaleX+view.displayOriginX,p.y/view.scaleY+view.displayOriginY)));
  if(view.input)view.input.hitArea=area;else view.setInteractive(area,Phaser.Geom.Polygon.Contains);
}
function lamp(g,p,on,w=11,h=5,color=C.amber,highlight=C.lamp){
  // Emissive pixels define an indicator. A separate local source supplies
  // the optional glow, never an oversized oval over the machine body.
  g.fillStyle(C.ink).fillRect(p.x-w/2-1,p.y-h/2-1,w+2,h+2);
  g.fillStyle(on?color:0x60404b).fillRect(p.x-w/2,p.y-h/2,w,h);
  if(on) g.fillStyle(highlight).fillRect(p.x-w/2+1,p.y-h/2+1,w-2,1.4);
}
function faceLamp(g,x,y,w,z,h,on,color=0xc68a55,highlight=0xffdb9c){
  panel(g,x-1,y,w+2,z-1,h+2,0x302731);
  panel(g,x,y+.2,w,z,h,on?color:0x5b4550,false);
  if(on)panel(g,x+1,y+.3,w-2,z+h*.5,h*.35,highlight,false);
}
function smoke(g,p,t){
  for(let i=0;i<3;i++){
    const v=(t+5*i)%15;
    ellipse(g,p.x+v*.65,p.y-v*1.7,4+v*.6,4+v*.45,0xc6abb0,false,.35-v*.022);
  }
}
function chips(g,p,t,material='ore'){
  const palette=surfaceOrePalette[material];
  for(let i=0;i<5;i++){
    const v=((t+2*i)%9)/9;
    g.fillStyle(palette?(i%2?palette.edge:palette.top[0]):i%2?0x95b5a2:0xc38d71,1-v).fillRect(p.x+(i%2?1:-1)*v*(12+i*2),p.y-Math.sin(v*Math.PI)*(5+i*2),3,3);
  }
}
export function paintEquipment(prop,angle=prop.aimAngle||0) {
  const {kind,view}=prop;
  prop.aimAngle=angle;
  const scene=view.scene,ghost=view.depth>=19000;
  if(!ghost&&scene.surfaceRelief&&!scene.volumePlanet&&scene.cameraAnchor&&!nearCamera(scene,view.x,view.y,200)){
    prop.marker?.setVisible(false);prop.portMarker?.setVisible(false);
    paintEquipmentLights(prop);return;
  }
  // An offscreen machine can retain its previous cached angle. Bring it up
  // to the current angle before it could enter the padded rendering region.
  if(!view.gpuMesh&&scene.surfaceRelief&&prop.viewYaw!==propArtAngle(prop,true)){
    withYaw(propArtAngle(prop,true),()=>createProp(scene,prop,false,view));
  }
  if(scene.volumePlanet&&(view.gpuMesh?.mechanism||view.volumeRigidPose)){
    // All attached lights, motion and moving bodies now live in the mesh.
    // The outlet remains an explicit ground-oriented UI indicator only.
    prop.marker?.setVisible(false);
    // The spherical adapter paints the physically projected port directly.
    return;
  }
  if(kind==='drill'){
    const time=prop.animTime??scene.time.now,active=!ghost&&prop.powered&&(prop.volumeGrid?Boolean(prop.process)&&totalCargo(prop)===0:totalCargo(prop)<8&&prop.deposit?.reserve>0);
    prop.drillVisual=advanceDrillMotion(prop.drillVisual,time,active);
    // Derive from the immutable world anchor, never from last frame's offset.
    if(!ghost&&!scene.volumePlanet){const p=(scene.surfaceRelief?projectSurface:project)(prop.x+prop.w/2,prop.y+prop.h/2),j=drillShake(prop.drillVisual,time);view.setPosition(p.x+j.x,p.y+j.y);}
  }
  if(!scene.volumePlanet)paintEquipmentLights(prop);
  const marker=prop.marker??=view.scene.add.graphics().setPosition(view.x,view.y-(kind==='turret'?18:0)).setDepth(view.depth+.1);
  if(kind==='drill')marker.setPosition(view.x,view.y);
  if(!ghost)marker.setVisible(view.visible);
  if(kind==='crate'||kind==='lamp'){
    const state=cameraSettings.yaw+':'+prop.powered+':'+(prop.pulse>0);
    if(marker.staticState!==state){
      drawMechanism(new PixelBrush(marker.clear()),prop,angle);
      marker.staticState=state;
    }
  }else drawMechanism(new PixelBrush(marker.clear()),prop,angle);
  if(!scene.volumePlanet&&outputs.includes(kind)&&kind!=='belt'){
    const indicator=prop.portMarker??=view.scene.add.graphics().setPosition(view.x,view.y).setDepth(view.depth>19000?19999:19000);
    if(!ghost)indicator.setVisible(view.visible&&!(kind==='dock'&&prop.routeTo));
    const state=(prop.chartArtYaw??cameraSettings.yaw)+':'+prop.dir+':'+prop.portLane+':'+prop.powered+':'+(prop.routeTo??'');
    if(prop.portState!==state){
      prop.portState=state;
      withYaw(prop.chartArtYaw??cameraSettings.yaw,()=>outputIndicator(new PixelBrush(indicator.clear()),prop));
    }
  }
}

export function equipmentIcon(scene,p){
  const view=createProp(scene,p,true);
  const canvas=document.createElement('canvas');
  const size=p.kind==='relay'?190:p.kind==='dock'?138:p.kind==='belt'?48:102;
  canvas.width=canvas.height=96;
  const ctx=canvas.getContext('2d');
  ctx.imageSmoothingEnabled=false;
  ctx.translate(48,p.kind==='belt'?48:67);
  ctx.scale(96/size,96/size);
  ctx.drawImage(view.texture.getSourceImage(),-view.displayOriginX*view.scaleX,
    -view.displayOriginY*view.scaleY,view.displayWidth,view.displayHeight);
  view.destroy();
  if(p.kind==='turret')ctx.translate(0,-18);
  drawMechanism(new PixelBrush({
    fillStyle(color,alpha){ctx.fillStyle='#'+color.toString(16).padStart(6,'0');ctx.globalAlpha=alpha},
    fillRect(x,y,w,h){ctx.fillRect(x,y,w,h)},
  }),{...p,powered:true,ore:p.kind==='furnace'?1:0},-.35);
  return canvas.toDataURL();
}

function drawMechanism(g,prop,angle){
  const {kind}=prop,swapped=prop.volumeGrid&&kind==='crate'&&(prop.dir??2)%2===1,w=swapped?prop.h:prop.w,h=swapped?prop.w:prop.h;
  const t=prop.frame||0, on=prop.powered;
  if(outputs.includes(kind)&&!(kind==='dock'&&prop.routeTo)&&!(kind==='belt'&&prop.volumeGrid&&prop.view?.gpuMesh)) withYaw(prop.chartArtYaw??cameraSettings.yaw,()=>transport(g,prop,t));
  if(kind==='lamp'){
    const p=point(0,0,35);
    ellipse(g,p.x,p.y,15,12,on?0xffbe75:0x493b48,false,on?.23:.3);
    poly(g,on?0xffcc88:0x62545b,[xy(p.x-4,p.y-4),xy(p.x+4,p.y-4),xy(p.x+4,p.y+4),xy(p.x-4,p.y+4)]);
    g.fillStyle(on?0xffedc4:0x887879).fillRect(p.x-2,p.y-3,3,5);
  }else if(kind==='relay'){
    // Muted amber indicator trim is attached to the lower metal plinth. Inactive
    // channels remain dark, with no free-floating glow on the ground.
    const lit=on&&graphicsSettings.enabled('lights');
    for(const {p,q} of relayBaseSegments(w,h,cameraSettings.yaw)){
      const strip=(lo,hi)=>[point(...p,lo),point(...q,lo),point(...q,hi),point(...p,hi)];
      poly(g,lit?0x795141:0x303540,strip(2.8,5.3));
      if(lit)poly(g,0xd7a36d,strip(3.2,4.6));
    }
    const beacon=point(-w*.23,h*.05,94);
    paintRelayBeacon(g,beacon,relayBeaconOn(prop));
    faceLamp(g,-11,h*.28+1.25,22,32,4,on,0xc68a55,0xffdb9c);
    lamp(g,point(-w*.23,h*.05,78),prop.powered,5,13,0xce9059,0xffd69f);
  }else if(kind==='synth'){
    const active=on&&prop.metal>=2&&prop.crystal>0&&prop.alloy<8;
    const p=point(0,0,48),a=active?0xffd7a2:0xb68baf;
    poly(g,a,[xy(p.x-2,p.y-8),xy(p.x+3,p.y-7),xy(p.x+5,p.y-1),xy(p.x,p.y+1)]);
    if(active)for(let i=0;i<3;i++){const u=(t+i)%3;lamp(g,point(-12+i*11,0,38),u!==0,3.2,3.2,0xf5b777,0xffe6bc);}
    faceLamp(g,-15,23.2,8,15,4,on);
  }else if(kind==='repairbay'){
    const active=on&&prop.ore>0&&prop.elapsed>0;
    for(const side of [-1,1]){
      const a=point(10,side*9.5,41),b=point(2+(active?Math.sin(t*.38+side)*2:0),side*8,46),c=point(-4,side*5,36+(active?Math.sin(t*.38+side)*2:0));
      path(g,C.ink,6,[a,b,c]);path(g,0xb8a293,3,[a,b,c]);ellipse(g,b.x,b.y,6,4,0x78615d,true);
      lamp(g,c,active,4,4,0xe6b477,0xffe6b0);
    }
    faceLamp(g,-15,23.7,8,16,4,on);
  }else if(kind==='feeder'){
    const palette=materialColors,key=prop.filter??'ore';
    const a=point(0,0,26);g.fillStyle(palette[key]??0x9da19f,on?.9:.4).fillRect(a.x-4,a.y-3,8,7);
    const cargo=Object.keys(palette).find(k=>prop[k]>0),[dx,dy]=directions[prop.dir];
    if(cargo){const b=point(dx*(prop.elapsed??0)/900*12,dy*(prop.elapsed??0)/900*12,28);g.fillStyle(palette[cargo]).fillRect(b.x-2,b.y-3,4,4);}
    faceLamp(g,-7,13.4,7,14,4,on);
  }else if(kind==='fabricator'){
    const active=on&&prop.resonite>=1&&prop.membrane>=2&&prop.alloy>=1&&prop.matrix<8;
    for(const [x,z,c] of [[-8,57,0xa9d2f3],[14,56,0xc0daa8]]){const p=point(x,0,z);lamp(g,p,active,5,7,c,0xffefcf);}
    for(const y of [-12,9]){const p=point(0,y,53+(active?Math.sin(t*.4+y)*2:0));g.fillStyle(active?0xc6e2b2:0x72597c).fillRect(p.x-2,p.y-2,4,4);}
    faceLamp(g,-15,23.7,10,7,4,on);
  }else if(kind==='freight'){
    const active=on&&prop.freightCount>0,travel=active?.5+.5*Math.sin(t*.25):0,head=point(0,0,45-18*travel);
    path(g,C.ink,4,[point(0,0,51),head]);path(g,0xb3a896,2,[point(0,0,51),head]);
    if(active){poly(g,0x3e3a42,[xy(head.x-6,head.y-3),xy(head.x+5,head.y-5),xy(head.x+7,head.y+5),xy(head.x-5,head.y+7)],true);g.fillStyle(materialColors[prop.process]??0x9a9d92).fillRect(head.x-3,head.y-2,6,4);}
    faceLamp(g,-15,23.7,7,10,5,on,active?0xe0b57c:0x91b3a5,0xffe6b5);
  }else if(kind==='missionyard'){
    const stage=Math.max(0,Math.min(4,Math.floor(prop.missionStage??0))),height=[0,17,46,65,108][stage];
    const launch=missionDepartureVisual(prop);if(stage&&launch.visible){box(g,-14,-13,28,26,16+launch.lift,height,[0xcac5b2,0x86959c,0x596873]);if(stage>=3)panel(g,-8,13.2,16,67+launch.lift,8,0x517584);}
    for(let i=0;i<4;i++)faceLamp(g,-w*.29+4+i*4,h*.31+11.4,19,3,3,on&&i<stage,0x96bfad,0xd4e7c9);
  }else if(kind==='assembler'){
    const active=on&&prop.elapsed>0,phase=active?Math.sin(t*.38):0,head=point(-4,1,44+phase*6);
    path(g,C.ink,6,[point(-4,-10,50),point(-4,1,50),head]);path(g,0x9baead,3,[point(-4,-10,50),point(-4,1,50),head]);
    lamp(g,head,active,4,4,0xc6b27f,0xffe6b5);
    const color=materialColors[prop.process]??0x92b2ad,work=point(-4,3,33);
    if(active)g.fillStyle(color).fillRect(work.x-3,work.y-3,6,5);
    faceLamp(g,9,23.7,7,9,4,on);
  }else if(kind==='beacon'){
    const p=point(0,0,71),a=t*.27;ellipse(g,p.x,p.y-3,18,9,0x303b43,true);for(const s of [-1,1])line(g,on?0xc4d8ac:0x707e82,2.4,p,xy(p.x+s*Math.cos(a)*11,p.y+s*Math.sin(a)*5-3));lamp(g,p,on,3.2,5,0x86bbb0,0xe3f6c0);
  }else if(kind==='workbench'){
    const p=point(-9,-7,36);poly(g,0x20323c,[xy(p.x-7,p.y-4),xy(p.x+5,p.y-7),xy(p.x+8,p.y),xy(p.x-4,p.y+4)]);
    if(on)for(let i=0;i<3;i++)line(g,i===t%3?0xffd5a5:0x92b7b2,1.6,xy(p.x-5+i*3,p.y-1),xy(p.x-3+i*3,p.y-2));
    faceLamp(g,-15,24.7,10,7,4,on);
  }else if(kind==='dock'){
    const charge=Math.min(3,Math.floor((prop.elapsed??0)/DOCK_CHARGE_MS*3)),x=w*.25,y=-h*.31+h*.62+.9;
    for(let i=0;i<3;i++)faceLamp(g,x-8+i*6,y,27,4,3,on&&i<charge,0x96b7a9,0xd3e9cf);
    const p=point(-w*.12,0,15);
    if(on){ellipse(g,p.x,p.y,25,11,prop.routeTo?0xc7ab75:0x9fcabd,false,.12);g.fillStyle(prop.routeTo?0xf0c27c:0xc2e4d7,.76).fillRect(p.x-1.6,p.y-1.6,3.2,3.2);}
  }else if(kind==='battery'){
    const charge=Math.max(0,Math.min(3,Math.floor((prop.elapsed??0)/15000+.999)));
    for(const [i,x] of [-18,-1,16].entries())faceLamp(g,x,23.4,10,8,7,i<charge,0x91b3a5,0xd7f4d0);
  }else if(kind==='dampener'){
    const active=on&&prop.elapsed>0,p=point(0,0,61),f=active?.65+.35*Math.sin(t*.38):.18;
    if(active)for(const z of [40,47,54]){const v=point(0,0,z);ellipse(g,v.x,v.y,19-(z-40)*.26,7,0xa9d9c5,false,.18+f*.23);}
    lamp(g,p,active,5,7,0x80b6c0,0xd6f6ed);
    for(let i=0;i<5;i++)faceLamp(g,-16+i*8,24.8,12,4,6,on&&(prop.crystal>i||active&&i===0),0xc19dbb,0xeccbe7);
  }else if(kind==='medbay'){
    const ready=on&&prop.fiber>0&&prop.elapsed>=4500;
    const p=point(-5,-1,39);
    poly(g,0x20333b,[xy(p.x-9,p.y-4),xy(p.x+5,p.y-7),xy(p.x+9,p.y+1),xy(p.x-4,p.y+5)]);
    line(g,on?0x8ed3c3:0x49666c,1.6,xy(p.x-6,p.y-2),xy(p.x-2,p.y-2));
    line(g,ready?0xf9d39a:0x718c89,1.6,xy(p.x-2,p.y-2),xy(p.x,p.y-5));
    line(g,ready?0xf9d39a:0x718c89,1.6,xy(p.x,p.y-5),xy(p.x+3,p.y));
    faceLamp(g,-14,23.1,8,16,5,on,ready?0xe9b26e:0x91b3a5,0xffde9b);
  }else if(kind==='machine'){
    const p=point(-7,-2,31);
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2+(on?t*.32:0);
      line(g,0xaf958a,3,p,xy(p.x+10*Math.cos(a),p.y+6*Math.sin(a)));
    }
    ellipse(g,p.x,p.y,6,4,C.dark,true);
    faceLamp(g,10,22.2,8,13,4,on);
    if(on&&!prop.view?.scene) smoke(g,point(18,-12,47),t);
  }else if(kind==='crate'){
    faceLamp(g,-4,h*.39+2,8,15,4,on);
    if(on && prop.pulse>0) line(g,C.lamp,2,point(-7,0,34),point(7,0,34));
  }else if(kind==='furnace'){
    const hot=on && Boolean(smeltingJob(prop))&&volumeFurnaceRate(prop)>0;
    for(let i=0;i<3;i++) panel(g,-10,25,20,10+i*5,2,hot?(i===t%3?0xffdf8b:0xef7848):0x754443,false);
    faceLamp(g,-20,24.3,4,23,4,on);
    if(hot&&!prop.view?.scene) smoke(g,point(10,-10,60),t);
  }else if(kind==='drill'){
    const active=on && (prop.volumeGrid?Boolean(prop.process)&&totalCargo(prop)===0:totalCargo(prop)<8&&prop.deposit?.reserve>0);
    const yaw=prop.viewYaw??cameraSettings.yaw;
    const motion=prop.drillVisual??{lift:0,spin:0,contact:false};
    // The animation must use the exact same quantized projection as the frame;
    // otherwise the legs and the mask drift relative to one another mid-orbit.
    withYaw(yaw,()=>{
      const paint=()=>{
        auger(g,w,h,motion.spin,motion.lift);
        if(motion.contact&&graphicsSettings.enabled('particles')) chips(g,point(0,0,1),t,prop.volumeGrid?prop.process:surfaceOreKey(prop.deposit));
      };
      if(prop.view?.gpuMesh)paint();else withDrillMask(g,drillFrontMask(w,h,yaw),paint);
      faceLamp(g,-w*.40,-h*.11+.2,w*.12,21,4,on);
    });
  }else if(kind==='turret'){
    const a=xy(Math.cos(angle),Math.sin(angle)), n=xy(-a.y,a.x);
    const kick=on&&(prop.volumeGrid?prop.view?.scene&&prop.view.scene.time.now-(prop.volumeVisualShotAt??-Infinity)<115:prop.nextShot&&prop.nextShot-prop.view.scene.time.now>735)?3:0;
    const p=(u,v)=>xy(a.x*(u-kick)+n.x*v,a.y*(u-kick)+n.y*v);
    if(kick)ellipse(g,a.x*29,a.y*29,10,8,C.lamp);
    poly(g,0x5d4655,[p(-12,-7),p(10,-7),p(13,6),p(-12,6)],true);
    poly(g,0xad7e7e,[p(-10,-6),p(9,-6),p(9,-2),p(-10,-2)],true);
    line(g,C.ink,8,p(7,0),p(27,0));
    line(g,C.steel,4,p(8,-.4),p(27,-.4));
    poly(g,C.dark,[p(22,-4),p(28,-4),p(28,4),p(22,4)],true);
    lamp(g,p(-8,0),prop.powered,5,4);
  }
}
// Actor components are independent of weapon aim, so later equipment can swap out
// just the weapon painter. Foot anchor and projectile muzzle remain unchanged.
function limb(g,a,b,width,color) {
  const len=Math.hypot(b.x-a.x,b.y-a.y)||1;
  const n=xy(-(b.y-a.y)/len,(b.x-a.x)/len);
  const p=(v,offset)=>xy(v.x+n.x*offset,v.y+n.y*offset);
  const r=width/2;
  const plate=[p(a,-r),p(a,r),p(b,r*.8),p(b,-r*.8)];
  poly(g,0x372b3b,plate,true);
  poly(g,color,[p(a,-r*.76),p(a,r*.65),p(b,r*.58),p(b,-r*.58)]);
  line(g,0xb88b86,1,p(a,-r*.64),p(b,-r*.54),.85);
}
// Equipment defines grip positions relative to a single local anchor.
const gear={
  carbine:{anchor:-23,grips:[[0,2],[13,1]],paint(g,p){
    poly(g,C.ink,[p(-9,-3),p(14,-4),p(17,-2),p(17,4),p(-9,4)],true);
    poly(g,0x856673,[p(-7,-3),p(14,-3),p(14,1),p(-7,1)],false);
    line(g,C.ink,5,p(15,0),p(22,0));line(g,C.steel,2,p(16,-1),p(22,-1));
    line(g,C.ink,5,p(0,3),p(-2,8));line(g,0x8e696e,3,p(8,3),p(7,7));
    line(g,C.amber,2,p(4,-2),p(8,-2));
  }},
  drill:{anchor:-18,grips:[[-5,4],[7,4]],paint(g,p,time){
    // Compact two-handle mining tool: motor, casing, collar and steel spiral.
    poly(g,C.ink,[p(-11,-6),p(8,-7),p(13,-3),p(13,5),p(-8,7),p(-12,3)],true);
    poly(g,0xc58b62,[p(-9,-5),p(7,-6),p(11,-2),p(8,1),p(-9,1)],true);
    poly(g,0x68505b,[p(-8,1),p(11,-2),p(11,5),p(-7,6)],true);
    line(g,0xdac0a0,2,p(-6,-4),p(2,-4));
    for(let i=0;i<3;i++)line(g,C.ink,2,p(-6+i*3,-1),p(-6+i*3,3));
    line(g,C.ink,6,p(9,0),p(24,0));line(g,C.steel,4,p(10,0),p(23,0));
    for(let i=0;i<4;i++){const u=12+i*3+(time/45)%3;line(g,C.pale,2,p(u,-2),p(u+2,2))}
    poly(g,C.steel,[p(22,-3),p(28,0),p(22,3)],true);
    line(g,C.ink,4,p(-6,3),p(-6,8));line(g,C.ink,4,p(7,3),p(7,8));
    line(g,C.amber,2,p(1,3),p(4,3));
  }}
};
function poseGear(facing,kind,aiming,mining,time,bob,recoil,leanX=0,leanY=0){
  const part=gear[kind];if(!part)return null;
  let a=facing,origin=xy(0,part.anchor-bob);
  if(kind==='drill'){
    const enter=Math.min(1,mining*7,(1-mining)*8);
    const angle=Math.atan2(facing.y,facing.x);
    a=xy(Math.cos(angle)*.64, .77+Math.sin(angle)*.19);
    const len=Math.hypot(a.x,a.y);a=xy(a.x/len,a.y/len);
    origin=xy(facing.x*(3+enter*4),-27+enter*7+Math.sin(time/17)*.7);
  }else if(!aiming){
    a=xy(facing.x*.82,facing.y*.82+.32);const n=Math.hypot(a.x,a.y);a=xy(a.x/n,a.y/n);
    origin=xy(facing.x*2,-20-bob);
  }
  if(kind==='carbine'&&aiming){
    origin.x-=a.x*recoil*4;
    origin.y-=a.y*recoil*4+recoil*1.8;
  }
  origin.x+=leanX;origin.y+=leanY;
  const p=(u,v)=>xy(origin.x+a.x*u-a.y*v,origin.y+a.y*u+a.x*v);
  return {part,p,grips:part.grips.map(([u,v])=>p(u,v))};
}
// All actor pieces use the exact same primitive rasterizer and pixel pitch.
const suit = {
  k:0x352738, d:0x413049, m:0x86576b, r:0xc27268, t:0xe9a183,
  w:0xffe6bc, p:0xd9a594, b:0x9b6b72, a:0xff9a49, y:0xffe38b,
};
function helmet(g,facing,bob,leanX=0,leanY=0){
  const side=facing.x<0?-1:1,profile=Math.abs(facing.x);
  const rear=facing.y<-.45, center=xy(facing.x*1.6+leanX,-35-bob+leanY);
  const p=(x,y)=>xy(center.x+x*side*.79,center.y+y*.88);
  const shell=[p(-12,-4),p(-8,-10),p(4,-11),p(11,-7),p(13,0),p(10,8),p(3,10),p(-8,8),p(-12,3)];
  poly(g,0x91857e,shell,true);
  poly(g,0xb9a395,[shell[0],shell[1],shell[2],shell[3],p(8,-2),p(-8,-1)]);
  poly(g,0xd2c1a8,[p(-8,-7),p(-6,-9),p(3,-9),p(7,-7),p(-3,-6),p(-9,-3)]);
  poly(g,0x625861,[shell[0],p(-8,-1),p(-6,6),shell[7],shell[8]]);
  if(rear){
    poly(g,0x807772,[p(-7,-3),p(7,-4),p(10,3),p(5,7),p(-6,6)],true);
    path(g,0x604351,1.3,[p(-5,5),p(0,7),p(6,5)]);
  }else{
    const l=-7+profile*4;
    poly(g,0x2d2332,[p(l,-3),p(10,-5),p(13,-1),p(11,5),p(l+1,6),p(l-2,2)],true);
    poly(g,0x96693f,[p(l+1,-1),p(9,-3),p(10,2),p(l+2,3)]);
    poly(g,0xe1b577,[p(l+2,-1),p(8,-3),p(9,-.6),p(l+2,1)]);
  }
  poly(g,0x8e6870,[p(-5,7),p(8,7),p(5,9),p(-4,9)]);
  ellipse(g,p(-8,1).x,p(-8,1).y,4.5,6,0x624758,true);
}
function backpack(g,x,y){
  const p=(u,v)=>xy(x+u,y+v);
  poly(g,0x5e4358,[p(-6,1),p(-3,-3),p(6,-3),p(8,0),p(8,15),p(5,18),p(-5,17),p(-7,13)],true);
  poly(g,0x96676d,[p(-4,-1),p(5,-1),p(6,3),p(-5,3)]);
  poly(g,0x493846,[p(-4,5),p(5,5),p(5,14),p(-4,14)]);
  for(let i=0;i<2;i++)line(g,0xb17b65,1.6,p(-3,7+i*4),p(4,7+i*4));
}
function torso(g,facing,bob,leanX=0,leanY=0){
  const span=9-Math.abs(facing.x)*2;
  const p=(x,y)=>xy(x+facing.x*.7+leanX,y-bob+leanY);
  poly(g,0x584052,[p(-span,-27),p(-5,-30),p(5,-30),p(span,-27),p(span-1,-18),p(5,-13),p(-5,-13),p(-span+1,-18)],true);
  poly(g,0xa16e71,[p(-span+1,-26),p(-4,-28),p(5,-28),p(span-1,-25),p(4,-22),p(-5,-22)]);
  poly(g,0x75515e,[p(-5,-21),p(5,-21),p(4,-17),p(-4,-17)]);
  line(g,0xb78a7c,1.6,p(-4,-25),p(4,-25));
  poly(g,0x382b3a,[p(-6,-16),p(6,-16),p(5,-13),p(-5,-13)]);
  g.fillStyle(0xaf8874).fillRect(-1.6+leanX,-16-bob+leanY,3.2,3.2);
}
function explorer(g,facing,{moving=false,time=0,moveFacing=facing,mining=0,equipment='carbine',aiming=false,slope=0,recoil=0,terrainPose=false,gear,gait:motionGait,walkPhase}={}) {
  shadow(g,26,15);
  const grade=terrainPose&&moving?slope:0;
  const leanX=moveFacing.x*grade*8,leanY=moveFacing.y*grade*3;
  const strideGain=1-Math.max(0,slope)*(terrainPose?.62:.3)+Math.max(0,-slope)*(terrainPose?.24:.12);
  const amplitude=motionGait??(moving?1:0),gait=Math.sin(walkPhase??time/83)*strideGain*amplitude,bob=Math.abs(gait)*2.5+(1-amplitude)*Math.sin(time/420)*.85,
    rear=facing.y<-.45,side=facing.x<0,profile=Math.abs(facing.x);
  const shoulderSpan=8-profile*3;
  const walk=[];
  for(const v of [-1,1]){
    const stride=gait*v;
    const foot=xy(v*(6-profile*2)+moveFacing.x*stride*8,moveFacing.y*stride*5-Math.max(0,stride)*(3+Math.max(0,grade)*5)-grade*stride*7);
    const knee=xy(v*(5-profile*2)+moveFacing.x*stride*5,-8-bob+moveFacing.y*stride*3-grade*stride*3);
    walk.push({v,foot,knee});
  }
  walk.sort((a,b)=>a.foot.y-b.foot.y);
  for(const {v,foot,knee} of walk){
    limb(g,xy(v*4+leanX*.38,-16-bob+leanY*.38),knee,7,suit.d);
    limb(g,knee,foot,6,suit.m);
    poly(g,0xa77270,[xy(knee.x-2.8,knee.y-2.8),xy(knee.x+2.8,knee.y-2.8),xy(knee.x+2.4,knee.y+2.4),xy(knee.x-2.4,knee.y+2.4)],true);
    const toe=foot.x+facing.x*2.7;
    poly(g,0x634758,[xy(foot.x-3.5,foot.y-2.8),xy(foot.x+3.5,foot.y-2.8),xy(toe+4,foot.y+1),xy(toe+3,foot.y+3),xy(toe-4,foot.y+3),xy(foot.x-4,foot.y)],true);
  }
  const held=poseGear(facing,equipment,aiming,mining,time,bob,recoil,leanX,leanY);
  const packX=-facing.x*7+leanX;
  function arm(v,grip){
    const sh=xy(v*shoulderSpan+leanX,-26-bob+leanY);
    const swing=gait*v*6;
    const hand=grip||xy(sh.x+moveFacing.x*swing+v*1.5,-11-bob+moveFacing.y*swing-Math.abs(swing)*.3);
    const elbow=xy(sh.x*.64+hand.x*.36+v*(grip?3:2),sh.y*.5+hand.y*.5+3);
    limb(g,sh,elbow,6,0x8b5967);
    poly(g,0xb47c75,[xy(sh.x-3.6,sh.y-2.8),xy(sh.x+2.7,sh.y-3.4),xy(sh.x+4,sh.y),xy(sh.x+2.5,sh.y+3),xy(sh.x-3,sh.y+2.5)],true);
    limb(g,elbow,hand,5,0x745264);
    poly(g,0x624958,[xy(hand.x-2.5,hand.y-2.4),xy(hand.x+2.5,hand.y-2.4),xy(hand.x+2.4,hand.y+2.4),xy(hand.x-2,hand.y+2.4)],true);
  }
  const grips=held?[...held.grips].sort((a,b)=>a.x-b.x):[];
  const far=side?1:-1,near=-far;
  arm(far,held?grips[far===-1?0:1]:null);
  if(!rear)backpack(g,packX,-26-bob+leanY);
  torso(g,facing,bob,leanX,leanY);
  // A muzzle flash, tool tip or flying chip should not reveal a cave wall.
  const bodyRows=g.opaqueRows;
  if(g.bodyOnly)g.opaqueRows=null;
  if(held)held.part.paint(g,held.p,time);
  if(held&&equipment==='carbine'&&recoil>.4){
    const p=held.p,m=p(24,0);
    ellipse(g,m.x,m.y,23,19,0xffa65e,false,recoil*.2);
    poly(g,0xffd697,[p(22,-1),p(27,-4),p(26,-1),p(34,0),p(25,2),p(23,4)],false,recoil);
  }
  g.opaqueRows=bodyRows;
  arm(near,held?grips[near===-1?0:1]:null);
  helmet(g,facing,bob,leanX,leanY);
  if(rear)backpack(g,packX,-25-bob+leanY);
  if(gear?.suit){
    const plate=rear?packX:facing.x*4+leanX,py=-22-bob+leanY;
    poly(g,gear.suit>=2?0xa9a396:0x9a8f84,[xy(plate-3,py-5),xy(plate+4,py-5),xy(plate+5,py+3),xy(plate-4,py+3)],true);
    line(g,0xd1c1a6,1.6,xy(plate-3,py-4),xy(plate+3,py-4));
  }
  if(gear?.cutter&&held&&equipment==='drill'){const tip=held.p(22,0);g.fillStyle(gear.cutter>=2?0xddabf1:0x9ce1d2).fillRect(tip.x-2,tip.y-2,4,4);}
  const light=rear?xy(packX,-22-bob+leanY):xy(facing.x*4+leanX,-23-bob+leanY);
  ellipse(g,light.x,light.y,6,4,C.teal,false,.14+.08*(1+Math.sin(time/380)));
  g.fillStyle(C.teal,.9).fillRect(light.x-1,light.y-1,2,2);
  if(held&&equipment==='drill'&&mining>.17&&mining<.9){
    const tip=held.p(28,0);
    if(g.bodyOnly)g.opaqueRows=null;
    chips(g,tip,Math.floor(time/45));
    g.opaqueRows=bodyRows;
    ellipse(g,tip.x,tip.y+2,10,4,0xc1947b,false,.2);
  }
}
function creature(g,hit,{time=0,direction={x:-1,y:0},moving=true,attack=0,walkPhase,gait,dash=0,brace=0,impact}={}) {
  const dlen=Math.hypot(direction.x,direction.y)||1;
  const a=xy(direction.x/dlen,direction.y/dlen), n=xy(-a.y,a.x);
  const p=(u,v,z=0)=>{
    const body=Math.max(0,Math.min(1,z/8));
    const forward=u*(1+.12*dash*body)+body*(3.3*dash-2.8*brace);
    const height=z-body*(2.5*dash+2*brace);
    return xy(a.x*forward+n.x*v*.72,a.y*forward+n.y*v*.72-height);
  };
  const walk=walkPhase??time/52, strideGain=gait??(moving?1:0),lunge=Math.sin(Math.max(0,attack)*Math.PI)*2.5+dash*2.7;
  // Keep the carapace steady in a fast attack; only limbs articulate.
  const cavePose=walkPhase!==undefined,stability=cavePose?1-.90*Math.max(dash,brace,attack):1;
  const bob=Math.abs(Math.sin(walk))*(cavePose?.8:1.35)*strideGain*stability+Math.sin(time/280)*.45*(1-strideGain);
  const tint=(a,b,t)=>(Math.round(((a>>16)&255)*(1-t)+((b>>16)&255)*t)<<16)|
    (Math.round(((a>>8)&255)*(1-t)+((b>>8)&255)*t)<<8)|Math.round((a&255)*(1-t)+(b&255)*t);
  const damage=impact??(hit?1:0);
  const tone=(color,strength=.65)=>creatureHitTint(color,damage,strength);
  const shell=tone(0x83636c);
  const edge=tone(0xb08a82);
  const belly=tone(0x4a3547),ink=tone(0x302331,.28);
  ellipse(g,3,2,34,13,C.shadow,false,.55);
  // A low ambush runner: compact, six fine legs and interlocking carapace.
  const legs=[];
  for(const v of [-1,1]) for(let i=0;i<3;i++){
    const u=-7+i*7,phase=walk+i*Math.PI+(v===1?Math.PI:0);
    const stride=Math.cos(phase)*(4+3.4*dash)*strideGain*(1-.8*brace),
      lift=Math.max(0,Math.sin(phase))*(3+1.6*dash)*strideGain*(1-.9*brace);
    const joint=p(u+(i-1)*3+stride*.4,v*(9+(i===1?1:0)),6+bob+lift*.5);
    const foot=p(u+stride+(i-1)*(6+2.2*dash)-2*dash,v*(12+(i===1?2:0)+1.4*brace),lift);
    legs.push({hip:p(u+1,v*3.5,9+bob),joint,foot,far:n.y*v<0});
  }
  function leg({hip,joint,foot}){
    path(g,ink,4.2,[hip,joint,foot]);
    line(g,tone(0x6f505f),2.7,hip,joint);
    line(g,tone(0xa27b78),1.8,joint,foot);
    const claw=xy(foot.x+a.x*2.7,foot.y+a.y*2.7);
    line(g,ink,2.3,foot,claw);
  }
  legs.filter(l=>l.far).forEach(leg);
  const z=8+bob;
  for(let i=0;i<3;i++){
    const u=-11+i*7,r=i===0?5.3:6.5;
    const ridge=p(u+2,0,z+5);
    const shape=[p(u-5,0,z+2),p(u-2,-r,z+2),p(u+5,-r*.8,z),p(u+7,0,z-2),p(u+4,r,z),p(u-3,r*.8,z)];
    poly(g,belly,shape,true);
    poly(g,shell,[shape[0],shape[1],shape[2],ridge,shape[4],shape[5]]);
    poly(g,tone(0x634656),[ridge,shape[2],shape[3],shape[4]]);
    path(g,edge,1.2,[shape[1],ridge,shape[5]]);
    const node=p(u+1,0,z+4);
    const pulse=.44+.24*Math.sin(time/190+i*1.7);
    ellipse(g,node.x,node.y,5,3,tone(tint(0x90d6bb,0xffa06e,cavePose?attack:Number(attack>0))),false,pulse);
    g.fillStyle(tone(tint(0xb9f0c4,0xffcb8c,cavePose?attack:Number(attack>0))),.85).fillRect(node.x,node.y,1.6,1.6);
  }
  legs.filter(l=>!l.far).forEach(leg);
  const h=8+lunge;
  const head=[p(h-3,-4.8,z+2),p(h+3,-5,z+2),p(h+8,-2.5,z-1),p(h+8,2.5,z-1),p(h+3,5,z+2),p(h-3,4.8,z+2)];
  poly(g,belly,head,true);
  poly(g,shell,[head[0],head[1],p(h+6,0,z+3),head[4],head[5]]);
  line(g,edge,1.2,head[0],head[1]);
  for(const v of [-1,1]){
    const eye=p(h+4,v*3.8,z+1);
    if(n.y*v>=-.25){
      ellipse(g,eye.x,eye.y,5,3,0xff784d,false,.24);
      ellipse(g,eye.x,eye.y,2.7,1.8,tone(tint(0xf0ba80,0xffe6ad,cavePose?attack:Number(attack>0))));
    }
    const jaw=[p(h+6,v*2.4,z-1),p(h+9,v*(3+attack*1.6),z-3),p(h+11,v*1.2,z-4)];
    path(g,ink,2.9,jaw);path(g,edge,1.2,jaw);
  }
}
export function placeActor(view,foot,facing,hit=false,options={}) {
  if(!Number.isFinite(foot?.x)||!Number.isFinite(foot?.y))return;
  const human=facing!=null||Object.hasOwn(options,"equipment");
  const visual=human?explorerVisualState(view,facing,options):null;
  view.setPosition(foot.x,foot.y).setDepth(10000+foot.y+.01).clear();
  const brush=new PixelBrush(view,PIXEL_SIZE,human?PLAYER_SCALE:1);
  if(human){brush.opaqueRows=new Map();brush.bodyOnly=options.occlusion;}
  if(visual){
    explorer(brush,visual.direction,visual.options);
  }
  else if(!drawSpecialCaveCreature(brush,hit,options))creature(brush,hit,options);
  if(brush.opaqueRows)view.occlusionSpans=brush.actorSilhouette();
}
