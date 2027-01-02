// Optional Linux software GLES audit. Export real shaders and terrain packets
// without starting the browser or touching a live game save.
import {writeFile} from 'node:fs/promises';
import {volumeTerrainShaderSources,farPlanetMesh,localVolumeChunkIds,volumeCameraGroundChunkIds,volumeVisibleEditedChunks,volumeMouthPatchIds,readyMouthCut,volumeCaveStreamingPlan,volumeTerrainMeshVisible} from '../src/planet-volume-renderer.js';
import {volumeDepthBillboardShaderSources,volumeRootedBillboard} from '../src/volume-depth-billboards.js';
import {volumeRigidShaderSources} from '../src/volume-rigid-batch.js';
import {volumeBeltShaderSources} from '../src/volume-belt-batch.js';
import {volumeSurfaceDepthShaderSources,volumeOpaqueDepthShaderSources,volumeOpaqueDepthEligible} from '../src/volume-surface-depth.js';
import {createVolumeMaterialPixels} from '../src/volume-material.js';
import {createVolumeIceSurfacePatch} from '../src/volume-ice-surface.js';
import {createVolumeClimateAtlas} from '../shared/simulation/volume-biome.js';
import {starShadowFrame,volumeStarShadowShaderSources} from '../src/volume-star-shadow-map.js';
import {createPlanetVolume,vnorm,vscale,vadd,vsub,vlength,vdot,planetSurfaceRadius,volumeDepth,volumeChunkKey,VOLUME_CHUNK,excavateVolume,terraformVolumeSurface,volumeBrushSurfaceRadius} from '../shared/simulation/planet-volume.js';
import {meshVolumeChunk,meshVolumeSection,raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {makePlanetCamera,planetTangentBasis,projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {createVolumeCameraMask} from '../src/volume-local-camera-aperture.js';
import {volumeBackdropDepthRange} from '../src/volume-projection-depth.js';
import {safeVolumeExteriorCamera} from '../src/volume-interior-camera.js';
import {readyVolumeBackdropCut,readyEditedVolumeChunks,volumeLodSeam} from '../src/volume-lod-seam.js';
import {makeVolumePhysicalDollyCamera} from '../src/volume-physical-dolly-camera.js';
import {safeVolumeInteriorLens} from '../src/volume-interior-camera.js';
import {volumeCameraCaveChunkIds} from '../src/volume-streaming-ground.js';
import {createVolumePlayer,volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {volumeSurfaceProps} from '../shared/simulation/volume-surface.js';
import {volumeUnitCenter} from '../shared/simulation/volume-grid.js';
import {volumeNaturalShadowHull} from '../src/volume-star-casters.js';
import {volumeStarObserverFade} from '../src/volume-star-visual.js';
import {previousMouthAwareFarMesh} from './volume-mouth-proxy-reference.mjs';
const output=process.argv[2];if(!output)throw Error('Provide separate fixture JSON path');const width=320,height=200,world=createPlanetVolume(Number(process.env.VOLUME_GLES_SEED||117167442));
const enc=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength).toString('base64'),mesh=m=>({count:m.positions.length/3,positions:enc(m.positions),normals:enc(m.normals),colors:enc(m.colors)});
const near=p=>localVolumeChunkIds(p).map(id=>meshVolumeChunk(world,id)).filter(m=>m.positions.length).map(mesh);
const p=world.mouth.approach,frame=planetTangentBasis(p),surface=makePlanetCamera(p,frame,{yaw:.42,pitch:.42,distance:520,width,height,perspective:.16,near:3,far:4200});
const q=world.mouth.tunnel[4],n=vnorm(q),hit=raycastVolume(world,q,vscale(n,-1),140),floor=hit?vadd(hit.point,vscale(n,1.3)):q,actor={position:floor,frame:planetTangentBasis(floor)},cave=makeVolumePhysicalDollyCamera(world,actor,{}, {yaw:.8,pitch:.55,distance:230,width,height,pixelsPerUnit:.75});
const overhead=makePlanetCamera(p,frame,{yaw:1.9,pitch:1.25,distance:580,width,height,perspective:.16,near:3,far:4200});
const sectionCamera=makePlanetCamera(floor,actor.frame,{yaw:.7,pitch:.85,distance:420,width,height,perspective:.16,near:3,far:4200}),section=meshVolumeSection(world,floor,40,{radius:220,step:16}),mask=createVolumeCameraMask(world,vadd(floor,vscale(actor.frame.up,15)));
const geometry={surface:near(p),cave:near(floor),section:[mesh(section)],far:[mesh(farPlanetMesh(world,24))],sky:[{count:3,positions:enc(new Float32Array([-1,-1,3,-1,-1,3]))}]};
const climate=createVolumeClimateAtlas(world),material=createVolumeMaterialPixels(256,world.seed),shadow=new Uint8Array(512*512*4);
for(let y=0;y<512;y++)for(let x=0;x<512;x++){const i=(y*512+x)*4,z=(x+y)%11<4?.42:.58,raw=z*255;shadow[i]=Math.floor(raw);shadow[i+1]=Math.round((raw-Math.floor(raw))*255);shadow[i+2]=(x%7<3?255:0);shadow[i+3]=255;}
const tex=(unit,w,h,data,filter='nearest',wrap='clamp',cube=false)=>({unit,w,h,data:enc(data),filter,wrap,cube});
const icePatch=createVolumeIceSurfacePatch(world);
const textures=[tex(8,icePatch.size,icePatch.size,icePatch.data,'linear'),tex(0,256,256,material,'nearest','repeat'),tex(1,climate.width,climate.height,climate.data,'linear'),tex(2,1,1,new Uint8Array([127,255,255,255])),tex(3,1,1,new Uint8Array([24,12,7,255])),tex(4,512,512,shadow),tex(5,1,1,new Uint8Array([25,220,82,255])),tex(6,1,1,new Uint8Array([255,255,255,255]),'nearest','clamp',true),tex(7,mask.side,mask.side*mask.side,mask.pixels)];
const F=value=>['1f',value],I=value=>['1i',value],V2=value=>['2fv',value],V3=value=>['3fv',value],V4=value=>['4fv',value],A=value=>['1fv',value];
function uniforms(camera,position,mode,cut=0,depth=volumeDepth(world,position),fog=1,shadowActive=1){
 const star=vnorm([-.3,-.4,.85]),s=starShadowFrame(position,star),relative=vsub(position,s.center),observer=[vdot(relative,s.right),vdot(relative,s.up),vdot(relative,s.star)];
 return {uEye:V3(camera.eye),uView:V3(camera.view),uRight:V3(camera.right),uUp:V3(camera.up),uSize:V2([width,height]),uScale:F(camera.scale),uCameraDistance:F(camera.distance),uDistance:F(camera.distance),uPerspective:F(camera.perspective),uNearClip:F(camera.near),uNear:F(camera.near),uFarClip:F(camera.far),uFar:F(camera.far),uPlayer:V3(position),uDepth:F(depth),uMode:F(mode),uCut:F(0),uCutaway:F(cut),uCavePass:F(depth>35||cut>.1?1:0),uCutSlope:V3([0,0,0]),uCutRear:V3([0,0,0]),uSectionCenter:V3(position),uRoof:F(40),uWalkSection:F(0),uSectionBase:F(world.radius),uSectionSide:F(1),uSectionStep:F(16),uSectionRadial:V3(vnorm(position)),uSectionRight:V3(camera.right),uSectionForward:V3(camera.up),uMeshFade:F(1),uChunkMin:V3([-512,-512,2560]),uChunkEdgeLow:V3([.2,.7,.5]),uChunkEdgeHigh:V3([.8,.1,.4]),'uMouthCuts[0]':V4([0,0,0,0,0,0,0,0]),'uMouthVisual[0]':V4([0,0,0,0,0,0,0,0]),'uMouthDirections[0]':V4([0,0,0,0,0,0,0,0]),'uEditedChunks[0]':V4(Array(64).fill(0)),uCameraAperture:V4([0,0,0,0]),uCameraApertureAxis:V4([0,0,1,0]),uCameraMask:V4([0,0,0,0]),uCameraMaskTexture:I(7),uStar:V3(star),uAir:V3([.22,.27,.31]),uFog:F(fog),uOrbitBlend:F(0),uTime:F(123.4),uGrade:F(1),uGrain:F(1),uMaterial:I(0),uClimate:I(1),uClimateSize:F(climate.size),uIceSurface:I(8),uIceRadial:V3(icePatch.radial),uIceRight:V3(icePatch.right),uIceForward:V3(icePatch.forward),uIceRadius:F(icePatch.radius),uIceSpan:F(icePatch.span),uIceMinDot:F(icePatch.minDot),uSectionRoof:I(2),uSurfaceLightField:I(3),uSurfaceLightActive:F(0),uShadowActive:F(shadowActive),uStarShadow:I(4),uShadowCenter:V3(s.center),uShadowRight:V3(s.right),uShadowUp:V3(s.up),uShadowStar:V3(s.star),uShadowObserver:V3(observer),uHeadActive:F(0),uHeadForward:V3(camera.view),uHeadSource:V3(camera.eye),uCaveHeadShadow:I(6),uCaveShadowActive:F(0),uCaveShadowSource:V3(camera.eye),uLightCount:I(0),'uLights[0]':V3(Array(24).fill(0)),'uLightStrength[0]':A(Array(8).fill(0)),'uLightColor[0]':V3(Array(24).fill(0)),'uLightRadius[0]':A(Array(8).fill(1)),underground:F(Math.max(0,Math.min(1,depth/100))),uRadius:F(world.radius),uStarPhase:F(.3),uLocalView:F(0)};
}
const cases=[];
function add(name,program,geometries,u){const far=geometries==='far';cases.push({name,program,geometry:geometries,uniforms:u,...(far?{draws:[{geometry:geometries,cull:true,depthRange:volumeBackdropDepthRange({near:u.uNear[1],far:u.uFar[1],distance:u.uDistance[1],perspective:u.uPerspective[1]})}]}:{})});}
for(const [name,camera] of [['surface-grazing',surface],['surface-overhead',overhead]]){const u=uniforms(camera,p,0);add(name,'terrain','surface',u);add(name+'-depth','depth','surface',u);}
const far=uniforms(surface,p,1);add('coarse-surface','terrain','far',far);add('coarse-depth','depth','far',far);
const bounds=[...p.map(v=>v-50),1,...p.map(v=>v+50),1,...Array(56).fill(0)],coveredFar={...far,uCut:F(90),'uMouthCuts[0]':V4([...world.mouth.tunnel[1],150,0,0,0,0]),'uEditedChunks[0]':V4(bounds)};
add('coarse-mouth-and-edit-mask','terrain','far',coveredFar);add('coarse-mouth-edit-depth','depth','far',coveredFar);
const lit={...uniforms(overhead,p,0),uSurfaceLightActive:F(1),uSurfaceLightRadial:V3(frame.up),uSurfaceLightRight:V3(frame.right),uSurfaceLightForward:V3(frame.forward),uSurfaceLightRadius:F(world.radius),uSurfaceLightSpan:F(800),uLightCount:I(1),'uLights[0]':V3([...vadd(p,vscale(frame.up,20)),...Array(21).fill(0)]),'uLightStrength[0]':A([.6,...Array(7).fill(0)]),'uLightColor[0]':V3([.8,.5,.3,...Array(21).fill(0)]),'uLightRadius[0]':A([90,...Array(7).fill(1)])};add('surface-local-lights','terrain','surface',lit);
const c=uniforms(cave,floor,0,0,volumeDepth(world,floor),0,.45);add('physical-cave','terrain','cave',c);add('physical-cave-depth','depth','cave',c);
const aperture={...c,uCameraAperture:V4([...floor,45]),uCameraApertureAxis:V4([...cave.view,80])};add('local-aperture','terrain','cave',aperture);add('local-aperture-depth','depth','cave',aperture);
const connected={...c,uCameraMask:V4([...mask.origin,mask.side]),uHeadActive:F(1),uHeadSource:V3(vadd(floor,vscale(actor.frame.up,20))),uHeadForward:V3(cave.view),uCaveShadowActive:F(1),uCaveShadowSource:V3(vadd(floor,vscale(actor.frame.up,20)))};add('physical-connected-mask-light','terrain','cave',connected);add('physical-connected-depth','depth','cave',connected);
const cap={...uniforms(sectionCamera,floor,2,.94,volumeDepth(world,floor),0,.2),uRoof:F(40)};add('diagnostic-section','terrain','section',cap);add('diagnostic-section-depth','depth','section',cap);
add('sky-day','sky','sky',uniforms(surface,p,0,0,0));add('sky-night','sky','sky',{...uniforms(surface,p,0,0,0),uStar:V3(vscale(frame.up,-1))});add('sky-deep','sky','sky',uniforms(cave,floor,0,0,220,0));add('sky-local','sky','sky',{...uniforms(cave,floor,0,0,220,0),uLocalView:F(1)});
const depthPairs=[],coveragePairs=[];
if(process.env.VOLUME_GLES_STREAMING==='1'){
 // The immutable coarse shell is generated before the real excavation,
 // just like the renderer. Then prepare different actual worker-ready sets.
 geometry['stream-far']=[mesh(farPlanetMesh(world,56))];
 const pitNormal=vnorm([-.15,-.06,1]),pitRadius=planetSurfaceRadius(world,pitNormal),pit=vscale(pitNormal,pitRadius),pitFrame=planetTangentBasis(pit);
 for(const depth of [0,26,48]){const cut=excavateVolume(world,vscale(pitNormal,pitRadius-depth),38);if(!cut.changed)throw Error('real pit fixture did not excavate');}
 const radial=vnorm(vadd(pit,vscale(pitFrame.right,410))),position=vscale(radial,planetSurfaceRadius(world,radial)+2),basis=planetTangentBasis(position),delta=vsub(pit,position),heading=vnorm(vsub(delta,vscale(basis.up,vdot(delta,basis.up)))),yaw=Math.atan2(-vdot(heading,basis.right),vdot(heading,basis.forward)),chunks=new Map(),local=localVolumeChunkIds(position);
 const get=id=>{if(!chunks.has(id)){const m=meshVolumeChunk(world,id),name='stream:'+id;geometry[name]=m.positions.length?[mesh(m)]:[];chunks.set(id,{name,revision:world.revisions.get(id)??0});}return chunks.get(id);};
 const mouths=[...world.entrances,...(world.riftFacility?.entrances??[])].map(m=>({center:m.tunnel[1],distance:vlength(vsub(m.surface,position))})).filter(m=>m.distance<2200).sort((a,b)=>a.distance-b.distance).slice(0,2);
 for(const [index,[pitch,angle]] of [[.087,0],[.087,.65],[.087,-.65],[.25,0],[.43,.2],[.70,-.2],[1.20,0],[1.48,1.1]].entries()){
  const nominal=makePlanetCamera(position,basis,{yaw:yaw+angle,pitch,distance:580,width,height,perspective:.16,near:3,far:4200}),camera=safeVolumeExteriorCamera(world,nominal,position,nominal.scale/nominal.distance);
  const patches=volumeVisibleEditedChunks(world,camera,position),ground=volumeCameraGroundChunkIds(world,camera),desired=new Set(local),budget=camera.pitch<.48?56:48;
  const addIds=ids=>{for(const id of ids)if(desired.size<budget||desired.has(id))desired.add(id);};
  addIds(patches);addIds(ground);for(const m of mouths)addIds(volumeMouthPatchIds(m.center));addIds(localVolumeChunkIds(position,2));
  for(const [kind,ids] of [['full',[...desired]],['partial',[...new Set([...local,...patches.slice(0,1)])]],['cold',local.slice(0,7)]]){
   const installed=new Map(ids.map(id=>[id,get(id)])),ready=id=>installed.has(id),u=uniforms(camera,position,0,0,volumeDepth(world,position),1,0),cuts=Array(8).fill(0);
   mouths.forEach((m,i)=>cuts.splice(i*4,4,...m.center,readyMouthCut(m.center,ready)));
   u.uCut=F(readyVolumeBackdropCut(position,ready));u['uMouthCuts[0]']=V4(cuts);u['uEditedChunks[0]']=V4([...readyEditedVolumeChunks(world,installed,position,8,patches)]);
   const draws=[{geometry:'stream-far',cull:true,depthRange:volumeBackdropDepthRange(camera),uniforms:{uMode:F(1),uMeshFade:F(1)}}];
   for(const [id,m] of installed){if(!geometry[m.name].length)continue;const seam=volumeLodSeam(id,key=>ready(key)?1:0);draws.push({geometry:m.name,cull:false,uniforms:{uMode:F(0),uMeshFade:F(1),uChunkMin:V3(seam.min),uChunkEdgeLow:V3(seam.low),uChunkEdgeHigh:V3(seam.high)}});}
   const name='stream-'+index+'-'+kind;
   if(index===0&&kind==='cold'){cases.push({name:'stream-0-fallback-only',program:'terrain',draws:draws.slice(0,1),uniforms:u,minCovered:15000});cases.push({name:'stream-0-fallback-only-depth',program:'depth',draws:draws.slice(0,1),uniforms:u,minCovered:15000});depthPairs.push(['stream-0-fallback-only','stream-0-fallback-only-depth']);}
   cases.push({name,program:'terrain',draws,uniforms:u});cases.push({name:name+'-depth',program:'depth',draws,uniforms:u});depthPairs.push([name,name+'-depth']);
   if(kind!=='full')coveragePairs.push(['stream-'+index+'-full',name]);
  }
 }
}
const occlusionPairs=[];
if(process.env.VOLUME_GLES_BIAS==='1'){
 // Real rooted billboard vertex shader, actual rooted art geometry. A
 // precisely placed opaque terrain quad separates the physical card depth
 // from the erroneously shifted old clip-space depth.
 const root=[0,0,3072],cam={eye:[0,0,3152],view:[0,0,-1],right:[1,0,0],up:[0,1,0],distance:80,perspective:1,near:3,far:680,width,height,scale:192};
 const card=(name,camera)=>{const q=volumeRootedBillboard(camera,root,[0,0,1]),pos=[],uv=[],op=[],bias=[];for(let i=0;i<q.length;i+=6){pos.push(...q.subarray(i,i+3));uv.push(...q.subarray(i+3,i+5));op.push(1);bias.push(q[i+5]);}
  const attr=(name,size,data)=>({name,size,data:enc(Float32Array.from(data))});geometry[name]=[{count:op.length,attributes:[attr('aPosition',3,pos),attr('aUV',2,uv),attr('aOpacity',1,op),attr('aSupportBias',1,bias)]}];};
 const wall=(name,d)=>{const z=cam.eye[2]-d,a=[-28,-26,z],b=[28,-26,z],c=[28,26,z],e=[-28,26,z];geometry[name]=[mesh({positions:Float32Array.from([...a,...b,...c,...a,...c,...e]),normals:Float32Array.from(Array(6).fill([0,0,1]).flat()),colors:Uint8Array.from(Array(6).fill([105,95,85]).flat())})];};
 wall('bias-wall-front',40);wall('bias-wall-rear',70);card('bias-card',cam);
 const u={...uniforms(cam,root,0,0,0,0,0),uTexture:I(5),uHeadActive:F(0)};
 const art={geometry:'bias-card',program:'billboard',depthWrite:false,blend:true,uniforms:{uTexture:I(5),uHeadActive:F(0)}};
 for(const label of ['front','rear']){const wallDraw={geometry:'bias-wall-'+label,program:'terrain',uniforms:{uMode:F(0)}};cases.push({name:'bias-wall-'+label+'-only',program:'terrain',uniforms:u,draws:[wallDraw]});cases.push({name:'bias-wall-'+label+'-with-card',program:'terrain',uniforms:u,draws:[wallDraw,art],allowChanged:true});occlusionPairs.push(['bias-wall-'+label+'-only','bias-wall-'+label+'-with-card',label==='front'?'same':'different']);}
 const close={...cam,eye:[0,0,3078],distance:6};card('bias-close-card',close);cases.push({name:'bias-near-valid-card',program:'billboard',geometry:'bias-close-card',uniforms:{...uniforms(close,root,0,0,0,0,0),uTexture:I(5)},allowChanged:true});
 const clipped={...cam,eye:[0,0,3075],distance:3};card('bias-behind-near',clipped);cases.push({name:'bias-near-clipped',program:'billboard',geometry:'bias-behind-near',uniforms:{...uniforms(clipped,root,0,0,0,0,0),uTexture:I(5)},allowEmpty:true});
}
if(process.env.VOLUME_GLES_PHYSICAL_FLORA==='1'){
 // The physical camera is horizontally level with the plant, so a real
 // upright card fits behind a complete wall and in front of a rear wall.
 const root=[0,0,3072],cam={eye:[0,-100,3088],view:[0,1,0],right:[1,0,0],up:[0,0,1],distance:100,perspective:1,physicalDolly:true,near:3,far:680,width,height,scale:192};
 const q=volumeRootedBillboard(cam,root,[0,0,1]),pos=[],uv=[],op=[],bias=[];
 for(let i=0;i<q.length;i+=6){pos.push(...q.subarray(i,i+3));uv.push(...q.subarray(i+3,i+5));op.push(1);bias.push(q[i+5]);}
 const attr=(name,size,data)=>({name,size,data:enc(Float32Array.from(data))});
 geometry['physical-flora-card']=[{count:op.length,attributes:[attr('aPosition',3,pos),attr('aUV',2,uv),attr('aOpacity',1,op),attr('aSupportBias',1,bias)]}];
 const u={...uniforms(cam,root,0,0,100,0,0),uTexture:I(5),uHeadActive:F(0)};
 const art={geometry:'physical-flora-card',program:'billboard',depthWrite:false,blend:true,uniforms:{uTexture:I(5),uHeadActive:F(0)}};
 for(const [label,y] of [['front',-30],['rear',30]]){
  const name='physical-flora-wall-'+label,a=[-75,y,2992],b=[75,y,2992],c=[75,y,3168],e=[-75,y,3168];
  geometry[name]=[mesh({positions:Float32Array.from([...a,...b,...c,...a,...c,...e]),normals:Float32Array.from(Array(6).fill([0,-1,0]).flat()),colors:Uint8Array.from(Array(6).fill([105,95,85]).flat())})];
  const wall={geometry:name,program:'terrain',uniforms:{uMode:F(0)}};
  cases.push({name:name+'-only',program:'terrain',uniforms:u,draws:[wall]});
  cases.push({name:name+'-with-card',program:'terrain',uniforms:u,draws:[wall,art],allowChanged:true});
  occlusionPairs.push([name+'-only',name+'-with-card',label==='front'?'same':'different']);
 }
}
const shadowMaps=[],shadowFadeSequences=[];
if(process.env.VOLUME_GLES_STAR==='1'){
 // Actual shadow-map contents from the same world triangles and rooted hull
 // generator as the live map, rather than a synthetic comparison texture.
 const props=volumeSurfaceProps(world,p,new Map(),650).filter(x=>['tree','crystal','rock'].includes(x.kind)),caster=[];
 for(const prop of props){const point=volumeUnitCenter(world,prop,{accurate:true});if(point)volumeNaturalShadowHull(point,prop,caster);}
 if(caster.length<100)throw Error('real natural casters absent');
 geometry['real-shadow-casters']=[{count:caster.length/3,attributes:[{name:'aPosition',size:3,data:enc(Float32Array.from(caster))}]}];
 const angles=[['day',.67],['low',.13],['dusk',.025]];
 for(const [name,elevation] of angles){const star=vnorm(vadd(vscale(frame.right,Math.sqrt(1-elevation*elevation)),vscale(frame.up,elevation))),starFrame=starShadowFrame(p,star),relative=vsub(p,starFrame.center),obs=[vdot(relative,starFrame.right),vdot(relative,starFrame.up),vdot(relative,starFrame.star)];
  shadowMaps.push({name,program:'starShadow',uniforms:{uCenter:V3(starFrame.center),uRight:V3(starFrame.right),uUp:V3(starFrame.up),uStar:V3(star)},draws:[{geometry:'surface',uniforms:{uCaster:F(0)}},{geometry:'real-shadow-casters',uniforms:{uCaster:F(1)}}],clearColor:[1,1,0,1]});
  for(const [view,camera] of [['grazing',surface],['overhead',overhead]]){const u={...uniforms(camera,p,0),uStar:V3(star),uShadowStar:V3(star),uShadowCenter:V3(starFrame.center),uShadowRight:V3(starFrame.right),uShadowUp:V3(starFrame.up),uShadowObserver:V3(obs)};const label='real-shadow-'+name+'-'+view;cases.push({name:label,program:'terrain',geometry:'surface',uniforms:u,shadowMap:name});cases.push({name:label+'-map-off',program:'terrain',geometry:'surface',uniforms:{...u,uShadowActive:F(0)},shadowMap:name});}
 }
 if(process.env.VOLUME_GLES_SOLAR_FADE==='1'){
  // Hold a real low-star map and the actual terrain still while exercising
  // the production observer fade. This isolates the abrupt map-strength
  // transition from unrelated sky, camera and atmospheric motion.
  const elevation=-.02,star=vnorm(vadd(vscale(frame.right,Math.sqrt(1-elevation*elevation)),vscale(frame.up,elevation))),sf=starShadowFrame(p,star),relative=vsub(p,sf.center),obs=[vdot(relative,sf.right),vdot(relative,sf.up),vdot(relative,sf.star)],name='terminator';
  shadowMaps.push({name,program:'starShadow',uniforms:{uCenter:V3(sf.center),uRight:V3(sf.right),uUp:V3(sf.up),uStar:V3(star)},draws:[{geometry:'surface',uniforms:{uCaster:F(0)}},{geometry:'real-shadow-casters',uniforms:{uCaster:F(1)}}],clearColor:[1,1,0,1]});
  for(const [view,camera] of [['grazing',surface],['overhead',overhead]]){const u={...uniforms(camera,p,0),uStar:V3(star),uShadowStar:V3(star),uShadowCenter:V3(sf.center),uShadowRight:V3(sf.right),uShadowUp:V3(sf.up),uShadowObserver:V3(obs)},list=[];
   for(let i=0;i<=24;i++){const h=-.1+.125*i/24,strength=volumeStarObserverFade([0,0,world.radius],[Math.sqrt(1-h*h),0,h]),label='solar-fade-'+view+'-'+i;list.push(label);cases.push({name:label,program:'terrain',geometry:'surface',uniforms:{...u,uShadowActive:F(strength)},shadowMap:name});}shadowFadeSequences.push({view,list});
  }
 }
}
const mouthProxyComparisons=[];
if(process.env.VOLUME_GLES_MOUTH_CORE==='1'){
 // Actual native low-detail mouth surfaces versus true density triangles,
 // viewed at three distances and optical angles. The depth-range offset is
 // identical (zero) here to isolate geometry approximation rather than bias.
 geometry['mouth-proxy-before']=[mesh(previousMouthAwareFarMesh(world,56,4))];geometry['mouth-proxy-after']=[mesh(farPlanetMesh(world,56))];
 const m=world.mouth,at=m.surface,basis=planetTangentBasis(at);geometry['mouth-physical']=near(at);
 for(const [i,[distance,pitch,yaw]] of [[600,.35,.2],[900,.75,1.3],[1300,1.25,2.1]].entries()){
  const camera=makePlanetCamera(at,basis,{distance,pitch,yaw,width,height,perspective:.16,near:3,far:4200}),q=projectPlanetPoint(camera,m.tunnel[1]);if(!q)throw Error('mouth target not visible');
  const label='mouth-proxy-'+i,u={...uniforms(camera,at,0,0,0,0,0),uChunkEdgeLow:V3([0,0,0]),uChunkEdgeHigh:V3([0,0,0])},focus=Math.max(10,Math.ceil(q.scale*100)),roi=[Math.max(0,Math.floor(q.x-focus)),Math.max(0,Math.floor(height-q.y-focus)),Math.min(width,Math.ceil(q.x+focus)),Math.min(height,Math.ceil(height-q.y+focus))];
  for(const kind of ['before','after'])cases.push({name:label+'-'+kind,program:'terrain',uniforms:u,draws:[{geometry:'mouth-proxy-'+kind,cull:true,uniforms:{uMode:F(1)}}]});
  cases.push({name:label+'-physical',program:'terrain',uniforms:u,geometry:'mouth-physical'});mouthProxyComparisons.push({name:label,before:label+'-before',after:label+'-after',physical:label+'-physical',roi});
 }
}
const iceMaskComparisons=[],icePrograms={};
if(process.env.VOLUME_GLES_ICE==='1'){
 const terrain=volumeTerrainShaderSources().terrain;
 icePrograms.iceMask={...terrain,fragment:terrain.fragment.replace('if(iceMaterial>.002){','gl_FragColor=vec4(vec3(iceMaterial),1.);return;\n if(iceMaterial>.002){')};
 const at=vscale(icePatch.radial,planetSurfaceRadius(world,icePatch.radial)+2),basis=planetTangentBasis(at);geometry['ice-near']=near(at);geometry['ice-far']=[mesh(farPlanetMesh(world,56))];
 for(const [i,pitch] of [.40,.47,.49,.65,1.1].entries()){
  const camera=makePlanetCamera(at,basis,{distance:900,pitch,yaw:.7,width,height,perspective:.16,near:3,far:4200}),u=uniforms(camera,at,0,0,0,0,0),label='ice-'+i;
  cases.push({name:label+'-old-far',program:'iceMask',geometry:'ice-far',uniforms:{...u,uMode:F(1),uIceSpan:F(0)}});
  cases.push({name:label+'-far',program:'iceMask',geometry:'ice-far',uniforms:{...u,uMode:F(1)}});
  cases.push({name:label+'-near',program:'iceMask',geometry:'ice-near',uniforms:u});
  iceMaskComparisons.push({old:label+'-old-far',far:label+'-far',near:label+'-near'});
 }
 // Real paid surface fill in the cold district. Keep the original material
 // atlas deliberately unchanged; actual edited cells must take precedence.
 const r=volumeBrushSurfaceRadius(world,icePatch.radial),atFill=vscale(icePatch.radial,r);
 const fill=terraformVolumeSurface(world,atFill,r+16,48,100,{regolith:true});
 if(fill.error||!fill.filled)throw Error('real ice fill did not place material '+JSON.stringify(fill));
 const installed=new Map(localVolumeChunkIds(atFill).map(id=>[id,meshVolumeChunk(world,id)]));geometry['ice-filled']=[...installed.values()].filter(m=>m.positions.length).map(mesh);
 const camera=makePlanetCamera(atFill,basis,{distance:550,pitch:1.15,yaw:.7,width,height,perspective:.16,near:3,far:4200}),u=uniforms(camera,atFill,0,0,0,0,0),bounds=readyEditedVolumeChunks(world,installed,atFill),q=projectPlanetPoint(camera,vscale(icePatch.radial,r+16));
 cases.push({name:'ice-filled-unmasked',program:'iceMask',geometry:'ice-filled',uniforms:u});
 cases.push({name:'ice-filled-masked',program:'iceMask',geometry:'ice-filled',uniforms:{...u,'uEditedChunks[0]':V4([...bounds])}});
 iceMaskComparisons.push({fill:true,unmasked:'ice-filled-unmasked',masked:'ice-filled-masked',roi:[Math.floor(q.x-20),Math.floor(height-q.y-20),Math.ceil(q.x+20),Math.ceil(height-q.y+20)],spent:fill.spent});
}
const caveStreamComparisons=[];
if(process.env.VOLUME_GLES_CAVE_STREAM==='1'){
 const supported=[];
 for(const q of [...world.mouth.tunnel,...world.mouth.branches.flatMap(b=>b.path)]){
  const n=vnorm(q),hit=raycastVolume(world,vadd(q,vscale(n,10)),vscale(n,-1),140);if(!hit)continue;const pos=vadd(hit.point,vscale(n,1.2));
  if(volumeCanOccupy(world,pos)&&volumeDepth(world,pos)>120)supported.push(createVolumePlayer(world,{position:pos}));
 }
 const selection=[{depth:221,yaw:3.9269908169872414,pitch:1},{depth:204,yaw:0,pitch:.1},{depth:365,yaw:2.356194490192345,pitch:.6}];
 const packets=new Map();
 for(const [i,opt] of selection.entries()){
  const actor=supported.slice().sort((a,b)=>Math.abs(volumeDepth(world,a.position)-opt.depth)-Math.abs(volumeDepth(world,b.position)-opt.depth))[0];if(!actor)throw Error('missing supported cave');
  const p=actor.position,c=safeVolumeInteriorLens(world,makeVolumePhysicalDollyCamera(world,actor,{}, {...opt,distance:230,width,height,pixelsPerUnit:width/960*.66}),p,width/960*.66);
  const old=new Set(localVolumeChunkIds(p));const mouths=world.entrances.map(m=>({center:m.tunnel[1],distance:vlength(vsub(m.surface,p))})).filter(m=>m.distance<2200).sort((a,b)=>a.distance-b.distance).slice(0,2);
  for(const m of mouths)for(const id of volumeMouthPatchIds(m.center))if(old.size<48||old.has(id))old.add(id);
  for(const id of localVolumeChunkIds(p,2))if(old.size<48)old.add(id);
  const candidate=new Set(volumeCaveStreamingPlan(p,c,volumeCameraCaveChunkIds(world,c)));for(const m of mouths)for(const id of volumeMouthPatchIds(m.center))if(candidate.size<64)candidate.add(id);const next=[...candidate],label='cave-stream-'+i,u=uniforms(c,p,0,0,volumeDepth(world,p),0,0);
  for(const [kind,ids] of [['old',[...old]],['new',next]]){
   const draws=[];for(const id of ids){const center=id.split(':').map(n=>(Number(n)+.5)*256);if(!volumeTerrainMeshVisible(c,center))continue;if(!packets.has(id)){const m=meshVolumeChunk(world,id),name='cave-stream:'+id;geometry[name]=m.positions.length?[mesh(m)]:[];packets.set(id,name);}draws.push({geometry:packets.get(id),uniforms:{uMode:F(0)}});}
   cases.push({name:label+'-'+kind,program:'terrain',uniforms:u,draws});
   cases.push({name:label+'-'+kind+'-depth',program:'depth',uniforms:u,draws:draws.map(x=>({...x}))});
   depthPairs.push([label+'-'+kind,label+'-'+kind+'-depth']);
  }
  caveStreamComparisons.push({old:label+'-old',new:label+'-new'});
 }
}
// Apply the same production eligibility to the exact full-chunk draw groups.
// The reference fixture maps opaqueDepth to the old general depth shader.
for(const c of cases){if(c.program!=='depth')continue;const u=c.uniforms,cut=u.uCutaway[1],walk=u.uWalkSection[1]>.5,aperture={center:u.uCameraAperture[1]},mask=u.uCameraMask[1][3]>=1;
 if(c.draws){for(const group of c.draws){if(volumeOpaqueDepthEligible(group.uniforms?.uMode?.[1]??u.uMode[1],cut,walk,aperture,mask))group.program='opaqueDepth';}}
 else if(volumeOpaqueDepthEligible(u.uMode[1],cut,walk,aperture,mask))c.program='opaqueDepth';
}
await writeFile(output,JSON.stringify({width,height,programs:{...volumeTerrainShaderSources(),...icePrograms,depth:volumeSurfaceDepthShaderSources(),opaqueDepth:volumeOpaqueDepthShaderSources(),starShadow:volumeStarShadowShaderSources(),billboard:volumeDepthBillboardShaderSources(),rigid:volumeRigidShaderSources(),belt:volumeBeltShaderSources()},geometry,textures,cases,shadowMaps,shadowFadeSequences,mouthProxyComparisons,iceMaskComparisons,caveStreamComparisons,depthPairs,coveragePairs,occlusionPairs,coverageMaxEnclosed:2,coverageMaxMissingFraction:.025}));
