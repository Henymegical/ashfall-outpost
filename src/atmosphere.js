import {transitionAtmosphere} from './transition-atmosphere.js';
import {graphicsSettings} from './graphics-settings.js';
import {terrainLightEllipse} from './lighting-profiles.js';
import {fogPreference} from './fog-settings.js';
import {stemContactShadow} from './contact-shadow.js';
import { randomSource } from './world.js';
import { project, basis, cameraSettings } from './projection.js';
import {CAVE_ENTRY,projectSurface,terrainHeight,activeTerrain} from '../shared/simulation/terrain.js';
import {terrainMaterialColor} from './terrain-visual.js';
import { PixelBrush } from './pixel-brush.js';
import { AtmosphereCameraMotion, atmosphereTransform, wrapPhase } from './atmosphere-motion.js';
import {placeMistBanks,nearbyMistBanks,splitMistBank,mistBankAt,mistBankQuad,caveFogPolygons,caveMistVisible} from './fog-world.js';

// A single reusable radial texture per color, no per-frame re-painting.
export function lightPool(scene,x,y,w,h,color,alpha=.72,depth=-1.9,profile='legacy'){
  const hex='#'+color.toString(16).padStart(6,'0');
  const key='ashfall-pool-'+hex.slice(1)+(profile==='legacy'?'':'-'+profile);
  if(!scene.textures.exists(key)){
    const tex=scene.textures.createCanvas(key,64,64),ctx=tex.context;
    const radial=ctx.createRadialGradient(32,32,1,32,32,31);
    const stops=profile==='source'?[[0,'e8'],[.16,'bc'],[.36,'62'],[.64,'19'],[1,'00']]
      :profile==='field'?[[0,'ad'],[.12,'91'],[.30,'60'],[.50,'31'],[.74,'0b'],[1,'00']]
      :[[0,'bd'],[.13,'a1'],[.32,'61'],[.58,'29'],[.81,'09'],[1,'00']];
    for(const [offset,a] of stops)radial.addColorStop(offset,hex+a);
    ctx.fillStyle=radial;ctx.fillRect(0,0,64,64);tex.refresh();tex.setFilter(0);
  }
  const view=scene.add.image(x,y,key).setDisplaySize(w,h).setDepth(depth).setAlpha(alpha);
  if(profile!=='legacy')view.setBlendMode(1); // additive, not a colored opaque film
  // Even the original facility entrance pools obey the global light toggle.
  view.lightActive=true;
  const visibility=enabled=>{
    const visible=view.lightActive&&enabled,changed=view.visible!==visible;
    if(changed)view.setVisible(visible);
    if(changed&&visible)view.lightRefresh?.();
  };
  view.setLightActive=active=>{view.lightActive=Boolean(active);visibility(graphicsSettings.enabled('lights'));return view;};
  const stop=graphicsSettings.subscribe(state=>visibility(state.lights));view.once('destroy',stop);
  return view;
}

