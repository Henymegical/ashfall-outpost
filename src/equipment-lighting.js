import {nearCamera} from './render-culling.js';
import {graphicsSettings} from './graphics-settings.js';
import {equipmentLightSpecs,equipmentLightState,lightIntensity,emitterFacing} from './lighting-profiles.js';
import {lightPool,fitTerrainLight} from './atmosphere.js';
import {projectSurface,terrainHeight} from '../shared/simulation/terrain.js';
import {project,cameraSettings} from './projection.js';

// Each light rig is created once for a machine. Visual replacement or orbit
// never creates another pool and offscreen/disabled emitters draw nothing.
export function paintEquipmentLights(prop){
 const {kind,view}=prop,specs=equipmentLightSpecs(kind);
 if(!view?.scene||view.depth>=19000||!specs.length)return;
 const scene=view.scene,near=nearCamera(scene,view.x,view.y,240);
 if(!graphicsSettings.enabled('lights')||!near||!view.visible){
   for(const part of prop.lightRig?.parts??[])part.pool.setLightActive(false);
   return;
 }
 if(!prop.lightRig){
   const parts=specs.map(spec=>({spec,pool:lightPool(scene,view.x,view.y,spec.width,spec.height,spec.color,0,
      spec.layer==='ground'?-1.83:view.depth+.15,spec.layer==='ground'?'field':'source').setName('equipment-light-'+kind+'-'+spec.id)}));
   prop.lightRig={parts,view:null};
   // Existing lamp behavior/tests can still inspect the main pool.
   prop.lamp=parts[0]?.pool;
 }
 const rig=prop.lightRig;if(rig.view!==view){
   rig.view=view;view.once('destroy',()=>{
     if(prop.view!==view)return;
     for(const {pool} of rig.parts)if(pool.scene)pool.destroy();
     if(prop.lightRig===rig){prop.lightRig=null;prop.lamp=null;}
   });
 }
 const state=equipmentLightState(prop),cx=prop.x+prop.w/2,cy=prop.y+prop.h/2,t=prop.animTime??0;
 for(const part of rig.parts){
   const {spec,pool}=part,blink=kind==='relay'&&spec.id.startsWith('beacon')&&(prop.frame??0)%14>=5?.15:1;
   const intensity=lightIntensity(spec,state,t,cx*.016+cy*.011)*emitterFacing(spec,prop.viewYaw??cameraSettings.yaw)*blink;
   pool.setLightActive(intensity>0);if(pool.alpha!==intensity)pool.setAlpha(intensity);
   // A static emitter's projection changes only with the orbit or placement.
   // Reuse it between turns, but continue to update its actual light intensity.
   if(!pool.visible)continue;
   const wx=cx+spec.x*prop.w,wy=cy+spec.y*prop.h;
   if(part.yaw!==cameraSettings.yaw||part.x!==wx||part.y!==wy){
     part.yaw=cameraSettings.yaw;part.x=wx;part.y=wy;
     if(spec.layer==='ground'){
       const p=scene.surfaceRelief?projectSurface(wx,wy):project(wx,wy);
       pool.setPosition(p.x,p.y);
       if(scene.surfaceRelief)fitTerrainLight(pool,wx,wy,spec.width,spec.height,terrainHeight);
     }else{
       const p=scene.surfaceRelief?projectSurface(wx,wy,spec.z):project(wx,wy);
       pool.setPosition(p.x,p.y-(scene.surfaceRelief?0:spec.z));
     }
   }
   if(spec.layer==='source'&&pool.depth!==view.depth+.15)pool.setDepth(view.depth+.15);
 }
}
