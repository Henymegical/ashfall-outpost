import {createVolumeFaunaVisibility,volumeFaunaArtAnchor} from './volume-fauna-visibility.js';
import {createVolumeCombatOcclusion} from './volume-combat-occlusion.js';
import {volumeStarTint,starTintHex} from './volume-star-visual.js';
import {createVolumeFaunaPoseView} from './volume-fauna-pose.js';
import {applyVolumeImageFog} from './volume-fog-pipeline.js';
import {bindVolumeSurfaceDepthGraphics} from './volume-depth-graphics.js';
import {volumeSurfaceSupportNormal,volumeCameraActorVisible,volumeFaunaVisualSupport,bindVolumeSurfaceDepthSprite} from './volume-surface-depth.js';
import {volumeFogAt,applyVolumeGraphicsFog} from './volume-distance-fog.js';
import {volumeDistanceFade,volumeEaseVisibility,volumeHorizonFade,volumeSurfaceFade,volumeExteriorFade} from './volume-nature-stream.js';
import {volumeVisualProjectile,sampleVolumeProjectile} from './volume-projectile-motion.js';
import {volumeRenderDepth} from './volume-occlusion.js';
import {projectPlanetPoint,planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {vsub,vadd,vscale,vnorm,vlength,vdot,volumeDepth,sampleVolumeDensity} from '../shared/simulation/planet-volume.js';
import {lineClearVolume} from '../shared/simulation/volume-combat.js';
import {wardenResonanceBand,wardenResonanceContains} from '../shared/simulation/volume-warden-resonance.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {CAVE_CREATURES} from '../shared/simulation/cave-creatures.js';
import {prismSporeTell} from '../shared/simulation/volume-prism-spore.js';
import {previewCaveLockedCharge,caveLockedChargeTravel} from '../shared/simulation/volume-cave-charge.js';
import {surfaceProfile} from '../shared/simulation/surface-ecology.js';
import {renderSurfaceCreature} from './surface-ecology-visual.js';
import {placeActor} from './primitives.js';

const clamp=(v,l=0,h=1)=>Math.max(l,Math.min(h,v));
export function attachVolumeCombatVisual(scene,state){
 const enemyViews=new Map(),fx=scene.add.graphics().setDepth(18520),world=state.world,actor=state.actor,overlaySight=createVolumeCombatOcclusion(world),faunaSight=createVolumeFaunaVisibility(world);
 let latest={},shots={},serverClock=0,lastAt=0;const projectileMotion=new Map();state.turretVisuals=new Map();
 state.resetCombat=()=>{for(const v of enemyViews.values())v.destroy();enemyViews.clear();projectileMotion.clear();state.turretVisuals.clear();latest={};shots={};serverClock=0;lastAt=0;fx.clear();};
 state.syncCombat=s=>{
  latest=s.volumeEnemies??{};shots=s.volumeShots??{};const receivedAt=performance.now(),interval=serverClock?s.time-serverClock:50;serverClock=s.time;lastAt=receivedAt;
  for(const id of projectileMotion.keys())if(!shots[id])projectileMotion.delete(id);
  for(const [id,p] of Object.entries(shots)){
   if(p.source==='turret'&&p.ownerId&&!projectileMotion.has(id))state.turretVisuals.set(p.ownerId,{direction:p.direction,time:scene.time.now});
   projectileMotion.set(id,volumeVisualProjectile(projectileMotion.get(id),p,receivedAt,interval));
  }
  for(const id of state.turretVisuals.keys())if(!s.units?.[id])state.turretVisuals.delete(id);
  for(const [id,v] of enemyViews)if(!latest[id])v.retiredAt??=scene.time.now;
  for(const [id,e] of Object.entries(latest)){let v=enemyViews.get(id);if(!v){v=createVolumeFaunaPoseView(scene,e.kind);v.volumePosition=[...e.position];v.volumeWalkPhase=e.walkPhase??0;v.volumeVisibilityAlpha=0;v.setVisible(false);enemyViews.set(id,v);}v.volumeLast=e;delete v.retiredAt;}
 };
 const project=p=>projectPlanetPoint(state.camera,p);
 const screenDirection=(pos,d)=>{const a=project(pos),b=project(vadd(pos,vscale(d,25)));return a&&b?{x:b.x-a.x,y:b.y-a.y}:{x:1,y:0};};
 function cameraShowsActor(view,position,time){
  const c=state.camera,prior=view.volumeCameraUI;
  if(prior&&prior.revision===(state.worldEditRevision??0)&&time-prior.time<150&&Math.abs(c.yaw-prior.yaw)<.04&&Math.abs(c.pitch-prior.pitch)<.04&&vlength(vsub(prior.eye,c.eye))<8&&vlength(vsub(prior.position,position))<6)return prior.visible;
  const visible=volumeCameraActorVisible(world,c,position);
  view.volumeCameraUI={time,revision:state.worldEditRevision??0,yaw:c.yaw,pitch:c.pitch,eye:[...c.eye],position:[...position],visible};return visible;
 }
 // The crusher's broad mineral body commits to one movement. Draw the same
 // bounded physical path as authority, not a short cone while the creature
 // runs farther. Cache one prediction per windup/terrain revision; draw in
 // the existing warning layer, with the same cave visibility/rock checks.
 function drawCrusherTell(view,e,amount,profile){
  const revision=state.worldEditRevision??0,old=view.chargeTell;
  if(!old||old.windup!==e.windupStart||old.revision!==revision||vlength(vsub(old.origin,e.position))>4){view.chargeTell={windup:e.windupStart,revision,origin:[...e.position],preview:previewCaveLockedCharge(world,e.position,e.aim,profile)};}
  const preview=view.chargeTell.preview;view.chargeTell.drawn=0;if(!preview?.points?.length||preview.points.length<2)return false;
  const points=preview.points,edges=points.map((p,i)=>{const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)],d=vsub(b,a),frame=planetTangentBasis(p,vlength(d)>.1?d:e.aim);return [vadd(p,vscale(frame.right,preview.radius)),vadd(p,vscale(frame.right,-preview.radius))];});
  const line=(a,b,soft=false)=>{const valid=p=>{const lifted=vadd(p,vscale(vnorm(p),5));return sampleVolumeDensity(world,lifted)<0&&state.renderer.isSectionVisible(lifted,state.camera);};if(!valid(a)||!valid(b)||!valid(vscale(vadd(a,b),.5)))return;const aa=vadd(a,vscale(vnorm(a),5)),bb=vadd(b,vscale(vnorm(b),5));if(!overlaySight.segment(aa,bb))return;const p=project(a),q=project(b);if(!p||!q)return;fx.lineStyle(soft?2:4,0xd66d54,.18+.18*amount).lineBetween(p.x,p.y,q.x,q.y);fx.lineStyle(soft?1:1.75,0xffcb90,(soft?.25:.62)+.30*amount).lineBetween(p.x,p.y,q.x,q.y);view.chargeTell.drawn++;};
  for(let i=1;i<points.length;i++){for(let side=0;side<2;side++)line(edges[i-1][side],edges[i][side]);if(i%2===1)line(points[i-1],points[i],true);}
  line(edges[0][0],edges[0][1]);line(edges.at(-1)[0],edges.at(-1)[1]);
  return true;
 }
 function drawWardenTell(view,e,position,amount,profile){
  const band=wardenResonanceBand(profile,e.attackType),revision=state.worldEditRevision??0;
  if(!band)return false;
  const old=view.wardenTell;
  if(!old||old.windup!==e.windupStart||old.revision!==revision){
   const frame=planetTangentBasis(e.position,e.aim),origin=[...e.position],radii=band.min>0?[band.min,band.max]:[band.max],lines=[];
   const floor=(radius,angle)=>{
    const point=vadd(origin,vadd(vscale(frame.forward,Math.cos(angle)*radius),vscale(frame.right,Math.sin(angle)*radius))),up=vnorm(point),head=vadd(point,vscale(up,32));
    if(sampleVolumeDensity(world,head)>=0)return null;
    const hit=raycastVolume(world,head,vscale(up,-1),72);if(!hit)return null;
    const p=vadd(hit.point,vscale(up,3));
    // The boundary follows the real floor and never traverses an unrelated stratum.
    if(!wardenResonanceContains(origin,p,{...band,min:Math.max(0,band.min-3),max:band.max+3})||!lineClearVolume(world,vadd(origin,vscale(vnorm(origin),12)),vadd(p,vscale(up,9))))return null;
    return p;
   };
   for(const radius of radii)for(let i=0;i<24;i++){const a=floor(radius,i*2*Math.PI/24),b=floor(radius,(i+.72)*2*Math.PI/24);if(a&&b&&vlength(vsub(a,b))<38)lines.push([a,b,false]);}
   for(let i=0;i<12;i++){const angle=i*2*Math.PI/12,a=floor(Math.max(18,band.min+7),angle),b=floor(band.max-7,angle);if(a&&b&&vlength(vsub(a,b))<60)lines.push([a,b,true]);}
   view.wardenTell={windup:e.windupStart,revision,lines,band,drawn:0};
  }
  const tell=view.wardenTell,outer=e.attackType==='resonance-outer';tell.drawn=0;
  for(const [a,b,stripe] of tell.lines){
   if(!state.renderer.isSectionVisible(a,state.camera)||!state.renderer.isSectionVisible(b,state.camera)||!overlaySight.segment(a,b))continue;
   const p=project(a),q=project(b);if(!p||!q)continue;
   fx.lineStyle(stripe?3:4,outer?0xa35eab:0xd19a4f,(stripe?.10:.22)+.26*amount).lineBetween(p.x,p.y,q.x,q.y);
   fx.lineStyle(stripe?1:1.7,outer?0xe5a9e3:0xffdf8d,(stripe?.26:.55)+.38*amount).lineBetween(p.x,p.y,q.x,q.y);tell.drawn++;
  }
  return true;
 }
 function drawTell(view,e,position,clock){
  if(e.phase!=='windup'||clock>=e.windupUntil)return;
  const amount=clamp((clock-e.windupStart)/Math.max(1,e.windupUntil-e.windupStart)),frame=planetTangentBasis(position,e.aim),profile=e.cave?CAVE_CREATURES[e.kind]:surfaceProfile(e.kind);
  if(e.cave&&e.kind==='crusher'&&e.attackType==='charge'&&drawCrusherTell(view,e,amount,profile))return;
  if(e.cave&&e.kind==='warden'&&drawWardenTell(view,e,position,amount,profile))return;
  if(e.cave&&e.kind==='prism'&&e.attackType==='spore'){
   const revision=state.worldEditRevision??0,old=view.prismTell;
   if(!old||old.windup!==e.windupStart||old.revision!==revision)view.prismTell={windup:e.windupStart,revision,lobes:prismSporeTell(world,e.position,e.aim),drawn:0};
   const tell=view.prismTell;tell.drawn=0;
   for(const lobe of tell.lobes){if(lobe.distance<12)continue;const count=Math.ceil(lobe.distance/24);
    for(let i=0;i<count;i++){const a=vadd(lobe.origin,vscale(lobe.direction,lobe.distance*i/count)),b=vadd(lobe.origin,vscale(lobe.direction,lobe.distance*(i+.58)/count));if(!state.renderer.isSectionVisible(a,state.camera)||!state.renderer.isSectionVisible(b,state.camera)||!overlaySight.segment(a,b))continue;const p=project(a),q=project(b);if(!p||!q)continue;fx.lineStyle(3,0x9972c7,.23+.24*amount).lineBetween(p.x,p.y,q.x,q.y);fx.lineStyle(1.5,0xd3c2ff,.55+.35*amount).lineBetween(p.x,p.y,q.x,q.y);tell.drawn++;}
   }
   return;
  }
  const reach=e.attackType==='pulse'?(profile.pulseRadius??profile.reach+16):e.attackType==='charge'?(e.cave&&e.kind==='crusher'?caveLockedChargeTravel(profile):Math.min(110,profile.range??100)):e.attackType==='spore'?Math.min(160,profile.range??100):profile.reach+8;
  const full=e.attackType==='pulse'||e.kind==='bloom',half=full?Math.PI:profile.arc?Math.acos(profile.arc):.42,count=full?22:9;
  for(let i=0;i<count;i++){
   const a=-half+2*half*i/count,b=-half+2*half*(i+.58)/count;
   const point=angle=>vadd(position,vadd(vscale(frame.forward,Math.cos(angle)*reach),vscale(frame.right,Math.sin(angle)*reach)));
   const A=point(a),B=point(b);if(e.cave){const ap=vadd(A,vscale(vnorm(A),8)),bp=vadd(B,vscale(vnorm(B),8));if(sampleVolumeDensity(world,ap)>=0||sampleVolumeDensity(world,bp)>=0||!state.renderer.isSectionVisible(ap,state.camera)||!state.renderer.isSectionVisible(bp,state.camera)||!overlaySight.segment(ap,bp))continue;}const p=project(A),q=project(B);if(!p||!q)continue;
   fx.lineStyle(3,0xd66d54,.20+.26*amount).lineBetween(p.x,p.y,q.x,q.y);
   fx.lineStyle(1.5,0xffcb90,.55+.35*amount).lineBetween(p.x,p.y,q.x,q.y);
  }
 }
 state.drawCombat=(time,dt)=>{
  fx.clear();state.combatWarning=null;let warningDistance=Infinity;overlaySight.begin(state.camera,state.worldEditRevision??0,time);faunaSight.begin(state.camera,state.worldEditRevision??0,time);const clock=serverClock+Math.min(90,performance.now()-lastAt),actorDepth=state.frameDepth??volumeDepth(world,actor.position);let surfaceVisible=0,farVisible=0,transitioning=0,farFog=0,surfaceDepthActors=0,poseUploads=0,poseUploadBytes=0,poseUploadMs=0;
  const ordered=state.camera.interior?[...enemyViews].map(entry=>{const p=entry[1].volumePosition,x=p[0]-actor.position[0],y=p[1]-actor.position[1],z=p[2]-actor.position[2];return {entry,d:x*x+y*y+z*z};}).sort((a,b)=>a.d-b.d).map(x=>x.entry):enemyViews;
  for(const [id,v] of ordered){
   const e=latest[id]??v.volumeLast;if(!e)continue;const retired=v.retiredAt!==undefined;if(retired&&(v.volumeVisibilityAlpha<.01||time-v.retiredAt>1600)){v.destroy();enemyViews.delete(id);continue;}
   const response=1-Math.exp(-dt/65);v.volumePosition=vadd(v.volumePosition,vscale(vsub(e.position,v.volumePosition),response));v.volumeWalkPhase=(v.volumeWalkPhase??e.walkPhase??0)+((e.walkPhase??0)-(v.volumeWalkPhase??e.walkPhase??0))*response;
   const rawPosition=v.volumePosition,rev=state.worldEditRevision??0,oldSupport=v.volumeGroundSupport;let position=rawPosition;
   if(!oldSupport||oldSupport.rev!==rev||oldSupport.cave!==e.cave||vlength(vsub(oldSupport.raw,rawPosition))>(e.cave?1.5:2.5)){
    const support=e.cave?volumeFaunaArtAnchor(world,rawPosition,18):{lift:vlength(vsub(volumeFaunaVisualSupport(world,rawPosition),rawPosition)),valid:true};
    v.volumeGroundSupport={raw:[...rawPosition],rev,cave:e.cave,...support};
   }position=vadd(rawPosition,vscale(vnorm(rawPosition),v.volumeGroundSupport.lift));v.volumeRenderPosition=position;
   const distance=vlength(vsub(position,actor.position)),projection=project(position),q=projection&&e.cave&&state.camera.interior&&!state.camera.physicalDolly?{...projection,scale:Math.min(projection.scale,CAVE_CREATURES[e.kind]?.boss?Math.min(3.5,(state.avatarScale??2.3)*1.3):Math.min(3.3,(state.avatarScale??2.3)*1.4))}:projection;
   const far=e.cave?760:Math.min(2600,state.natureRange?.fadeEnd??2100),start=far-(e.cave?130:380),within=Boolean(q)&&distance<far+120&&q.x>=-160&&q.y>=-160&&q.x<=state.camera.width+160&&q.y<=state.camera.height+160&&Math.abs(volumeDepth(world,position)-actorDepth)<=125;
   // The top-down surface camera sees wildlife beyond the actor's ground-level
   // line of sight. Keep physical LOS in caves only; the server still owns
   // all interaction and collision decisions. This removes curvature pop-in.
   if(!e.cave)v.volumeVisible=true;else if(within&&time-(v.volumeVisibilityAt??-Infinity)>120){v.volumeVisibilityAt=time;v.volumeVisible=lineClearVolume(world,vadd(actor.position,vscale(actor.frame.up,16)),vadd(position,vscale(vnorm(position),12)));}
   if(!retired&&e.cave&&e.phase==='windup'&&within&&v.volumeVisible&&distance<220&&distance<warningDistance){
    const type=e.attackType,warning=type==='resonance-inner'?'Хранитель · внутренняя волна — отойди':type==='resonance-outer'?'Хранитель · внешняя волна — к центру или за кольцо':e.kind==='crusher'&&type==='charge'?'Крушитель · рывок — уйди с линии':e.kind==='prism'&&type==='spore'?'Огранник · споры — уклонись':null;
    if(warning){state.combatWarning=warning;warningDistance=distance;}
   }
   const radius=e.cave?(CAVE_CREATURES[e.kind]?.radius??10):surfaceProfile(e.kind).bodyRadius,bodyClear=!e.cave||v.volumeGroundSupport.valid&&(!state.camera.interior||within&&v.volumeVisible&&faunaSight.visible(v,position,radius,Boolean(state.surfaceDepthReady&&state.renderer.surfaceDepthGeometry?.cave)));
   const aperture=!e.cave||state.renderer.isSectionVisible(vadd(position,vscale(vnorm(position),12)),state.camera),horizon=e.cave?1:volumeHorizonFade(vdot(vnorm(position),vsub(state.camera.eye,position))),layer=e.cave?1-volumeSurfaceFade(state.camera.cutaway):volumeExteriorFade(state.camera.cutaway);
   const target=within&&v.volumeVisible&&aperture&&bodyClear&&!retired?volumeDistanceFade(distance,start,far)*horizon*layer:0,now=performance.now(),fadeDt=Math.min(100,Math.max(0,now-(v.fadeAt??now-16)));v.fadeAt=now;
   v.volumeVisibilityAlpha=volumeEaseVisibility(v.volumeVisibilityAlpha??0,target,fadeDt*.65);
   // A negative target means fade; it must not also hard-hide the sprite.
   // Only the actual viewport bounds may reject it immediately.
   if(!bodyClear||!q||v.volumeVisibilityAlpha<.015||q.x< -160||q.y< -160||q.x>state.camera.width+160||q.y>state.camera.height+160){v.setVisible(false);continue;}
   v.setVisible(true).setAlpha(v.volumeVisibilityAlpha);const fog=e.cave?0:volumeFogAt(state,position);v.volumeStarTint=e.cave?(state.caveExposure?.sample(v,position,12)??[1,1,1]):volumeStarTint(position,state.camera.starDirection,0,state.starExposure?.sample(v,position,12)??1,state.surfaceLightField);v.volumeStarAir=state.camera.starAir;if(v.uploadFaunaPose){v.setTint(starTintHex(v.volumeStarTint));applyVolumeImageFog(v,fog);}else applyVolumeGraphicsFog(v,fog);applyVolumeGraphicsFog(fx,fog);const direction=screenDirection(position,e.direction),aim=screenDirection(position,e.aim),charge=e.phase==='windup'?clamp((clock-e.windupStart)/Math.max(1,e.windupUntil-e.windupStart)):0,impact=clamp((e.flashUntil-clock)/180);
   if(e.cave){
    placeActor(v,{x:q.x,y:q.y},null,impact>0,{species:e.kind,time,direction,moving:e.moving,gait:e.moving?1:0,walkPhase:v.volumeWalkPhase,attack:charge,brace:charge,dash:e.phase==='charge'?1:0,forage:e.phase==='forage',impact,exposed:clock<e.exposedUntil?1:0,fury:e.health<e.maxHp/2});
   }else renderSurfaceCreature(v,{x:q.x,y:q.y},{...e,walkPhase:v.volumeWalkPhase,dx:direction.x,dy:direction.y,aimX:aim.x,aimY:aim.y,screenHeading:e.phase==='windup'?aim:direction},time,clock);
   if(v.uploadFaunaPose?.()){poseUploads++;poseUploadBytes+=v.volumeFaunaUploadBytes??0;poseUploadMs+=v.volumeFaunaUploadMs??0;}v.volumeDisplayScale=q.scale;v.setScale(q.scale*(v.volumeFaunaPixelStep??1)).setDepth(volumeRenderDepth(state.camera,q));
   if(!e.cave){
    if(!v.volumeSupportPoint||v.volumeSupportRevision!==(state.worldEditRevision??0)||vlength(vsub(v.volumeSupportPoint,position))>5){v.volumeSupportPoint=[...position];v.volumeSupportRevision=state.worldEditRevision??0;v.volumeSupportNormal=volumeSurfaceSupportNormal(world,position);}
    if(v.uploadFaunaPose)bindVolumeSurfaceDepthSprite(v,state,position,v.volumeSupportNormal,q,surfaceProfile(e.kind).bodyRadius);else bindVolumeSurfaceDepthGraphics(v,state,position,q,v.volumeSupportNormal,surfaceProfile(e.kind).bodyRadius);if(v.volumeDepthGraphicsBound||v.volumeSurfaceDepthBound)surfaceDepthActors++;
   }else if((state.camera.interior||state.camera.cutaway>.48)&&state.renderer.surfaceDepthGeometry?.cave){
    // Cave fauna must composite the same live procedural pixel pose before
    // the terrain-depth pass, just like exterior fauna and the explorer.
    // Independent Graphics scanlines can fragment in the depth pipeline.
    if(!v.volumeSupportPoint||v.volumeSupportRevision!==rev||vlength(vsub(v.volumeSupportPoint,position))>3){v.volumeSupportPoint=[...position];v.volumeSupportRevision=rev;v.volumeSupportNormal=volumeSurfaceSupportNormal(world,position);}
    if(v.uploadFaunaPose)bindVolumeSurfaceDepthSprite(v,state,position,v.volumeSupportNormal,q,radius);else bindVolumeSurfaceDepthGraphics(v,state,position,q,v.volumeSupportNormal,radius);
   }else {if(v.volumeDepthGraphicsInput)v.volumeDepthGraphicsInput=null;if(v.volumeSurfaceDepthInput)v.volumeSurfaceDepthInput=null;}
   if(v.visible&&!e.cave){surfaceVisible++;farVisible=Math.max(farVisible,distance);farFog=Math.max(farFog,fog);}if(v.visible&&v.volumeVisibilityAlpha>.015&&v.volumeVisibilityAlpha<.985)transitioning++;
   if(!retired&&v.volumeVisibilityAlpha>.4)drawTell(v,e,position,clock);
   const pointer=scene.input.activePointer,targeted=e.cave&&scene.pointerInGame&&pointer&&Math.hypot(pointer.x-q.x,pointer.y-(q.y-12*q.scale))<23*q.scale;
   const weak=e.cave&&['crusher','prism','warden'].includes(e.kind)&&e.phase==='recover'&&clock<e.exposedUntil;v.chargeWeak=false;
   if(!retired&&v.volumeVisibilityAlpha>.4&&(e.health<e.maxHp||targeted||weak||e.cave&&e.phase==='windup')&&(e.cave&&!state.camera.interior||cameraShowsActor(v,position,time))){const width=e.maxHp>10?44:23,y=q.y-31*q.scale;fx.fillStyle(0x30222b,.95).fillRect(q.x-width/2,y,width,4);fx.fillStyle(e.phase==='windup'?0xf0af6d:e.cave?(CAVE_CREATURES[e.kind]?.passive?0xaac7a3:0xd4b38e):0xd9a479,1).fillRect(q.x-width/2,y,width*e.health/e.maxHp,4);
    if(e.cave&&e.phase==='windup'){fx.fillStyle(0xffbf79,.9).fillRect(q.x-width/2,y-3,width*Math.max(.04,charge),2);}
    if(weak){const profile=CAVE_CREATURES[e.kind],remaining=clamp((e.exposedUntil-clock)/(profile.wallExpose??profile.expose??profile.resonanceExpose??1350));fx.fillStyle(0x25363b,.95).fillRect(q.x-width/2,y-5,width,3);fx.fillStyle(0xa6e0c8,.95).fillRect(q.x-width/2,y-5,Math.max(1,width*remaining),3);fx.lineStyle(1.4,0xc0f1d7,1);fx.beginPath();fx.moveTo(q.x,y-13);fx.lineTo(q.x+4,y-9);fx.lineTo(q.x,y-5);fx.lineTo(q.x-4,y-9);fx.closePath();fx.stroke();v.chargeWeak=true;}
    if(targeted){const x=q.x,y0=q.y-15*q.scale,r=Math.max(8,12*q.scale),k=Math.max(3,r*.4);fx.lineStyle(1.5,0xf4d9aa,.9);for(const sx of [-1,1])for(const sy of [-1,1]){fx.lineBetween(x+sx*r,y0+sy*r,x+sx*(r-k),y0+sy*r);fx.lineBetween(x+sx*r,y0+sy*r,x+sx*r,y0+sy*(r-k));}}
   }
  }
  state.combatMetrics={caveDepthActors:[...enemyViews.values()].filter(v=>v.visible&&v.volumeLast?.cave&&(v.volumeDepthGraphicsInput||v.volumeSurfaceDepthInput)).length,caveLight:state.caveExposure?.metrics,loaded:enemyViews.size,surfaceVisible,farVisible,farFog,transitioning,surfaceDepthActors,poseUploads,poseUploadBytes,poseUploadMs,livePoseTextures:[...enemyViews.values()].filter(v=>v.uploadFaunaPose&&v.visible).length,drawn:[...enemyViews.values()].filter(v=>v.visible).length};
  for(const [id,p] of Object.entries(shots)){
   const m=projectileMotion.get(id),head=m?sampleVolumeProjectile(m,performance.now()):p.position,tail=vsub(head,vscale(p.direction,(p.kind==='spore'||p.kind==='prism-spore')?7:14));
   let a=project(tail);const b=project(head);if(!b||vlength(vsub(p.position,actor.position))>800||!state.renderer.isSectionVisible(head,state.camera)||!overlaySight.visible(head))continue;
   // An emerging projectile must be visible as soon as its leading point
   // clears a wall, but the obscured trail cannot bleed through the rock.
   if(!a||!overlaySight.segment(tail,head)){const middle=vscale(vadd(tail,head),.5);a=overlaySight.visible(middle)?project(middle):b;}if(!a)a=b;
   applyVolumeGraphicsFog(fx,actorDepth>35?0:volumeFogAt(state,head));
   if(p.kind==='spore'||p.kind==='prism-spore'){const prism=p.kind==='prism-spore';fx.lineStyle(5,prism?0x9972c7:0x71a879,.25).lineBetween(a.x,a.y,b.x,b.y);fx.fillStyle(prism?0xc1a6f1:0x9fe0a2,.16).fillCircle(b.x,b.y,8);fx.fillStyle(prism?0xbca3e8:0x83c68a,.9).fillCircle(b.x,b.y,3.8);fx.fillStyle(prism?0xe8dfff:0xe4f6b9,1).fillRect(b.x-1,b.y-1,2.4,2.4);}
   else{fx.lineStyle(3,0xf2bc73,.3).lineBetween(a.x,a.y,b.x,b.y);fx.lineStyle(1.5,0xffe6ba,.95).lineBetween(a.x,a.y,b.x,b.y);}
  }
  state.combatMetrics.overlay=overlaySight.metrics;state.combatMetrics.faunaSight=faunaSight.metrics;
 };
 state.combatOverlayMetrics=()=>overlaySight.metrics;
 state.aimEnemy=pointer=>{
  const candidates=[];for(const [id,v] of enemyViews)if(v.visible&&latest[id]){const p=latest[id],q=project(v.volumeRenderPosition??v.volumePosition);const scale=v.volumeDisplayScale??q?.scale;if(q&&Math.hypot(q.x-pointer.x,q.y-12*scale-pointer.y)<30*scale&&(p.cave&&!state.camera.interior||cameraShowsActor(v,v.volumeRenderPosition??v.volumePosition,scene.time.now)))candidates.push(p);}
  return candidates.sort((a,b)=>vlength(vsub(a.position,actor.position))-vlength(vsub(b.position,actor.position)))[0]??null;
 };
 scene.events.once('shutdown',()=>{for(const v of enemyViews.values())v.destroy();fx.destroy();});
}