// Project a circular pool onto the local tangent plane. The eigenvectors
// of J J^T give the ellipse axes even on a cross-slope.
export function fitTerrainLight(pool,x,y,width,depth,height,angle=0){
  if(pool.lightYaw===cameraSettings.yaw&&pool.lightX===x&&pool.lightY===y&&pool.lightW===width&&pool.lightH===depth&&pool.lightAngle===angle&&pool.lightHeight===height)return;
  const r=Math.max(8,Math.min(width,depth)*.27);
  if(pool.lightX!==x||pool.lightY!==y||pool.lightW!==width||pool.lightH!==depth||pool.lightHeight!==height){
    pool.lightGx=(height(x+r,y)-height(x-r,y))/(2*r);pool.lightGy=(height(x,y+r)-height(x,y-r))/(2*r);
  }
  pool.lightYaw=cameraSettings.yaw;pool.lightX=x;pool.lightY=y;pool.lightW=width;pool.lightH=depth;pool.lightAngle=angle;pool.lightHeight=height;
  const {c,s,tilt}=basis(),ellipse=terrainLightEllipse(c,s,tilt,pool.lightGx,pool.lightGy,width,depth,angle);
  pool.setDisplaySize(ellipse.width,ellipse.height).setRotation(ellipse.rotation);
}
export function fitGroundLight(pool,x,y,diameter,height){fitTerrainLight(pool,x,y,diameter,diameter,height);}
// Periodic, smooth value noise: the texture repeats without seams or visible blobs.
// Generated once per environment/depth; sampling is continuous through zoom.
function fogTexture(scene,variant){
  const key='ashfall-fog-v7-'+variant;
  if(scene.textures.exists(key))return key;
  const w=512,h=256,tex=scene.textures.createCanvas(key,w,h),ctx=tex.context;
  const random=randomSource(10392+variant*971);
  const fields=[[4,7],[6,14],[13,26],[28,49],[5,7],[9,11]].map(([cols,rows])=>({
    cols,rows,values:Float32Array.from({length:cols*rows},()=>random()),
  }));
  function sample(field,u,v){
    const {cols,rows,values}=field;
    const x=u*cols,y=v*rows,ix=Math.floor(x),iy=Math.floor(y);
    let fx=x-ix,fy=y-iy;fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);
    const at=(a,b)=>values[wrapPhase(b,rows)*cols+wrapPhase(a,cols)];
    const top=at(ix,iy)+(at(ix+1,iy)-at(ix,iy))*fx;
    const bottom=at(ix,iy+1)+(at(ix+1,iy+1)-at(ix,iy+1))*fx;
    return top+(bottom-top)*fy;
  }
  const ramp=(x,lo,hi)=>{const t=Math.max(0,Math.min(1,(x-lo)/(hi-lo)));return t*t*(3-2*t);};
  const pixels=ctx.createImageData(w,h);
  const colors=[[132,117,131],[146,133,144],[168,150,151]];
  const color=colors[variant];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=x/w,v=y/h;
    // Domain warp makes coherent, curled horizontal streams with frayed edges.
    // The fields are periodic, so wind never reveals an image boundary.
    const a=u+(sample(fields[4],u,v)-.5)*.11;
    const b=v+(sample(fields[5],u,v)-.5)*.23;
    const broad=sample(fields[0],a,b);
    const ribbons=sample(fields[1],a,b);
    const folds=sample(fields[2],a,b);
    const fine=sample(fields[3],a,b);
    const density=.47*broad+.33*ribbons+.15*folds+.05*fine;
    const cloud=ramp(density,.34,.72)*(.65+.35*ramp(broad,.28,.7));
    const wisps=ramp(ribbons,.53,.9)*ramp(broad,.35,.72)*.20;
    const grain=.92+.08*sample(fields[3],u*2,v*2);
    const alpha=Math.min(1,(cloud+wisps)*grain);
    const i=(y*w+x)*4;
    pixels.data[i]=color[0];pixels.data[i+1]=color[1];pixels.data[i+2]=color[2];
    pixels.data[i+3]=Math.round(alpha*(variant===0?86:variant===1?96:74));
  }
  ctx.putImageData(pixels,0,0);tex.refresh();tex.setFilter(0);
  return key;
}
// Cache three soft, irregular ribbons per environment. No shaders, no
// texture rebuilding, no flat rectangles when a local bank approaches.
export function fogBankTexture(scene,underground,variant){
  const key='ashfall-wisp-v5-'+(underground?'cave':'surface')+'-'+variant;
  if(scene.textures.exists(key))return key;
  const w=192,h=96,texture=scene.textures.createCanvas(key,w,h),ctx=texture.context,pixels=ctx.createImageData(w,h);
  const random=randomSource((underground?122731:482731)+variant*997);
  const fields=[[6,4],[12,7],[25,14]].map(([cols,rows])=>({cols,rows,data:Float32Array.from({length:cols*rows},()=>random())}));
  const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
  function sample(field,u,v){
    const x=(field.cols-1)*Math.max(0,Math.min(1,u)),y=(field.rows-1)*Math.max(0,Math.min(1,v));
    const i=Math.min(field.cols-2,Math.floor(x)),j=Math.min(field.rows-2,Math.floor(y)),k=i+j*field.cols,s=smooth(x-i),t=smooth(y-j);
    const d=field.data,c=field.cols;return (d[k]*(1-s)+d[k+1]*s)*(1-t)+(d[k+c]*(1-s)+d[k+c+1]*s)*t;
  }
  const lobes=Array.from({length:7},(_,i)=>({x:-.66+i*.22+(random()-.5)*.31,y:(random()-.5)*.96,rx:.25+random()*.34,ry:.25+random()*.37}));
  const color=underground?[121,142,146]:[141,151,160];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=(x+.5)/w,v=(y+.5)/h,a=u*2-1,b=v*2-1;
    const coarse=sample(fields[0],u,v),detail=sample(fields[1],u,v),fine=sample(fields[2],u,v);
    const warp=b+(coarse-.5)*.40+Math.sin(a*4+variant)*.13;
    let body=0;
    for(const l of lobes){const xx=(a-l.x)/l.rx,yy=(warp-l.y)/l.ry;body=Math.max(body,Math.exp(-xx*xx-yy*yy));}
    const interior=smooth((body-.055)/.72),edge=smooth((.94-Math.abs(a))*4)*smooth((.94-Math.abs(b))*4);
    const density=interior*edge*smooth((coarse*.45+detail*.44+fine*.11-.14)/.68);
    const i=(y*w+x)*4;
    pixels.data[i]=color[0];pixels.data[i+1]=color[1];pixels.data[i+2]=color[2];pixels.data[i+3]=Math.round(density*(underground?99:132));
  }
  ctx.putImageData(pixels,0,0);texture.refresh();texture.setFilter(0);return key;
}

// Render the analytic ellipsoid footprint as two batched triangles. It
// retains vertical and lateral thickness even at grazing camera angles.
export function worldMistView(view){
  const vertices=[[0,1,3],[0,3,2]];
  const screen=(src,camera,quad)=>{
    const m=camera.matrix,x=src.x-camera.scrollX,y=src.y-camera.scrollY;
    return quad?.map(p=>({x:m.getX(x+p.x,y+p.y),y:m.getY(x+p.x,y+p.y),u:p.u,v:p.v,z:p.z}));
  };
  const sheets=src=>[[src.mistQuad,1]];
  view.renderWebGL=(renderer,src,camera)=>{
    if(src.alpha<=0)return;
    const pipe=renderer.pipelines.set(src.pipeline,src);let unit=pipe.setGameObject(src);
    for(const [quad,weight] of sheets(src)){
      const points=screen(src,camera,quad);if(!points)continue;
      const tint=(((Math.min(1,src.alpha*weight*(camera.alpha??1))*255|0)<<24)|0xffffff)>>>0;
      if(pipe.shouldFlush(6)){pipe.flush();unit=pipe.setGameObject(src);}
      for(const face of vertices)for(const i of face){const p=points[i];pipe.batchVert(p.x,p.y,p.u,p.v,unit,src.mistDepthFlag?.(p)??0,tint);}
    }
    camera.addToRenderList?.(src);
  };
  view.renderCanvas=(renderer,src,camera)=>{
    if(src.alpha<=0)return;
    const ctx=renderer.currentContext,source=src.texture.getSourceImage();
    for(const [quad,weight] of sheets(src)){
      const points=screen(src,camera,quad);if(!points)continue;
      const [a,b,c]=points;
      ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=src.alpha*weight*(camera.alpha??1);
      ctx.transform((b.x-a.x)/source.width,(b.y-a.y)/source.width,(c.x-a.x)/source.height,(c.y-a.y)/source.height,a.x,a.y);
      ctx.drawImage(source,0,0);ctx.restore();
    }
    camera.addToRenderList?.(src);
  };
}
function worldMist(scene,cave){
  if(!cave&&!scene.surfaceRelief)return {banks:[],group:null,project};
  const relief=cave?scene.layout.relief:null,elevation=relief?.height??terrainHeight,projector=relief?.project??projectSurface;
  const opts={width:relief?.width??activeTerrain.width,height:relief?.heightUnits??activeTerrain.height,elevation,
    open:cave?scene.layout.open:undefined,seed:Number(activeTerrain.seed??392)+(cave?scene.layout?.sector??1:0)*7919,underground:cave};
  const streamed=!cave&&opts.width>5120,group=scene.add.container(0,0).setDepth(-1.73).setName('world-fog-banks'),banks=[];
  const attach=bank=>{
    const view=scene.add.image(0,0,fogBankTexture(scene,cave,bank.variant)).setName('world-fog-bank');
    view.setDisplaySize(bank.width,bank.height);worldMistView(view);
    if(!bank.airborne)group.add(view);else view.setDepth(10000);
    return {...bank,view};
  };
  if(!streamed)for(const descriptor of placeMistBanks(opts))for(const bank of splitMistBank(descriptor,opts.open))banks.push(attach(bank));
  let lastCell='',lastRadius=0;
  const update=streamed?(position,w,h,zoom)=>{
    if(!position)return;
    const r=Math.hypot(w/2,h/2)/Math.max(.65,zoom)+820,cell=Math.floor(position.x/256)+':'+Math.floor(position.y/256);
    if(cell===lastCell&&Math.abs(lastRadius-r)<120)return;lastCell=cell;lastRadius=r;
    const desired=nearbyMistBanks({...opts,position,radius:r,max:56}).flatMap(b=>splitMistBank(b).map((w,n)=>({...w,id:b.id+':'+n})));
    const ids=new Set(desired.map(b=>b.id));
    for(let i=banks.length-1;i>=0;i--)if(!ids.has(banks[i].id)){banks[i].view.destroy();banks.splice(i,1);}
    const existing=new Set(banks.map(b=>b.id));
    for(const b of desired)if(!existing.has(b.id))banks.push(attach(b));
  }:null;
  if(update){const camera=scene.cameras.main;update(scene.motion?.position??scene.position,camera.width,camera.height,camera.zoom);}
  group.mistBanks=banks;return {banks,group,project:projector,update,visibleAt:cave?(bank,p)=>caveMistVisible(scene.layout,bank,p):()=>true};
}
export function driftingDust(scene, underground) {
  const random=randomSource(underground?618:392),camera=scene.cameras.main;
  const cave=Boolean(underground&&(scene.zone==='cave'||scene.zone==='passage'||scene.sys.settings.key==='Cave'||scene.sys.settings.key==='Passage')&&scene.layout?.grid&&scene.layout.relief);
  const mist=worldMist(scene,cave);
  const layers=[
    {name:'ash-fog-ground',depth:-1.72,alpha:underground?.078:.095,scale:[3.3,1.9],parallax:.88,zoomPower:1,vx:.016,vy:.004},
    {name:'ash-fog-air',depth:18989,alpha:underground?.062:.078,scale:[4.2,2.7],parallax:.61,zoomPower:.65,vx:.024,vy:.005},
  ].map((p,i)=>({...p,view:scene.add.tileSprite(0,0,camera.width,camera.height,fogTexture(scene,i))
    .setOrigin(0).setName(p.name).setScrollFactor(0).setDepth(p.depth).setAlpha(p.alpha)}));
  const fogState={enabled:true,updates:0,banks:mist.banks,layers};scene.fogState=fogState;
  let refreshMask=null;
  const unsubscribeFog=fogPreference.subscribe(enabled=>{
    fogState.enabled=enabled;for(const {view} of layers)view.setVisible(enabled);
    mist.group?.setVisible(enabled);
    if(!enabled)for(const bank of mist.banks)bank.view.setVisible(false);else refreshMask?.();
  });
  const ink=scene.add.graphics().setName('ash-motes').setScrollFactor(0).setDepth(19000);
  // In the cave, there is no air outside the represented interior. Keep the
  // moving mist in the walkable silhouette rather than washing the black void.
  let mistMask=null,maskShape=null;
  if(underground&&(scene.zone==='cave'||scene.zone==='passage'||scene.sys.settings.key==='Cave'||scene.sys.settings.key==='Passage')&&scene.layout?.grid){
    maskShape=scene.make.graphics({add:false});
    ink.orbitAnchor=()=>{
    if(!fogState.enabled&&!graphicsSettings.enabled('particles'))return;
    maskShape.clear().fillStyle(0xffffff);
    for(const {points} of caveFogPolygons(scene.layout,scene.layout.relief?.project??project)){
      maskShape.fillPoints(points,true);
    }
    };
    ink.orbitAnchor();
    mistMask=maskShape.createGeometryMask();
    for(const {view} of layers)view.setMask(mistMask);
    mist.group?.setMask(mistMask);
    // Airborne wisps retain their world depth but cannot reveal rock behind walls.
    for(const bank of mist.banks)if(bank.airborne)bank.view.setMask(mistMask);
    ink.setMask(mistMask);
  }
  refreshMask=()=>ink.orbitAnchor?.();fogState.refreshMask=refreshMask;
  let particlesVisible=graphicsSettings.enabled('particles');
  const unsubscribeParticles=graphicsSettings.subscribe(state=>{const changed=particlesVisible!==state.particles;particlesVisible=state.particles;ink.setVisible(particlesVisible);if(changed&&particlesVisible)refreshMask();});
  const motes=Array.from({length:underground?16:68},()=>[random(),random(),random()]);
  const moteLayer={parallax:.91,zoomPower:.8,vx:underground?.008:.017,vy:underground?-.002:.003,scale:[1,1]};
  const color=underground?0x99b9b1:0xd9b7ac;
  const periodX=920,periodY=620;
  let width=0,height=0,elapsed=0;
  const motion=camera.worldMistMotion??=new AtmosphereCameraMotion();

  // Phaser updates camera follow just before rendering; use that exact centre,
  // not last frame's scroll or the player's unsmoothed position.
  const render=()=>{
    if(scene.journey?.view&&scene.journey.base===scene)return;
    if(!ink.scene||(!fogState.enabled&&!graphicsSettings.enabled('particles')))return;
    const w=camera.width,h=camera.height,zoom=camera.zoom,z=1/zoom;
    const offset=(scene.journey?.frame??scene.worldFrame)?.offset;
    const pos=scene.motion?.position??scene.position,shift=offset&&project(offset.x,offset.y);
    const {x:cx,y:cy}=motion.sample(camera.midPoint.x+(shift?.x??0),camera.midPoint.y+(shift?.y??0)-(offset?.z??0),
      scene.viewAngle??cameraSettings.yaw,offset&&pos?{x:pos.x+offset.x,y:pos.y+offset.y}:pos,
      (scene.surfaceCamera?.elevation??0)+(offset?.z??0));
    const left=w*camera.originX*(1-z),top=h*camera.originY*(1-z);
    if(w!==width||h!==height){
      for(const {view} of layers)view.setSize(w,h);
      width=w;height=h;
    }
    const gust=underground?0:Math.pow(Math.max(0,Math.sin(elapsed*.000052-1.6)),8);
    if(fogState.enabled){fogState.updates++;mist.update?.(scene.motion?.position??scene.position,w,h,zoom);
    // Positions live in map coordinates. Project the same drifting banks at
    // every camera angle, then cull them before any visible alpha/size work.
    for(const bank of mist.banks){
      const t=mistBankAt(bank,elapsed),p=mist.project(t.x,t.y),view=bank.view;
      const groundY=p.y;
      p.y-=bank.lift+t.rise;
      bank.worldX=t.x;bank.worldY=t.y;bank.worldZ=bank.lift+t.rise;
      const visible=(mist.visibleAt?.(bank,t)??true)&&Math.abs(p.x-camera.midPoint.x)<w/(2*zoom)+bank.width&&Math.abs(p.y-camera.midPoint.y)<h/(2*zoom)+bank.height;
      view.setVisible(visible);
      if(!visible)continue;
      const yaw=scene.viewAngle??cameraSettings.yaw;
      view.setPosition(p.x,p.y);view.mistQuad=mistBankQuad(bank,yaw,t.breath);
      if(bank.airborne){
        const depth=10000+groundY+.04;
        if(view.depth!==depth)view.setDepth(depth);
      }
      view.setAlpha(t.alpha*(bank.airborne?.89:.82)*(1+gust*.10));
    }
    // Keep the density field and wind phase. Cool it as the roof closes.
    const atmosphere=transitionAtmosphere(underground?scene.layout:null,pos),cover=atmosphere.cover,tint=atmosphere.fog;
    for(const layer of layers){
      const {view}=layer;
      if(layer.tint!==tint){view.setTint(tint);layer.tint=tint;}
      const t=atmosphereTransform(cx,cy,w,h,zoom,elapsed,layer);
      view.setPosition(left,top).setScale(z).setTileScale(t.scaleX,t.scaleY);
      view.tilePositionX=wrapPhase(t.phaseX+2.6*Math.sin(elapsed*.00032+layer.parallax*7),512);
      view.tilePositionY=wrapPhase(t.phaseY+2.1*Math.sin(elapsed*.00048+layer.parallax*11),256);
      view.setAlpha((layer.alpha+(underground?(1-cover)*.016:0))*(.92+gust*.29+.08*Math.sin(elapsed*.00047+layer.parallax*9)));
    }
    }
    if(!graphicsSettings.enabled('particles'))return;
    ink.setPosition(left,top).setScale(z).clear();
    const t=atmosphereTransform(cx,cy,w,h,zoom,elapsed,moteLayer);
    const pw=periodX*t.k,ph=periodY*t.k;
    // Repeat in world space rather than re-seeding around the viewport.
    // Zoom, resize and camera moves reveal existing motes, not new particles.
    let index=0;
    for(const [u,v,s] of motes){
      const airborne=index++>=21;
      if(airborne&&gust<.01)continue;
      const wx=u*periodX+elapsed*s*(airborne?.097:.0025);
      const wy=v*periodY+2.5*Math.sin(elapsed*.0008+s*10);
      const x=wrapPhase((wx-t.x)*t.k+w/2,pw);
      const y=wrapPhase((wy-t.y)*t.k+h/2,ph);
      const shimmer=.75+.25*Math.sin(elapsed*.0014+s*24);
      const size=Math.max(.75,Math.min(2.4,(s>.82?1.7:1)*t.k));
      ink.fillStyle(color,(.07+s*.13)*shimmer*(airborne?gust:1));
      for(let xx=x-pw;xx<w+3;xx+=pw)for(let yy=y-ph;yy<h+3;yy+=ph){
        if(xx>=-3&&yy>=-3)ink.fillRect(xx,yy,size*(airborne?2.8:1),size*.8);
      }
    }
  };
  camera.on('prerender',render);
  ink.once('destroy',()=>{unsubscribeFog();unsubscribeParticles();camera.off('prerender',render);if(mist.group?.scene)mist.group.clearMask();for(const bank of mist.banks)if(bank.view?.scene)bank.view.clearMask();mistMask?.destroy();maskShape?.destroy();});
  return time=>{
    camera.worldMistStart??=time;
    elapsed=time-camera.worldMistStart;
  };
}
export function surveyCamp(scene) {
  const ground=scene.add.graphics().setDepth(-2.8).setName('survey-trace');
  const random=randomSource(819),trace=new PixelBrush(ground),specks=[];
  // World/material samples never change with camera yaw. Preserve the seed
  // sequence and art, but only reproject these precomputed flecks on a turn.
  for(let i=0;i<320;i++){
    const t=random(),spread=(random()-.5)*(28+24*random());
    const x=1110+(CAVE_ENTRY.x-1110)*t+spread,y=1000+(CAVE_ENTRY.y-1000)*t+(random()-.5)*27;
    specks.push({x,y,z:terrainHeight(x,y),color:terrainMaterialColor(x,y,i%4?8:-6),w:1.6+random()*4});
  }
  ground.orbitAnchor=()=>{
    ground.clear();const {c,s,tilt}=basis();
    for(const a of specks)trace.fillStyle(a.color,.48).fillRect(a.x*c-a.y*s,(a.x*s+a.y*c)*tilt-a.z,a.w,1.6);
  };
  ground.orbitAnchor();
  // Shelf-fungi are screen-facing decorations. Each colony is painted once
  // in local coordinates; only its true ground contact moves on orbit.
  for(let i=0;i<27;i++){
    const t=random(),side=i%2?1:-1;
    const wx=1100+(CAVE_ENTRY.x-1100)*t-side*(44+random()*16),wy=990+(CAVE_ENTRY.y-990)*t+side*(42+random()*44),z=terrainHeight(wx,wy);
    const family=i%3,cap=[0x8c6878,0x6d867d,0x9a775e][family];
    const edge=[0xb48b92,0xa0b7a0,0xc0a086][family];
    const stems=[],count=2+Math.floor(random()*4);
    for(let n=0;n<count;n++){
      const angle=random()*Math.PI*2,r=3+random()*10;
      stems.push({x:Math.cos(angle)*r,y:Math.sin(angle)*r*.45,h:5+random()*12,w:4+random()*7,lean:(random()-.5)*8});
    }
    stems.sort((a,b)=>a.y-b.y);
    const view=scene.add.graphics().setDepth(-2.8).setName('survey-mushroom-colony'),flora=new PixelBrush(view);
    for(const {x,y,w} of stems)for(const sh of stemContactShadow(x,y,w))
      flora.fillStyle(0x1e1b28,sh.alpha).fillEllipse(sh.x,sh.y,sh.w,sh.h);
    for(const {x,y,h,w,lean} of stems){
      const tx=x+lean,ty=y-h;
      flora.lineStyle(3.2,0x282630).lineBetween(x,y,tx,ty+1);
      flora.lineStyle(1.6,0x6c646d).lineBetween(x-1,y-1,tx-1,ty+1);
      flora.fillStyle(0x2d2935).fillPoints([{x:tx-w*.62,y:ty},{x:tx-w*.30,y:ty-4},{x:tx+w*.26,y:ty-5},{x:tx+w*.68,y:ty},{x:tx+w*.45,y:ty+3},{x:tx-w*.37,y:ty+3}],true);
      flora.fillStyle(cap).fillPoints([{x:tx-w*.56,y:ty},{x:tx-w*.27,y:ty-3},{x:tx+w*.25,y:ty-4},{x:tx+w*.57,y:ty},{x:tx+w*.12,y:ty+1}],true);
      flora.lineStyle(1.6,edge,.60).lineBetween(tx-w*.23,ty-3,tx+w*.14,ty-3);
      if(family===1)flora.fillStyle(0x444b49).fillRect(tx+1,ty-1,1.6,1.6);
      flora.lineStyle(1.6,0x49404c,.7).lineBetween(x,y,x+Math.sign(lean||1)*4,y+1);
    }
    view.orbitAnchor=()=>{const p=project(wx,wy);view.setPosition(p.x,p.y-z);};
    view.orbitAnchor();
  }
}
