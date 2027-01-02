import {createVolumeTerrainSyncPublisher} from './volume-terrain-sync.js';
import {createVolumeDepthMeshRegistry} from './volume-depth-buffer-cache.js';
import {VOLUME_PARTICLE_STRIDE} from './volume-particle-pool.js';
import {volumeLocalCameraApertureGLSL,volumeLocalCameraApertureUniforms,createVolumeCameraMaskTexture,createVolumeCameraMask,volumeCameraMaskContains} from './volume-local-camera-aperture.js';
import {volumeClipDepthGLSL,volumeBackdropDepthRange} from './volume-projection-depth.js';
import {caveSectionPreparing,caveSectionMaskMissing,caveSectionLocalFallback} from './volume-section-readiness.js';
import {lineClearVolume} from '../shared/simulation/volume-combat.js';
import {resolveVolumeHeadlamp} from './volume-cave-exposure.js';
import {createVolumeCaveHeadShadow,createCaveHeadShadowFallback,caveHeadShadowGLSL,bindCaveHeadLighting,CAVE_HEAD_LIGHT_UNIFORMS} from './volume-cave-head-shadow.js';
import {createVolumeStarShadowMap,starShadowGLSL,bindStarShadowUniforms} from './volume-star-shadow-map.js';
import {volumeStarGLSL,volumeStarShadowStrength,VOLUME_STAR_DIRECT_MIN} from './volume-star-visual.js';
import {VOLUME_STAR_INITIAL} from '../shared/simulation/volume-star-light.js';
import {volumeSectionViewDecision,WALK_MASK_START,WALK_MASK_FULL,WALK_ROOF_END} from './volume-section-view.js';
import {fillVolumeMouthVisual} from './volume-mouth-visual.js';
import {createVolumeParticleRenderer} from './volume-particle-renderer.js';
import {volumeFogGLSL} from './volume-distance-fog.js';
import {caveMineralGLSL} from './volume-mineral-art.js';
import {createVolumeOreRenderer} from './volume-ore-renderer.js';
import {createVolumeDepthBillboards} from './volume-depth-billboards.js';
import {mouthAwareFarMesh} from './volume-mouth-lod.js';
import {createVolumeClimateAtlas} from '../shared/simulation/volume-biome.js';
import {sectionApertureVisible} from '../shared/simulation/volume-section-connectivity.js';
import {volumeLodSeam,volumeLodSeamGLSL,volumePreparedMouthGLSL,readyVolumeBackdropCut,createEditedVolumeMaskCache,createVolumeReadinessCut,editedVolumeBounds} from './volume-lod-seam.js';
import {createVolumeMaterialPixels} from './volume-material.js';
import {createVolumeIceSurfacePatch,volumeIceSurfaceGLSL} from './volume-ice-surface.js';
import {VOLUME_CHUNK,VOLUME_RADIUS,planetSurfaceRadius,volumeDepth,volumeChunkKey,volumeEditedSurfaceCell,vnorm,vscale,vsub,vadd,vlength,vdot} from '../shared/simulation/planet-volume.js';
import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {createVolumeTerrainUploadBudget,nextVolumeTerrainReady} from './volume-terrain-upload-budget.js';
import {volumeCameraGroundChunkIds,volumeGroundScanRelevant,volumeCameraCaveChunkIds,volumeCaveScanRelevant} from './volume-streaming-ground.js';
import {meshVolumeChunk,meshVolumeSection} from '../shared/simulation/planet-volume-mesh.js';
import {PLANET_FACES,chartRadial} from '../shared/simulation/planet-sphere.js';
const MAX_MESHES=64,DESIRED_MESHES=48;
const vertex=`
attribute vec3 aPosition;attribute vec3 aNormal;attribute vec3 aColor;
uniform vec3 uEye;uniform vec3 uView;uniform vec3 uRight;uniform vec3 uUp;
uniform vec2 uSize;uniform float uScale;uniform float uFarClip;uniform float uNearClip;uniform float uPerspective;uniform float uCameraDistance;uniform float uMode;uniform vec4 uMouthCuts[2];
varying vec3 vWorld;varying vec3 vNormal;varying vec3 vColor;varying float vDistance;
${volumeClipDepthGLSL}
void main(){
 vec3 rel=aPosition-uEye;float z=dot(rel,uView),near=uNearClip;
 float w=mix(uCameraDistance,z,uPerspective);
 // The coarse backing's depth preference is applied after clipping with
 // a hardware depth range, not a positive clip-space Z displacement.
 float depth=volumeClipZ(z,w,near,uFarClip,uCameraDistance,uPerspective,0.);
 gl_Position=vec4(dot(rel,uRight)*2.0*uScale/uSize.x,dot(rel,uUp)*2.0*uScale/uSize.y,depth,w);
 vWorld=aPosition;vNormal=aNormal;vColor=aColor;vDistance=z;
}`;
const fragment=`
precision highp float;varying vec3 vWorld;varying vec3 vNormal;varying vec3 vColor;varying float vDistance;
uniform float uScale,uCameraDistance,uPerspective;
uniform vec3 uStar,uAir;
uniform sampler2D uSurfaceLightField;uniform float uSurfaceLightActive,uSurfaceLightRadius,uSurfaceLightSpan;uniform vec3 uSurfaceLightRadial,uSurfaceLightRight,uSurfaceLightForward;
uniform vec3 uPlayer;uniform float uCut;uniform float uMode;uniform float uDepth;uniform float uCutaway;uniform vec3 uView;uniform vec3 uCutSlope;uniform vec3 uCutRear;uniform vec3 uSectionCenter;uniform float uRoof;uniform vec3 uLights[8];uniform float uLightStrength[8];uniform vec3 uLightColor[8];uniform float uLightRadius[8];uniform int uLightCount;uniform float uFog;uniform float uOrbitBlend;uniform float uTime;uniform float uGrade;uniform float uGrain;uniform sampler2D uSectionRoof;uniform float uWalkSection;uniform float uSectionBase;uniform float uSectionSide;uniform float uSectionStep;uniform vec3 uSectionRadial;uniform vec3 uSectionRight;uniform vec3 uSectionForward;uniform sampler2D uMaterial;uniform sampler2D uClimate;uniform float uClimateSize;uniform float uMeshFade;uniform vec4 uMouthVisual[2];uniform vec4 uMouthDirections[2];uniform vec4 uMouthCuts[2];
float h(vec3 p){p=fract(p*0.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
${caveMineralGLSL()}
${volumeFogGLSL()}
${volumeLodSeamGLSL()}
${volumePreparedMouthGLSL()}
${volumeIceSurfaceGLSL()}
${volumeLocalCameraApertureGLSL()}
${volumeStarGLSL()}
${starShadowGLSL()}
${caveHeadShadowGLSL()}
vec4 biomeClimate(vec3 n){
 vec3 a=abs(n);float face;vec2 uv;
 if(a.x>=a.y&&a.x>=a.z){face=n.x>=0.?0.:1.;uv=vec2(n.x>=0.?n.y:-n.y,n.z)/a.x;}
 else if(a.y>=a.z){face=n.y>=0.?2.:3.;uv=vec2(n.y>=0.?-n.x:n.x,n.z)/a.y;}
 else{face=n.z>=0.?4.:5.;uv=vec2(n.y,n.z>=0.?-n.x:n.x)/a.z;}
 vec2 p=clamp(uv*.5+.5,0.,1.)*(uClimateSize-1.)+vec2(.5);
 return texture2D(uClimate,vec2((face*uClimateSize+p.x)/(6.*uClimateSize),p.y/uClimateSize));
}
// Orbit uses the very same climate map and relief mesh, but not subpixel
// local material noise, local lamps or gameplay shadow maps.
float orbitalNoise(vec3 p){
 vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);
}
vec3 orbitalSurface(vec3 radial){
 vec4 field=biomeClimate(radial);vec3 climate=field.rgb;
 float garden=smoothstep(.52,.72,climate.r),crystal=(1.-garden)*smoothstep(.52,.72,climate.g),basalt=(1.-garden-crystal)*smoothstep(.45,.65,climate.b);
 vec3 base=garden*vec3(.23,.32,.28)+crystal*vec3(.29,.27,.34)+basalt*vec3(.35,.28,.25)+(1.-garden-crystal-basalt)*vec3(.35,.33,.29);
 float relief=clamp((field.a*255.-128.)/135.,-1.,1.);
 float texture1=orbitalNoise(vWorld*.012),texture2=orbitalNoise(vWorld*.042),texture3=orbitalNoise(vWorld*.095);
 float variation=(texture1-.5)*.11+(texture2-.5)*.062+(texture3-.5)*.027+relief*.045;
 float incidence=dot(radial,uStar),day=smoothstep(-.23,.25,incidence),sun=max(0.,incidence);
 float limb=pow(1.-clamp(dot(radial,-uView),0.,1.),3.);
 return (base+vec3(variation))*(.29+.48*day+.29*sun)+uAir*(.16+.2*day)*limb;
}
void main(){
 if(uOrbitBlend>=.85&&uMode>.5&&uMode<1.5){vec3 c=orbitalSurface(normalize(vWorld));gl_FragColor=vec4(floor(clamp(c,0.,1.)*128.)/128.,1.);return;}
 if(uMode<.5&&uOrbitBlend>.50&&smoothstep(.50,.85,uOrbitBlend)>h(floor(vWorld/3.2)))discard;
 if(uMode>1.5&&(uCutaway<.48||uDepth<50.))discard;
 // The physical walk aperture is prewarmed earlier; bring its cap into
 // view as the higher roof opens, avoiding a disconnected hard slice.
 if(uMode>1.5&&uWalkSection>.5&&smoothstep(.48,.70,uCutaway)<h(floor(vWorld/3.2)))discard;
 // The deep cut cap covers most pixels, but pure sealed rock is deliberately
 // exactly the same dark as the sky. Skip triplanar textures and all 8 lights
 // on these pixels instead of shading an invisible plane.
 if(uMode>1.5&&uCutaway>.92&&length(vWorld)<2882.&&uGrade<.5&&uGrain<.5&&((vColor.r<.018&&uWalkSection<.5)||distance(vWorld,uPlayer)>=mix(350.,500.,uWalkSection))){
  gl_FragColor=vec4(floor(vec3(.054,.049,.075)*96.)/96.,1.);return;
 }
 // The far globe remains a continuous backdrop except where the complete
 // near mouth patch is ready. Remove its coarse plug there in both color
 // and depth, leaving the actual terrain and entrance geometry untouched.
 if(uCameraMask.w>=1.&&volumeCameraConnected(vWorld)<.5)discard;
 if(uMode<1.5&&uCameraAperture.w>0.&&volumeLocalCameraAperture(vWorld)>h(floor(vWorld/3.2)))discard;
 if(uMode>.5&&uMode<1.5){if(volumePreparedMouthCoverage(vWorld)>.5)discard;}
 if(uMode>0.5&&uMode<1.5&&uCutaway>.92)discard;
 // The distant surface darkens continuously during the transition. Do not
 // perforate the entire terrain into noisy holes while the roof is opening.
 if(uMode<.5&&uWalkSection<.5&&uCutaway>.97&&distance(vWorld,uPlayer)>345.){gl_FragColor=vec4(floor(vec3(.054,.049,.075)*96.)/96.,1.);return;}
 if(uMode<.5&&uCutaway>.06&&uWalkSection<.5&&uMeshFade<.999&&distance(vWorld,uPlayer)>190.0&&h(floor(vWorld/3.2))>uMeshFade)discard;
 vec3 n=normalize(vNormal),radial=normalize(vWorld);
 // In the same continuous camera the portion of the roof that would
 // cover the character is opened as a visual section, not as excavated rock.
 // Keep the rear and lower walls, so the passage is readable in all yaws.
 float height=length(vWorld)-length(uSectionCenter)-dot(vWorld-uSectionCenter,uCutSlope)-clamp(dot(vWorld-uSectionCenter,uCutRear),0.,100.)*.26;
 float front=clamp(-dot(vWorld-uPlayer,uView)/100.0,0.0,1.0);
 float roof=uRoof;
 float walkCoverage=1.;float walkOpening=1.;
 if(uWalkSection>.5){
  float d=dot(vWorld,uSectionRadial);
  vec2 chart=vec2(dot(vWorld,uSectionRight),dot(vWorld,uSectionForward))/max(1.,d)*uSectionBase/uSectionStep;
  vec2 uv=chart/uSectionSide+vec2(.5);
  vec4 field=texture2D(uSectionRoof,uv);
  float radialRoof=uSectionBase+2.*(field.r*255.-127.);
  walkCoverage=field.g*step(0.,uv.x)*step(uv.x,1.)*step(0.,uv.y)*step(uv.y,1.);walkOpening=field.b;
  height=length(vWorld)-radialRoof;roof=0.;
 }
 // Most sealed rock is invisible. Only the real cap adjoining a connected
 // walkable chamber receives a short textured shale shoulder.
 if(uMode>1.5&&uWalkSection>.5&&uCutaway>.92&&uGrade<.5&&uGrain<.5&&walkCoverage<.025&&vColor.r<.018&&distance(vWorld,uPlayer)>250.){
  gl_FragColor=vec4(floor(vec3(.054,.049,.075)*96.)/96.,1.);return;
 }
 // Advance a real section boundary down through the rock. Only the narrow
 // edge of that boundary is feathered, never the whole visible surface.
 float connectedBlend=smoothstep(${WALK_MASK_START},${WALK_MASK_FULL},uCutaway);
 float roofEnd=mix(.88,${WALK_ROOF_END},uWalkSection);
 float clipRoof=roof+300.*(1.-smoothstep(.10,roofEnd,uCutaway));
 float fade=smoothstep(clipRoof-4.,clipRoof+5.,height)*step(.06,uCutaway);
 if(uWalkSection>.5&&uMode<.5&&walkCoverage<.025&&connectedBlend>h(floor(vWorld/3.2)))discard;
 if(uMode<1.5&&uCutaway>.06&&((uCutaway>.92&&height>roof+.5)||(uCutaway<=.92&&fade>h(floor(vWorld/3.2)))))discard;
 float radialLight=0.76+0.24*max(0.0,dot(n,radial));
 float diffuse=0.63+0.37*max(0.0,dot(n,normalize(vec3(-0.3,-0.5,0.9))));
 float shade=floor(diffuse*18.0)/18.0;
 vec3 weight=pow(abs(n),vec3(3.0));weight/=max(.001,weight.x+weight.y+weight.z);
 vec3 texPoint=floor(vWorld/1.8)*1.8/460.8;
 vec3 detail;
 if(weight.x>.86)detail=texture2D(uMaterial,texPoint.yz).rgb;
 else if(weight.y>.86)detail=texture2D(uMaterial,texPoint.xz).rgb;
 else if(weight.z>.86)detail=texture2D(uMaterial,texPoint.xy).rgb;
 else detail=texture2D(uMaterial,texPoint.yz).rgb*weight.x+texture2D(uMaterial,texPoint.xz).rgb*weight.y+texture2D(uMaterial,texPoint.xy).rgb*weight.z;
 // At grazing angles a close texel can cover dozens of screen pixels.
 // Keep world-anchored pixel coordinates but soften its contrast there;
 // never stretch/rotate a texture in screen-space or remove the real wall.
 float texelPixels=1.8*uScale/max(1.,mix(uCameraDistance,vDistance,uPerspective));
 float nearTexture=smoothstep(4.,15.,texelPixels);
 float grain=(detail.r-.5)*.49*mix(1.,.34,nearTexture)+(h(floor(vWorld/3.2))-.5)*.013;
 float nominalDepth=max(0.0,3072.0-length(vWorld));
 // The installed exterior is opaque. Never dissolve between surfaces of
 // different heights: that exposes alternating light and dark facets.
 // The coarse fallback is retained until real triangles cover the pixel.

 // The scene-depth/LOD mask above deliberately matches the Phaser depth
 // prepass. For optics and material, however, use local physical relief:
 // a valley below nominal sea radius is still exterior, not a cave.
 vec4 climateField=biomeClimate(radial);float depth=max(0.,3072.+climateField.a*255.-128.-length(vWorld));
 float underground=smoothstep(35.0,190.0,depth);
 // Freshly exposed steep rock, including open pits, is not a painted
 // extension of the biome's topsoil. Real geometry and material remain.
 float exposedRock=smoothstep(5.,30.,depth)*(1.-smoothstep(.38,.85,dot(n,radial)));
 float rockMaterial=max(underground,exposedRock*.72);
 // Distinct mineral and moisture fields break the uniform purple plane.
 // Stable XYZ fields follow the actual terrain through every rotation.
 float broad=sin(dot(vWorld,vec3(.006,.004,.007)))*cos(dot(vWorld,vec3(.003,-.008,.005)));
 vec3 climate=climateField.rgb;float damp=climate.r,mineral=climate.g;
 float garden=smoothstep(.57,.67,damp),crystal=(1.-garden)*smoothstep(.57,.67,mineral),basalt=(1.-garden-crystal)*smoothstep(.50,.60,climate.b),salts=1.-garden-crystal-basalt;
 vec3 surface=garden*vec3(.19,.255,.24)+crystal*vec3(.245,.224,.30)+basalt*vec3(.285,.219,.213)+salts*vec3(.28,.275,.257);
 // Rock hues follow the measured surface climate, actual depth and
 // geology already attached to the physical triangles. Preserve a
 // muted rock palette; warmer root walls, cool deeper mineral stone.
 float roots=(1.-smoothstep(130.,330.,depth))*smoothstep(.48,.73,damp);
 float deepQuartz=smoothstep(530.,920.,depth);
 vec3 rock=mix(vec3(.253,.239,.271),vec3(.275,.265,.255),roots*.80);
 rock=mix(rock,vec3(.211,.236,.297),deepQuartz*.85);
 // vColor is real material from volumeGeology, not a random decoration.
 if(uMode<.5)rock=mix(rock,vColor*.37+vec3(.055),.20);

 float veins=sin(depth*.09+sin(dot(vWorld,vec3(.024,.014,.017)))*1.6);
 float strata=smoothstep(.72,.95,veins);
 vec3 base=mix(surface,rock,rockMaterial)+vec3(.028,.019,.027)*broad;
 // Material accents appear as sparse embedded mineral grains, not large
 // flat triangular patches following the mesh tessellation.
 float speckle=smoothstep(.66,.93,h(floor(vWorld/7.0)));
 base=mix(base,vColor,(.025+.17*underground)*speckle);
 base+=underground*strata*vec3(.035,.025,.019);
 if(uMode<.5&&underground>=.015)base=caveMineralTint(base,vColor,vWorld,underground,detail.r,strata,speckle);
 // Real exposed ice cells are non-emissive, pale compact glacial slabs with
 // restrained frozen fractures. No decal or mineral glow survives a cut.
 float iceMaterial=volumeIceSurfaceMaterial(vWorld,radial,n,uMode<.5&&caveMat(vColor,vec3(.619608,.796078,.850980))?1.:0.);
 if(iceMaterial>.002){
  vec3 icePoint=floor(vWorld/2.4)*2.4;
  float wobble=sin(dot(icePoint,vec3(.071,-.046,.029)))*.26+sin(dot(icePoint,vec3(.018,.032,.069)))*.19;
  float frost=h(floor(vWorld/12.));
  float fissure=smoothstep(.90,.97,fract(dot(icePoint,vec3(.026,.041,-.028))+detail.r*.62+wobble))*smoothstep(.2,.62,frost);
  float fineIce=smoothstep(.86,.98,fract(dot(icePoint,vec3(.057,-.021,.038))+wobble*.64))*smoothstep(.44,.8,detail.r);
  vec3 ice=mix(vec3(.31,.41,.47),vec3(.54,.65,.69),smoothstep(.28,.77,detail.r)*(.72+.28*frost));
  ice=mix(ice,vec3(.19,.31,.40),fissure*.57);ice=mix(ice,vec3(.63,.75,.80),fineIce*.44);
  base=mix(base,ice,.84*iceMaterial);grain*=mix(1.,.42,iceMaterial);
 }
 float lantern=underground>.01?exp(-distance(vWorld,uPlayer)/mix(275.,405.,uWalkSection)):0.0;
 vec2 head=uMode<.5&&underground>.01?caveHeadIrradiance(vWorld,n,1.):vec2(0.);
 float headDirect=head.x,headIncidence=head.y;
 vec3 color=base*shade*radialLight*mix(1.0,.51+.49*lantern,underground)+grain;
 // Exposed entrance strata follow the *actual* tunnel direction and normal,
 // not a detached doorway sprite or an arbitrary circular decal.
 // Eroded approach and exposed bedrock, tied to each real entrance's
 // longitudinal grade and actual surface normal. Bounded before doing
 // trigonometry; unrelated terrain does not pay for this local shading.
 if(uMode<1.5&&uCutaway<.85)for(int j=0;j<2;j++){
  vec4 mouth=uMouthVisual[j],direction=uMouthDirections[j];
  vec3 offset=vWorld-mouth.xyz;float bound=mouth.w*330.;
  if(mouth.w>0.&&dot(offset,offset)<bound*bound){
   vec3 up=normalize(mouth.xyz),side=normalize(cross(up,direction.xyz));
   float along=dot(offset,direction.xyz)/mouth.w,across=abs(dot(offset,side))/mouth.w;
   float bed=smoothstep(.35,.91,dot(n,radial));
   float mouthZone=smoothstep(-145.,-65.,along)*(1.-smoothstep(148.,230.,along))*(1.-smoothstep(44.,100.,across));
   float exposed=(1.-max(0.,dot(n,radial)))*mouthZone;
   float seams=smoothstep(.57,.89,sin(dot(offset,up)*.17+sin(along*.045)*1.5+across*.045));
   // The walking ramp is weathered matte rock; a warm, textured strip
   // dissolves into the surrounding mineral ground rather than a road.
   float approach=mouthZone*(1.-smoothstep(22.,54.,across))*(1.-smoothstep(104.,157.,along))*bed;
   float chips=smoothstep(.74,.96,h(floor(vWorld/5.)))*(.4+.6*detail.r);
   color=mix(color,color*vec3(1.23,1.14,1.06)+vec3(.039,.029,.015),approach*(.58+.18*detail.r));
   color+=vec3(.037,.029,.019)*chips*approach;
   color=mix(color,color*vec3(1.35,1.23,1.12)+vec3(.038,.027,.016),exposed*.75);
   color+=exposed*seams*vec3(.075,.052,.033);
   // The deeper steep rock remains dark while the actual traversable ramp
   // retains its relief and material. This is purely local terrain colour.
   float inset=smoothstep(15.,70.,-dot(offset,up)/max(.7,direction.w))*smoothstep(35.,146.,along)*mouthZone*(1.-smoothstep(35.,70.,across));
   color=mix(color,color*vec3(.57,.62,.75)+vec3(.008,.009,.017),inset*(.74-.42*bed));
  }
 }
 // Apply the shared stellar field to reflected terrain light, before local emitters.
 // Interior walls keep their original art shading; the open cut is not a real skylight.
 float exterior=(1.-smoothstep(20.,100.,depth))*(1.-step(1.5,uMode));
 // The near lattice is a real receiver; the far proxy intentionally sits
 // slightly below the ground and may cross a coarse facet. It receives
 // object shadows, not false shadowing from its own higher-detail skin.
 if(exterior>0.){
  // Direct stellar light is quantized in .05 steps. With less than one
  // step even a fully unoccluded receiver gets exactly zero direct light;
  // nine shadow taps cannot change the result. The small safety margin
  // avoids a floating-point boundary at the first quantization step.
  float visibility=1.,direct=starDirect(radial,n,uStar);
  if(uShadowActive>=.001&&direct>=${VOLUME_STAR_DIRECT_MIN.toFixed(5)}){
   float terrainShadowWeight=0.;vec3 shadowReceiver=vWorld;
   if(uMode<.5)terrainShadowWeight=1.-volumeLodEdgeBlend(vWorld)*.78;
   else shadowReceiver=mix(vWorld,radial*max(length(vWorld),3072.+climateField.a*255.-128.),1.-smoothstep(.43,.88,vColor.b));
   visibility=starShadowVisibilityFiltered(shadowReceiver,n,terrainShadowWeight);
  }
  color=mix(color,color*starTerrainLight(radial,uStar,direct*visibility)/max(.48,shade),exterior);
 }
 // Coloured micro-art remains crisp, but gentle in underground stone.
 if(uMode>.5&&uMode<1.5){float inset=smoothstep(.43,.88,vColor.b);color=mix(color,color*vec3(.58,.63,.74)+vec3(.008,.009,.015),inset*.78);}
 color+=(detail-vec3(detail.r))*(.51-.25*rockMaterial)*mix(1.,.28,nearTexture);
 float lowerShade=clamp((3072.0-length(vWorld))/54.0,-.8,1.0);
 color+=vec3(.016,.022,.028)*max(0.0,-lowerShade)*(1.0-underground);
 // Broad indirect cave visibility remains, but the near warm reflection
 // follows the helmet and is blocked by actual solid rock, not the cutaway.
 color+=underground*lantern*vec3(.075,.054,.039)+underground*headDirect*vec3(.27,.196,.132);
 float wall=1.-abs(dot(n,radial));
 color+=underground*lantern*wall*(.22+.78*strata)*vec3(.046,.032,.022)+underground*headDirect*wall*vec3(.068,.045,.025);
 // Ground above and below the same actor has restrained warm/cool cues;
 // terrain normals still supply the actual wall and incline silhouette.
 if(uWalkSection>.5&&uMode<.5){
  float rise=clamp((length(vWorld)-length(uPlayer))/105.,-1.,1.);
  color+=lantern*(max(0.,rise)*vec3(.032,.014,.002)+max(0.,-rise)*vec3(.001,.013,.029));
  // A brighter upper wall edge and darker floor junction make slopes
  // legible without flattening the cavern or adding an artificial grid.
  color+=lantern*wall*(.38+.42*headIncidence)*vec3(.059,.045,.031);
  // A connected route reads as a warm mineral floor, bounded by much
  // steeper cooler walls. These cues are attached to true triangle normals
  // and radial height, not arrows, screen-space decals or a false floor.
  float tilt=clamp(dot(n,radial),0.,1.);float floorLight=smoothstep(.57,.91,tilt);
  float lowerEdge=1.-smoothstep(-10.,55.,length(vWorld)-length(uPlayer));
  color+=lantern*floorLight*vec3(.034,.025,.013);
  color-=lantern*(1.-floorLight)*lowerEdge*vec3(.022,.018,.012);
  color-=lantern*wall*max(0.,-rise)*vec3(.018,.012,.008);
  color=mix(color,mix(vec3(.054,.049,.075),color,smoothstep(.02,.85,walkCoverage)),connectedBlend);
 }

 // Don't let unlit independent tunnels sparkle around the active passage.
 // Near physical walls remain textured; the hidden distance merges with sky.
 if(uMode<.5&&uCutaway>.50){
  float unlit=max(smoothstep(235.,420.,distance(vWorld,uPlayer))*smoothstep(.32,.89,uCutaway),fade*.65);
  if(uWalkSection>.5)unlit=max(.20*smoothstep(250.,550.,distance(vWorld,uPlayer)),(1.-walkCoverage)*.9*connectedBlend);
  color=mix(color,vec3(.054,.049,.075),unlit);
 }
 if(uMode<1.5&&uCutaway>.10){
  float sectionShade=smoothstep(clipRoof-58.,clipRoof+4.,height)*smoothstep(.10,.70,uCutaway);
  color=mix(color,vec3(.054,.049,.075),sectionShade*.86);
 }
 for(int i=0;i<8;i++){if(i>=uLightCount)break;float d=distance(vWorld,uLights[i])/max(1.0,uLightRadius[i]);float light=exp(-d*d*1.7)*uLightStrength[i],incidence=max(0.,dot(n,normalize(uLights[i]-vWorld)));color+=light*uLightColor[i]*mix(1.,.48+.52*incidence,underground);}
 // All exterior emitters share one physical, continuously sampled light
 // field. No nearest-light cutoff and no projected flat screen glows.
 if(uSurfaceLightActive>.5&&uMode<1.5){float facing=dot(radial,uSurfaceLightRadial);if(facing>.01){vec2 uv=vec2(dot(radial,uSurfaceLightRight),dot(radial,uSurfaceLightForward))*uSurfaceLightRadius/(facing*uSurfaceLightSpan)+.5;
  if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.)color+=texture2D(uSurfaceLightField,uv).rgb*(1.-smoothstep(.08,.94,uCutaway))*(1.-underground*.8);}}
 if(uMode>1.5){
  float edge=smoothstep(mix(185.,330.,uWalkSection),mix(350.,520.,uWalkSection),distance(vWorld,uPlayer));
  // Cut rock has a narrow, textured shale lip at true air/solid intersections.
  float rim=clamp(vColor.r,0.,1.);
  // Solid beyond the readable wall lip is darkness, not a second fake floor.
  // Retain a true textured stone rim at the opening, with taller rear walls.
  float lip=smoothstep(.02,.85,rim);
  float shoulder=0.;
  if(uWalkSection>.5){
   lip*=smoothstep(.10,.65,walkCoverage);
   // The connected walk mask's dilated band is already computed from
   // physical floor connectivity, not a circle near the player. Keep only
   // a restrained secondary layer of the genuine cut rock.
   shoulder=smoothstep(.04,.77,walkCoverage)*(1.-smoothstep(.10,.85,walkOpening));
   lip=max(lip,shoulder*.73);
  }
  vec3 dark=vec3(.054,.049,.075);
  // Nearby solid beyond the passage is a dark section of rock, not an
  // empty sky rectangle. Keep its relief subdued and fade the actual cap
  // smoothly into the remote darkness without exposing disconnected air.
  float nearRock=(1.-smoothstep(100.,250.,distance(vWorld,uPlayer)))*(1.-walkOpening);
  vec3 darkRock=vec3(.084,.085,.101)+grain*.23+(detail-vec3(detail.r))*.13+strata*vec3(.010,.008,.004);
  dark=mix(dark,darkRock,nearRock*.82);
  vec3 shale=mix(vec3(.225,.216,.239),rock,.37)+grain*.68;
  shale*=mix(1.0,.76,front*.65);
  shale+=shoulder*strata*vec3(.024,.017,.010);
  color=mix(dark,shale,lip*.94);
  color+=lip*strata*vec3(.025,.018,.012);
  color=mix(color,dark,edge);
  // The cut cap is behind the retained roof until it is physically exposed.
  // A second screen-wide dissolve would show black speckling over the slope.
 }
 // Natural low ground is still exterior, not an underground stratum.
 float atmosphere=0.;if(uMode<=1.5&&uFog>0.)atmosphere=worldAtmosphere(uPlayer,vWorld,uCutaway,uTime)*uFog;

 if(uMode>.5&&uMode<1.5)color=mix(color,vec3(.054,.049,.075),smoothstep(.06,.68,uCutaway));
 if(uGrade>.5){float l=dot(color,vec3(.2126,.7152,.0722));color=mix(color,mix(vec3(l),color,1.08)+vec3(-.012,.013,.024)*(1.-smoothstep(.12,.52,l))+vec3(.026,.010,-.014)*smoothstep(.32,.75,l),.85);}
 if(uGrain>.5)color+=(h(vec3(floor(gl_FragCoord.xy*.5),0.))-.5)*.021;
 // Add the same air-light as the sprites after surface lighting/material.
 color=mix(color,uAir,atmosphere);
 if(uOrbitBlend>0.&&uMode>.5&&uMode<1.5)color=mix(color,orbitalSurface(radial),smoothstep(.42,.85,uOrbitBlend));
 if(uCameraMask.w>0.)color=mix(color,vec3(.075,.072,.089),smoothstep(80.,128.,distance(vWorld,uCameraAperture.xyz)));
 gl_FragColor=vec4(floor(clamp(color,0.0,1.0)*96.0)/96.0,1.0);
}`;
const skyVertex=`attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0.9999,1.0);}`;
const skyFragment=`precision highp float;varying vec2 v;uniform float underground,uFog,uScale,uDistance,uPerspective,uRadius,uTime,uStarPhase,uOrbitBlend,uLocalView;uniform vec3 uEye,uView,uRight,uUp,uStar,uAir;uniform vec2 uSize;
${volumeFogGLSL()}
${volumeStarGLSL()}
float skyHash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
// Six inertial celestial faces with sparse, deterministically placed stars.
// This is an original procedural sky, not a camera-space noise texture.
vec3 distantStars(vec3 direction){
 float cs=cos(uStarPhase),sn=sin(uStarPhase);vec3 d=vec3(direction.x*cs-direction.z*sn,direction.y,direction.z*cs+direction.x*sn),a=abs(d);vec2 uv;float face;
 if(a.x>=a.y&&a.x>=a.z){face=d.x>=0.?0.:1.;uv=vec2(d.x>=0.?d.y:-d.y,d.z)/a.x;}
 else if(a.y>=a.z){face=d.y>=0.?2.:3.;uv=vec2(d.y>=0.?-d.x:d.x,d.z)/a.y;}
 else{face=d.z>=0.?4.:5.;uv=vec2(d.y,d.z>=0.?-d.x:d.x)/a.z;}
 vec2 cell=(uv*.5+.5)*128.,id=floor(cell);float choose=skyHash(vec3(id,face+17.));if(choose<.985)return vec3(0.);
 vec2 p=fract(cell)-(.18+.64*vec2(skyHash(vec3(id+vec2(13.,7.),face)),skyHash(vec3(id+vec2(4.,39.),face))));
 float bright=skyHash(vec3(id+vec2(63.,12.),face)),radius=.073+.09*bright,star=1.-smoothstep(radius*.55,radius+.065,length(p));
 return star*(.20+.47*bright)*mix(vec3(.69,.78,1.),vec3(1.,.88,.69),skyHash(vec3(id+vec2(31.,-16.),face)));
}
void main(){
 if(uLocalView>.5){float grit=skyHash(vec3(floor(gl_FragCoord.xy*.5),0.));vec3 c=vec3(.075,.072,.089)+(grit-.5)*.015;gl_FragColor=vec4(floor(clamp(c,0.,1.)*96.)/96.,1.0);return;}
 if(underground>=.95){gl_FragColor=vec4(floor(vec3(.054,.049,.075)*96.)/96.,1.0);return;}
 // The hybrid terrain camera supplies its actual parallax ray for the
 // atmospheric limb, while distant celestial objects have an angular FOV.
 vec3 offset=(uRight*v.x*uSize.x+uUp*v.y*uSize.y)/(2.*uScale),origin=uEye+offset*uDistance*(1.-uPerspective),ray=normalize(uView+offset*uPerspective),celestialRay=normalize(uView+offset),radial=normalize(uEye);
 float t=max(0.,-dot(origin,ray)),altitude=max(0.,length(origin+ray*t)-uRadius),limb=exp(-altitude/210.);
 float day=starDay(radial,uStar),horizon=exp(-abs(dot(celestialRay,radial))*5.2),elevation=dot(radial,uStar);
 vec3 zenith=mix(vec3(.024,.033,.062),vec3(.078,.105,.15),day),horizonColor=uAir*mix(.68,.92,day);
 // No screen-horizontal gradient. The apparent optical thickness rises
 // toward the actual radial horizon. The sun's forward scattering follows
 // its own physical angular direction, even while the player orbits.
 vec3 c=mix(zenith,horizonColor,horizon*.60);
 c=mix(c,uAir,clamp(limb*.78,0.,.92)*uFog);
 float st=max(0.,-dot(uEye,celestialRay)),toward=dot(celestialRay,uStar),visible=step(uRadius-30.,length(uEye+celestialRay*st));
 float solarWarm=1.-smoothstep(.015,.42,elevation);vec3 sunTint=mix(vec3(.97,.91,.76),vec3(1.,.53,.29),solarWarm);
 float glow=pow(max(0.,toward),160.)*.27*visible,disk=smoothstep(.99965,.99987,toward)*visible;
 float scatter=pow(max(0.,toward),9.)*.055*day*(.2+.8*horizon)*uFog;
 c+=sunTint*(glow+disk)+vec3(.57,.40,.29)*scatter;
 float night=mix(1.-smoothstep(.04,.57,day),.85,uOrbitBlend);if(night>.004&&visible>.5)c+=distantStars(celestialRay)*night*visible*(1.-limb*.82*uFog)*(1.-horizon*.45);
 float d=smoothstep(.15,.95,underground);c=mix(c,vec3(.054,.049,.075),d);gl_FragColor=vec4(floor(clamp(c,0.,1.)*96.)/96.,1.0);}`;
export function volumeTerrainShaderSources(){return {terrain:{vertex,fragment},sky:{vertex:skyVertex,fragment:skyFragment}};}
function shader(gl,t,s){const a=gl.createShader(t);gl.shaderSource(a,s);gl.compileShader(a);if(!gl.getShaderParameter(a,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(a));return a;}
export function farPlanetMesh(world,steps=56){return mouthAwareFarMesh(world,steps);}
export function localVolumeChunkIds(position,radius=1){
 const center=position.map(v=>Math.floor(v/VOLUME_CHUNK)),ids=[];
 for(let z=-radius;z<=radius;z++)for(let y=-radius;y<=radius;y++)for(let x=-radius;x<=radius;x++){
  const a=[center[0]+x,center[1]+y,center[2]+z],p=a.map(v=>(v+.5)*VOLUME_CHUNK);ids.push({id:a.join(':'),distance:vlength(vsub(p,position))});
 }
 return ids.sort((a,b)=>a.distance-b.distance).slice(0,DESIRED_MESHES).map(v=>v.id);
}
// Preserve a full local ring and spend the remaining mesh budget on the
// physical camera's real first-hit walls, not remote surface-mouth patches.
export function volumeCaveStreamingPlan(position,camera,patch=[],budget=64){
 const ordered=new Set([volumeChunkKey(position),volumeChunkKey(camera.eye)]);
 for(const id of patch.slice(0,24))if(ordered.size<budget)ordered.add(id);
 for(const id of localVolumeChunkIds(position))if(ordered.size<budget)ordered.add(id);
 for(const id of localVolumeChunkIds(position,2))if(ordered.size<budget)ordered.add(id);
 return [...ordered];
}
// A bounded ring of actual surface cells covers likely future low-angle
// camera headings before the player drags the mouse. Only CPU mesh data
// is warmed here; GPU buffers are uploaded on demand.
export function volumePreviewWarmIds(world,position,limit=160){
 const cell=position.map(v=>Math.floor(v/VOLUME_CHUNK)),ids=[];
 for(let z=-5;z<=5;z++)for(let y=-5;y<=5;y++)for(let x=-5;x<=5;x++){
  const a=[cell[0]+x,cell[1]+y,cell[2]+z],p=a.map(v=>(v+.5)*VOLUME_CHUNK),dist=vlength(vsub(p,position));
  if(dist>1550||Math.abs(volumeDepth(world,p))>VOLUME_CHUNK*.85)continue;
  ids.push({id:a.join(':'),dist});
 }
 return ids.sort((a,b)=>a.dist-b.dist).slice(0,limit).map(a=>a.id);
}
// The low-angle camera can see foreground ground several chunks away
// from the player. Prepare those actual surface chunks, not just a sphere
// centred on the actor, before dissolving the coarse relief at its edge.
export {volumeCameraGroundChunkIds};
// Excavated surface chunks must not disappear from the actual mesh just
// because the player walks away. A distant visible pit is not represented
// by the immutable planet proxy. Prioritize only visible changed cells
// near the skin, and a radial guard on either side of the real surface.
export function volumeVisibleEditedChunks(world,camera,position,limit=12){
 if(!camera||camera.interior||camera.cutaway>.06||!world.editChunks.size)return [];
 const visible=[];
 for(const id of world.editChunks.keys()){
  const cell=volumeEditedSurfaceCell(world,id),dist=vlength(vsub(cell.center,position));
  if(dist>1600||Math.abs(cell.depth)>VOLUME_CHUNK*.85)continue;
  const n=cell.normal,surface=cell.surface,point=cell.point,q=projectPlanetPoint(camera,point);
  if(!q||vdot(n,vsub(camera.eye,point))<-80)continue;
  const margin=VOLUME_CHUNK*q.scale*.9;
  if(q.x<-margin||q.x>camera.width+margin||q.y<-margin||q.y>camera.height+margin)continue;
  visible.push({id,dist,n,surface,screen:Math.hypot(q.x-camera.width/2,q.y-camera.height/2)});
 }
 visible.sort((a,b)=>a.screen-b.screen||a.dist-b.dist||a.id.localeCompare(b.id));
 const out=new Set();
 for(const a of visible){const ids=[a.id,volumeChunkKey(vscale(a.n,a.surface+32)),volumeChunkKey(vscale(a.n,a.surface-32))],b=editedVolumeBounds(world,a.id);
  if(b){const lo=b.min.map(n=>Math.floor(n/VOLUME_CHUNK)),hi=b.max.map(n=>Math.floor(n/VOLUME_CHUNK));for(let z=lo[2];z<=hi[2];z++)for(let y=lo[1];y<=hi[1];y++)for(let x=lo[0];x<=hi[0];x++)ids.push([x,y,z].join(':'));}
  for(const id of ids)if(out.size<limit)out.add(id);
 }
 return [...out];
}
export const VOLUME_MOUTH_CUT=190;
export function volumeMouthPatchIds(center,radius=VOLUME_MOUTH_CUT+12){
 const cell=center.map(v=>Math.floor(v/VOLUME_CHUNK)),ids=[];
 for(let z=-1;z<=1;z++)for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){
  const p=[cell[0]+x,cell[1]+y,cell[2]+z],d=Math.hypot(...p.map((n,i)=>Math.max(0,n*VOLUME_CHUNK-center[i],center[i]-(n+1)*VOLUME_CHUNK)));
  if(d<=radius)ids.push({id:p.join(':'),distance:d});
 }
 return ids.sort((a,b)=>a.distance-b.distance).map(p=>p.id);
}
export function readyMouthCut(center,ready,radius=VOLUME_MOUTH_CUT){
 let cut=radius;
 for(const id of volumeMouthPatchIds(center,radius+12)){
  if(ready(id))continue;
  const cell=id.split(':').map(Number),d=Math.hypot(...cell.map((n,i)=>Math.max(0,n*VOLUME_CHUNK-center[i],center[i]-(n+1)*VOLUME_CHUNK)));
  cut=Math.min(cut,Math.max(0,d-12));
 }
 return cut;
}
export function volumeTerrainMeshVisible(camera,center){
 const x=center[0]-camera.eye[0],y=center[1]-camera.eye[1],z0=center[2]-camera.eye[2],v=camera.view,z=x*v[0]+y*v[1]+z0*v[2],r=VOLUME_CHUNK*.88,w=camera.distance*(1-(camera.perspective??1))+Math.max(camera.near,z+r)*(camera.perspective??1),right=camera.right,up=camera.up;
 return !(z+r<camera.near||z-r>camera.far||Math.abs(x*right[0]+y*right[1]+z0*right[2])>camera.width*w/(2*camera.scale)+r||Math.abs(x*up[0]+y*up[1]+z0*up[2])>camera.height*w/(2*camera.scale)+r);
}
export function createVolumeTerrainRenderer(canvas,world){
 const gl=canvas.getContext('webgl',{alpha:false,antialias:false,powerPreference:'high-performance'});if(!gl)throw Error('Для объёмного мира нужен WebGL');
 const starShadow=createVolumeStarShadowMap(gl);let caveShadow;try{caveShadow=createVolumeCaveHeadShadow(gl);}catch(e){console.warn('Cave headlight shadow fallback',e.message);caveShadow=createCaveHeadShadowFallback(gl);}
 const billboards=createVolumeDepthBillboards(gl),oreRenderer=createVolumeOreRenderer(gl,world),particleRenderer=createVolumeParticleRenderer(gl),waterRenderer=world.riftFacility?createVolumeOreRenderer(gl,world):null;
 const program=gl.createProgram(),v=shader(gl,gl.VERTEX_SHADER,vertex),f=shader(gl,gl.FRAGMENT_SHADER,fragment);gl.attachShader(program,v);gl.attachShader(program,f);gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.deleteShader(v);gl.deleteShader(f);gl.useProgram(program);
 const sky=gl.createProgram(),sv=shader(gl,gl.VERTEX_SHADER,skyVertex),sf=shader(gl,gl.FRAGMENT_SHADER,skyFragment);gl.attachShader(sky,sv);gl.attachShader(sky,sf);gl.linkProgram(sky);gl.deleteShader(sv);gl.deleteShader(sf);const skyLoc=gl.getAttribLocation(sky,'a'),skyDepth=gl.getUniformLocation(sky,'underground'),skyU=Object.fromEntries(['Fog','Scale','Distance','Perspective','Radius','Eye','View','Right','Up','Size','Time','Star','Air','StarPhase','OrbitBlend','LocalView'].map(k=>[k,gl.getUniformLocation(sky,'u'+k)])),skyBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,skyBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
 const names=[...CAVE_HEAD_LIGHT_UNIFORMS,'StarShadow','ShadowCenter','ShadowRight','ShadowUp','ShadowStar','ShadowActive','ShadowObserver','Star','Air','WalkSection','SectionRoof','SectionBase','SectionSide','SectionStep','SectionRadial','SectionRight','SectionForward','Eye','View','Right','Up','Size','Scale','FarClip','NearClip','Perspective','CameraDistance','Player','Cut','Mode','Depth','Cutaway','CutSlope','CutRear','SectionCenter','Roof','Material','Climate','ClimateSize','IceSurface','IceRadial','IceRight','IceForward','IceRadius','IceSpan','IceMinDot','MeshFade','ChunkMin','ChunkEdgeLow','ChunkEdgeHigh','LightCount','SurfaceLightField','SurfaceLightActive','SurfaceLightRadius','SurfaceLightSpan','SurfaceLightRadial','SurfaceLightRight','SurfaceLightForward','Fog','OrbitBlend','Time','Grade','Grain'],u=Object.fromEntries(names.map(k=>[k,gl.getUniformLocation(program,'u'+k)]));
 const mouthCutLoc=gl.getUniformLocation(program,'uMouthCuts[0]'),mouthCuts=new Float32Array(8),cameraApertureLoc=gl.getUniformLocation(program,'uCameraAperture'),cameraApertureAxisLoc=gl.getUniformLocation(program,'uCameraApertureAxis'),editedChunkLoc=gl.getUniformLocation(program,'uEditedChunks[0]'),cameraMaskLoc=gl.getUniformLocation(program,'uCameraMask'),cameraMaskSampler=gl.getUniformLocation(program,'uCameraMaskTexture'),cameraMaskTexture=createVolumeCameraMaskTexture(gl);let cameraMask=null,cameraMaskPosition=null,cameraMaskRevision=-1,localParticles=new Float32Array(0);
 const mouthVisualLoc=gl.getUniformLocation(program,'uMouthVisual[0]'),mouthDirLoc=gl.getUniformLocation(program,'uMouthDirections[0]'),mouthVisual=new Float32Array(8),mouthDirections=new Float32Array(8);
 const lightLocation=gl.getUniformLocation(program,'uLights[0]'),strengthLocation=gl.getUniformLocation(program,'uLightStrength[0]'),lightPositions=new Float32Array(24),strengths=new Float32Array(8),lightColors=new Float32Array(24),lightRanges=new Float32Array(8),colorLocation=gl.getUniformLocation(program,'uLightColor[0]'),radiusLocation=gl.getUniformLocation(program,'uLightRadius[0]');
 const materialTexture=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,materialTexture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,256,256,0,gl.RGBA,gl.UNSIGNED_BYTE,createVolumeMaterialPixels(256,world.seed));gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
 const climateAtlas=createVolumeClimateAtlas(world),climateTexture=gl.createTexture();gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,climateTexture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,climateAtlas.width,climateAtlas.height,0,gl.RGBA,gl.UNSIGNED_BYTE,climateAtlas.data);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.activeTexture(gl.TEXTURE0);
 const icePatch=createVolumeIceSurfacePatch(world),iceTexture=gl.createTexture();gl.activeTexture(gl.TEXTURE0+6);gl.bindTexture(gl.TEXTURE_2D,iceTexture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,icePatch.size,icePatch.size,0,gl.RGBA,gl.UNSIGNED_BYTE,icePatch.data);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.activeTexture(gl.TEXTURE0);
 const roofTexture=gl.createTexture();gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,roofTexture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([127,0,0,255]));gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.activeTexture(gl.TEXTURE0);let roofSource=null,roofPixels=null;
 const surfaceLightTexture=gl.createTexture();gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,surfaceLightTexture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0,255]));gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.activeTexture(gl.TEXTURE0);let surfaceLightRevision=-1,surfaceLightSize=1,surfaceLightCount=0,surfaceLightUpload=0;
 const attrs=['Position','Normal','Color'].map(k=>gl.getAttribLocation(program,'a'+k));
 const buffer=(data)=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);return b;};
 const depthRegistry=createVolumeDepthMeshRegistry(),upload=m=>depthRegistry.add({count:m.positions.length/3,bytes:m.positions.byteLength+m.normals.byteLength+m.colors.byteLength,buffers:[buffer(m.positions),buffer(m.normals),buffer(m.colors)],revision:m.revision??0,connectivity:m.connectivity??null,aperture:m.aperture??null,positions:m.positions});
 const release=m=>{depthRegistry.remove(m);for(const b of m?.buffers??[])gl.deleteBuffer(b);};
 const draw=m=>{if(!m||!m.count)return;for(let i=0;i<3;i++){gl.bindBuffer(gl.ARRAY_BUFFER,m.buffers[i]);gl.enableVertexAttribArray(attrs[i]);gl.vertexAttribPointer(attrs[i],3,i===2?gl.UNSIGNED_BYTE:gl.FLOAT,i===2,0,0);}gl.drawArrays(gl.TRIANGLES,0,m.count);};
 gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.clearColor(.115,.125,.16,1);
 const terrainSync=createVolumeTerrainSyncPublisher(world),far=upload(farPlanetMesh(world)),mesh=new Map(),previewMeshes=new Map(),desired=new Set(),editedMask=createEditedVolumeMaskCache(),farReadiness=createVolumeReadinessCut(readyVolumeBackdropCut,400,false),mouthReadiness=new WeakMap();let uploadFramePeak=0,uploadFrameBytesPeak=0,uploadDeferred=0,viewPosition=null,sectionVisualPending=false,shadowRevision=0,shadowGeometry=null,shadowMeshesRevision=-1,shadowMeshes=[],activeCut=null,surfaceDepthGeometry=null;let worker=null,pending=null,previewWorker=null,previewPending=null,previewWorkerEpoch=-1,previewWorkerToken=0,scanWorker=null,scanPending=null,scanQueued=null,scanReady=null,scanWorkerEpoch=-1,scanToken=0,scanCount=0,scanDiscarded=0,scanPeak=0,previewPrepared=new Map(),warmIds=[],warmPosition=null,previewSyncCount=0,previewSyncPeak=0,previewWarmHits=0,previewMissIds=[],token=0,epoch=0,closed=false,lastCenter='',requested=0,received=0,section=null,sectionPosition=null,sectionHeight=null,sectionEpoch=-1,sectionSlope=null,sectionRear=null,sectionPreferWalk=false,ready=new Map(),lastWorkerEpoch=-1,lastPosition=null,syncMeshes=0,uploadPeak=0,sectionWorker=null,sectionPending=null,sectionReady=null,sectionToken=0,sectionWorkerEpoch=-1,mouthPatches=[],cameraPatch=[],patchCamera=null,patchMode=null,lastGrazingAt=-Infinity,editPatch=[],editPatchCamera=null,editPatchEpoch=-1;
 function install(id,result,instant=false){const retiredPreview=previewMeshes.get(id);if(retiredPreview?.source&&retiredPreview.revision===(world.revisions.get(id)??0)&&warmIds.includes(id))previewPrepared.set(id,retiredPreview.source);shadowRevision++;release(retiredPreview);previewMeshes.delete(id);release(mesh.get(id));const start=performance.now(),m=upload(result);uploadPeak=Math.max(uploadPeak,performance.now()-start);m.installedAt=instant?-Infinity:performance.now();m.center=id.split(':').map(n=>(Number(n)+.5)*VOLUME_CHUNK);mesh.set(id,m);}
 function start(){
  if(closed||pending||ready.size>=3)return;const id=[...desired].find(k=>!ready.has(k)&&(!mesh.has(k)||mesh.get(k).revision!==(world.revisions.get(k)??0)));if(!id)return;
  if(typeof Worker==='undefined'){install(id,meshVolumeChunk(world,id));return;}
  if(!worker){try{worker=new Worker(new URL('./planet-volume-worker.js',import.meta.url),{type:'module'});worker.onmessage=({data})=>{if(!pending||data.token!==pending.token)return;const old=pending;pending=null;if(data.mesh&&old.epoch===epoch&&desired.has(data.id)){data.mesh.revision=world.revisions.get(data.id)??0;ready.set(data.id,data.mesh);received++;}else if(data.error){lastWorkerEpoch=-1;console.warn('Volume chunk preparation',data.error);}start();};worker.onerror=()=>{worker?.terminate();worker=null;pending=null;lastWorkerEpoch=-1;};}catch{install(id,meshVolumeChunk(world,id));return;}}
  pending={id,token:++token,epoch};requested++;worker.postMessage({token,epoch,id,seed:world.seed,...terrainSync.payload(lastWorkerEpoch)});lastWorkerEpoch=epoch;
 }
 function warmPreview(){
  if(closed||previewPending||(!warmIds.length&&!cameraPatch.length)||typeof Worker==='undefined')return;
  const valid=id=>previewPrepared.get(id)?.revision===(world.revisions.get(id)??0);
  const missing=k=>!mesh.has(k)&&!ready.has(k)&&!previewMeshes.has(k)&&!valid(k);const id=cameraPatch.find(missing)??warmIds.find(k=>!desired.has(k)&&missing(k));if(!id)return;
  if(!previewWorker){try{previewWorker=new Worker(new URL('./planet-volume-worker.js',import.meta.url),{type:'module'});previewWorker.onmessage=({data})=>{if(!previewPending||data.token!==previewPending.token)return;const old=previewPending;previewPending=null;if(data.mesh&&old.epoch===epoch&&!mesh.has(data.id)&&!previewMeshes.has(data.id)&&(warmIds.includes(data.id)||cameraPatch.includes(data.id))){data.mesh.revision=world.revisions.get(data.id)??0;previewPrepared.set(data.id,data.mesh);while(previewPrepared.size>160)previewPrepared.delete(previewPrepared.keys().next().value);}if(data.error){previewWorker?.terminate();previewWorker=null;previewWorkerEpoch=-1;}};previewWorker.onerror=()=>{previewWorker?.terminate();previewWorker=null;previewPending=null;previewWorkerEpoch=-1;};}catch{return;}}
  previewPending={id,epoch,token:++previewWorkerToken};previewWorker.postMessage({token:previewWorkerToken,epoch,id,seed:world.seed,preview:true,...terrainSync.payload(previewWorkerEpoch)});previewWorkerEpoch=epoch;
 }
 // The streaming ray selection is also background-only. Coalesce motion
 // to the latest requested camera, keeping its prior visible region and the
 // continuous backdrop while the density worker returns. No camera delay.
 function scanGround(camera){
  scanQueued={eye:[...camera.eye],view:[...camera.view],right:[...camera.right],up:[...camera.up],width:camera.width,height:camera.height,scale:camera.scale,distance:camera.distance,perspective:camera.perspective,near:camera.near,pitch:camera.pitch,cutaway:camera.cutaway,far:camera.far,interior:Boolean(camera.interior)};
 }
 function startScan(){
  if(closed||!scanQueued||scanPending||typeof Worker==='undefined')return;
  if(!scanWorker){try{scanWorker=new Worker(new URL('./planet-volume-worker.js',import.meta.url),{type:'module'});scanWorker.onmessage=({data})=>{if(!scanPending||data.token!==scanPending.token)return;const old=scanPending;scanPending=null;if(Array.isArray(data.ids)&&old.epoch===epoch){scanReady={ids:data.ids,epoch:old.epoch,camera:old.camera};scanCount++;scanPeak=Math.max(scanPeak,data.ms??0);}if(data.error){scanWorker?.terminate();scanWorker=null;scanWorkerEpoch=-1;patchCamera=null;}};scanWorker.onerror=()=>{scanWorker?.terminate();scanWorker=null;scanPending=null;scanWorkerEpoch=-1;patchCamera=null;};}catch{patchCamera=null;return;}}
  const camera=scanQueued;scanQueued=null;scanPending={token:++scanToken,epoch,camera};scanWorker.postMessage({token:scanToken,epoch,seed:world.seed,camera,...terrainSync.payload(scanWorkerEpoch)});scanWorkerEpoch=epoch;
 }
 function safeFarCut(position){return farReadiness(position,mesh,shadowRevision,performance.now());}
 function update(position,camera=null){
  viewPosition=[...position];const center=volumeChunkKey(position),moved=!lastPosition||vlength(vsub(lastPosition,position))>64,grazing=camera&&!camera.interior&&camera.pitch<.48&&camera.cutaway<.06;
  const visibleEdits=Boolean(camera&&!camera.interior&&camera.cutaway<.06&&world.editChunks.size),editPatchChanged=visibleEdits?(!editPatchCamera||editPatchEpoch!==epoch||vlength(vsub(editPatchCamera.eye,camera.eye))>60||vdot(editPatchCamera.view,camera.view)<.984||Math.abs(editPatchCamera.scale-camera.scale)>80):Boolean(editPatchCamera);
  if(editPatchChanged){editPatch=visibleEdits?volumeVisibleEditedChunks(world,camera,position):[];editPatchCamera=visibleEdits?{eye:[...camera.eye],view:[...camera.view],scale:camera.scale}:null;editPatchEpoch=epoch;}
  if(grazing)lastGrazingAt=performance.now();
  const cave=Boolean(camera?.interior),keepPatch=Boolean(camera&&!cave&&camera.cutaway<.06&&patchCamera&&patchMode==='surface'&&performance.now()-lastGrazingAt<2000),mode=cave?'cave':grazing||keepPatch?'surface':null,scanActive=cave||grazing;
  let receivedPatch=false;
  if(mode!==patchMode){cameraPatch=[];patchCamera=null;scanQueued=null;patchMode=mode;receivedPatch=true;}
  let patchChanged=scanActive?(!patchCamera||vlength(vsub(patchCamera.eye,camera.eye))>(cave?24:60)||vdot(patchCamera.view,camera.view)<.984||Math.abs(patchCamera.scale-camera.scale)>80||Math.abs(patchCamera.width-camera.width)>20||Math.abs(patchCamera.height-camera.height)>20||vdot(patchCamera.right,camera.right)<.984||Math.abs(patchCamera.perspective-camera.perspective)>.04):Boolean(patchCamera)&&!keepPatch;
  if(scanReady&&scanActive){
   const relevant=scanReady.epoch===epoch&&(cave?volumeCaveScanRelevant(scanReady.camera,camera):volumeGroundScanRelevant(scanReady.camera,camera));
   if(relevant){cameraPatch=cave?[...new Set([...scanReady.ids,...cameraPatch])].slice(0,24):scanReady.ids;receivedPatch=true;}
   else{scanDiscarded++;if(!scanQueued&&!scanPending)patchChanged=true;}
   scanReady=null;
  }else if(scanReady&&!keepPatch){scanReady=null;scanDiscarded++;}
  if(patchChanged){if(scanActive){if(typeof Worker==='undefined'){cameraPatch=cave?volumeCameraCaveChunkIds(world,camera):volumeCameraGroundChunkIds(world,camera);receivedPatch=true;}else scanGround(camera);patchCamera={eye:[...camera.eye],view:[...camera.view],right:[...camera.right],scale:camera.scale,width:camera.width,height:camera.height,perspective:camera.perspective};}else{cameraPatch=[];patchCamera=null;scanQueued=null;receivedPatch=true;}}
  if(center!==lastCenter||moved||receivedPatch||editPatchChanged){lastCenter=center;lastPosition=[...position];desired.clear();const budget=cave?64:grazing||keepPatch?56:DESIRED_MESHES;
   // In a physical cave a missing visible rock mesh looks exactly like sky.
   // Preserve the player's centre, then first-hit walls/camera eye and the
   // complete near neighbourhood, before optional distant surface mouths.
   if(cave){for(const id of volumeCaveStreamingPlan(position,camera,cameraPatch,budget))desired.add(id);}
   else for(const id of localVolumeChunkIds(position))desired.add(id);
   for(const id of editPatch)if(desired.size<budget||desired.has(id))desired.add(id);
   for(const id of cameraPatch)if(desired.size<budget||desired.has(id))desired.add(id);
   mouthPatches=[...world.entrances,...(world.riftFacility?.entrances??[])].map(m=>({center:m.tunnel[1],distance:vlength(vsub(m.surface,position))})).filter(m=>m.distance<2200).sort((a,b)=>a.distance-b.distance).slice(0,2);
   for(const patch of mouthPatches)for(const id of volumeMouthPatchIds(patch.center))if(desired.size<budget||desired.has(id))desired.add(id);
   if(!cave)for(const id of localVolumeChunkIds(position,2))if(desired.size<budget)desired.add(id);
   for(const id of ready.keys())if(!desired.has(id))ready.delete(id);
   // Retain the previous neighbourhood until replacement is ready; evict
   // only remote buffers beyond the hard budget, never at the cell seam.
   if(mesh.size>MAX_MESHES){const old=[...mesh.entries()].filter(([id])=>!desired.has(id)).sort((a,b)=>a[1].installedAt-b[1].installedAt);while(mesh.size>MAX_MESHES&&old.length){const [id,m]=old.shift();release(m);mesh.delete(id);shadowRevision++;}}
  }
  if(camera&&!camera.interior&&volumeDepth(world,position)<70){if(!warmPosition||vlength(vsub(warmPosition,position))>96){warmPosition=[...position];warmIds=volumePreviewWarmIds(world,position);for(const id of previewPrepared.keys())if(!warmIds.includes(id))previewPrepared.delete(id);}}else{warmPosition=null;warmIds=[];}
  // Cover newly visible surface chunks with a cached coarse
  // density mesh while the worker builds the full lattice. Preview buffers
  // never qualify as full readiness or cut away the coarse planet backdrop.
  // Cold cells keep the continuous globe until the worker replies; camera
  // motion must not execute a costly density mesh on the main thread.
  const previewWanted=new Set((grazing?cameraPatch:[]).filter(id=>!mesh.has(id)&&desired.has(id)));
  // Keep recent previews across rapid orbit changes instead of destroying
  // and synchronously rebuilding the same foreground cells every turn.
  for(const [id,m] of previewMeshes)if(m.revision!==(world.revisions.get(id)??0)){release(m);previewMeshes.delete(id);}
  for(const id of previewWanted){const cached=previewMeshes.get(id);if(cached){previewMeshes.delete(id);previewMeshes.set(id,cached);}}
  for(const [id,m] of previewMeshes){if(previewMeshes.size<=32)break;if(!previewWanted.has(id)){if(m.source&&warmIds.includes(id)&&m.revision===(world.revisions.get(id)??0))previewPrepared.set(id,m.source);release(m);previewMeshes.delete(id);}}
  // The full synchronous fallback for the actor is a correctness guard;
  // explicitly account for it before opportunistic transfers. Full worker
  // results have priority over preview buffers, and only one of each may be
  // uploaded per frame. The old loop could upload an entire warmed ring at once.
  const budget=createVolumeTerrainUploadBudget(),next=nextVolumeTerrainReady(ready,desired,center);
  if(!mesh.has(center)&&next?.[0]!==center){syncMeshes++;const m=meshVolumeChunk(world,center);install(center,m,true);budget.record('full',m);}
  else if(next){const [id,m]=next;ready.delete(id);install(id,m,id===center||mesh.has(id)||previewWanted.has(id));budget.record('full',m);if(previewWanted.has(id))previewWarmHits++;}
  for(const id of previewWanted){
   if(mesh.has(id)||previewMeshes.has(id)||ready.has(id))continue;const prepared=previewPrepared.get(id);let result;
   if(prepared?.revision===(world.revisions.get(id)??0)){if(!budget.permits('preview',prepared)){uploadDeferred++;continue;}result=prepared;previewPrepared.delete(id);previewWarmHits++;}
   else{if(!previewMissIds.includes(id)){previewMissIds.push(id);if(previewMissIds.length>24)previewMissIds.shift();}if(typeof Worker!=='undefined')continue;if(!budget.permits('preview',{})){uploadDeferred++;continue;}const t=performance.now();result=meshVolumeChunk(world,id,{preview:true});previewSyncCount++;previewSyncPeak=Math.max(previewSyncPeak,performance.now()-t);}
   const m=upload(result);m.source=result;m.installedAt=-Infinity;m.center=id.split(':').map(n=>(Number(n)+.5)*VOLUME_CHUNK);previewMeshes.set(id,m);budget.record('preview',result);
  }
  const transferStats=budget.metrics;uploadFramePeak=Math.max(uploadFramePeak,transferStats.count);uploadFrameBytesPeak=Math.max(uploadFrameBytesPeak,transferStats.bytes);
  for(const [id,m] of previewMeshes){if(previewMeshes.size<=32)break;if(!previewWanted.has(id)){if(m.source&&warmIds.includes(id)&&m.revision===(world.revisions.get(id)??0))previewPrepared.set(id,m.source);release(m);previewMeshes.delete(id);}}
  if(mesh.size>MAX_MESHES){const old=[...mesh.entries()].filter(([id])=>!desired.has(id));while(mesh.size>MAX_MESHES&&old.length){const [id,m]=old.shift();release(m);mesh.delete(id);shadowRevision++;}}
  while(previewPrepared.size>160)previewPrepared.delete(previewPrepared.keys().next().value);
  start();if(!cave)warmPreview();if(scanActive)startScan();
 }
 const localSectionVisible=point=>caveSectionLocalFallback(point,viewPosition,{loaded:p=>mesh.has(volumeChunkKey(p)),visible:(a,b)=>lineClearVolume(world,vadd(a,vscale(vnorm(a),16)),b)});
 return {
  update,
  terrainPacket(from){return {epoch,...terrainSync.payload(from)};},
  excavated(ids,{reset=false}={}){
   epoch++;terrainSync.note(epoch,ids,{reset});patchCamera=null;scanQueued=null;scanReady=null;
   // Preserve the installed complete shell until a replacement is ready.
   // Deleting an edited adjacent chunk made a whole rectangular void during
   // each brush pulse. Rebuild the nearest changed mesh synchronously when
   // necessary; the worker prioritizes all remaining changed meshes.
   for(const id of ids){ready.delete(id);previewPrepared.delete(id);if(previewMeshes.has(id)){release(previewMeshes.get(id));previewMeshes.delete(id);}}
   const nearest=[...ids].filter(id=>desired.has(id)).sort((a,b)=>{const d=id=>vlength(vsub(id.split(':').map(n=>(Number(n)+.5)*VOLUME_CHUNK),viewPosition??lastPosition??[0,0,world.radius]));return d(a)-d(b);});
   const immediate=ids.length<=8?nearest:nearest.slice(0,1);
   // One small hand excavation can touch several lattice neighbours. Swap
   // all its visible dirty chunks in the same frame so no old flat sheet
   // remains across the new opening. Large remote industrial edits stay
   // on the bounded worker path.
   for(const id of immediate){install(id,meshVolumeChunk(world,id),true);syncMeshes++;}
   for(const id of nearest.slice(immediate.length).reverse()){desired.delete(id);const rest=[...desired];desired.clear();desired.add(id);for(const k of rest)desired.add(k);}
   start();
  },
  render(camera,position,lights=[],decor=[],surfaceField=null,ores=[],particles=null,water=[],casters=null){
   if(closed)return;viewPosition=[...position];const orbit=camera.orbitBlend??0,orbitOnly=orbit>=.85,depth=volumeDepth(world,position),lamp=camera.headlamp??resolveVolumeHeadlamp(world,position,camera,depth),lightSource=lamp.source,headActive=lamp.active,headShadowActive=lamp.shadowActive;
   gl.depthRange(0,1);caveShadow?.update(lightSource,mesh.values(),shadowRevision,headShadowActive&&!orbitOnly);starShadow.update(position,camera.starDirection??VOLUME_STAR_INITIAL,mesh.values(),shadowRevision,volumeStarShadowStrength(camera,depth,position),casters);gl.viewport(0,0,canvas.width,canvas.height);
   gl.clearColor(depth>80?.055:.115,depth>80?.052:.125,depth>80?.078:.16,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.disable(gl.DEPTH_TEST);gl.useProgram(sky);gl.bindBuffer(gl.ARRAY_BUFFER,skyBuffer);gl.enableVertexAttribArray(skyLoc);gl.vertexAttribPointer(skyLoc,2,gl.FLOAT,false,0,0);gl.uniform1f(skyDepth,Math.max(0,Math.min(1,depth/100)));gl.uniform1f(skyU.Fog,camera.fog===false?0:1);gl.uniform1f(skyU.OrbitBlend,orbit);gl.uniform1f(skyU.LocalView,camera.localAperture?.radius>0?1:0);gl.uniform3fv(skyU.Star,camera.starDirection??VOLUME_STAR_INITIAL);gl.uniform1f(skyU.StarPhase,camera.starPhase??0);gl.uniform3fv(skyU.Air,camera.starAir??[.223,.271,.314]);gl.uniform1f(skyU.Scale,camera.scale);gl.uniform1f(skyU.Distance,camera.distance);gl.uniform1f(skyU.Perspective,camera.perspective??1);gl.uniform1f(skyU.Radius,world.radius);gl.uniform1f(skyU.Time,camera.atmosphereTime??0);gl.uniform3fv(skyU.Eye,camera.eye);gl.uniform3fv(skyU.View,camera.view);gl.uniform3fv(skyU.Right,camera.right);gl.uniform3fv(skyU.Up,camera.up);gl.uniform2f(skyU.Size,camera.width,camera.height);gl.drawArrays(gl.TRIANGLES,0,3);gl.enable(gl.DEPTH_TEST);gl.useProgram(program);
   bindStarShadowUniforms(gl,u,starShadow);bindCaveHeadLighting(gl,u,caveShadow,headActive?lightSource:null,camera.headForward);
   gl.uniform3fv(u.Star,camera.starDirection??VOLUME_STAR_INITIAL);gl.uniform3fv(u.Air,camera.starAir??[.223,.271,.314]);
   gl.uniform3fv(u.Eye,camera.eye);gl.uniform3fv(u.View,camera.view);gl.uniform3fv(u.Right,camera.right);gl.uniform3fv(u.Up,camera.up);gl.uniform2f(u.Size,camera.width,camera.height);gl.uniform1f(u.Scale,camera.scale);gl.uniform1f(u.FarClip,camera.far);gl.uniform1f(u.NearClip,camera.near);gl.uniform1f(u.Perspective,camera.perspective??1);gl.uniform1f(u.CameraDistance,camera.distance);gl.uniform3fv(u.Player,position);gl.uniform1f(u.Depth,depth);gl.uniform1f(u.Cutaway,camera.interior?0:(camera.cutaway??0));gl.uniform3fv(u.CutSlope,camera.cutSlope??[0,0,0]);gl.uniform3fv(u.CutRear,camera.cutRear??[0,0,0]);
   lightPositions.fill(0);strengths.fill(0);lightColors.fill(0);lightRanges.fill(1);
   for(let i=0;i<Math.min(8,lights.length);i++){lightPositions.set(lights[i].position,i*3);strengths[i]=lights[i].strength;lightColors.set(lights[i].color??[.12,.078,.038],i*3);lightRanges[i]=lights[i].radius??75;}
   gl.uniform3fv(lightLocation,lightPositions);gl.uniform1fv(strengthLocation,strengths);gl.uniform3fv(colorLocation,lightColors);gl.uniform1fv(radiusLocation,lightRanges);gl.uniform1f(u.Grade,camera.grade?1:0);gl.uniform1f(u.Grain,camera.grain?1:0);gl.uniform1i(u.LightCount,Math.min(8,lights.length));gl.uniform1f(u.Fog,camera.fog===false?0:1-orbit);gl.uniform1f(u.OrbitBlend,orbit);gl.uniform1f(u.Time,camera.atmosphereTime??0);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,materialTexture);gl.uniform1i(u.Material,0);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,climateTexture);gl.uniform1i(u.Climate,1);gl.uniform1f(u.ClimateSize,climateAtlas.size);gl.activeTexture(gl.TEXTURE0+6);gl.bindTexture(gl.TEXTURE_2D,iceTexture);gl.uniform1i(u.IceSurface,6);gl.uniform3fv(u.IceRadial,icePatch.radial);gl.uniform3fv(u.IceRight,icePatch.right);gl.uniform3fv(u.IceForward,icePatch.forward);gl.uniform1f(u.IceRadius,icePatch.radius);gl.uniform1f(u.IceSpan,icePatch.span);gl.uniform1f(u.IceMinDot,icePatch.minDot);gl.activeTexture(gl.TEXTURE0);gl.uniform1f(u.MeshFade,1);
   gl.uniform1i(u.SurfaceLightField,3);gl.uniform1f(u.SurfaceLightActive,surfaceField?.count?1:0);surfaceLightCount=surfaceField?.count??0;
   if(surfaceField?.count){const {frame,pixels,size,revision}=surfaceField;gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,surfaceLightTexture);if(surfaceLightRevision!==revision){const started=performance.now();if(size!==surfaceLightSize){gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,pixels);surfaceLightSize=size;}else gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,size,size,gl.RGBA,gl.UNSIGNED_BYTE,pixels);surfaceLightRevision=revision;surfaceLightUpload=performance.now()-started;}gl.uniform1f(u.SurfaceLightRadius,frame.radius);gl.uniform1f(u.SurfaceLightSpan,frame.span);gl.uniform3fv(u.SurfaceLightRadial,frame.radial);gl.uniform3fv(u.SurfaceLightRight,frame.right);gl.uniform3fv(u.SurfaceLightForward,frame.forward);gl.activeTexture(gl.TEXTURE0);}

   const cut=camera.interior?0:(camera.cutaway??0),depthMeshes=[],desiredHeight=cut<.03?430:Math.max(26,(depth+60)*(1-cut)+26*cut);
   fillVolumeMouthVisual(world,position,mouthVisual,mouthDirections);gl.uniform4fv(mouthVisualLoc,mouthVisual);gl.uniform4fv(mouthDirLoc,mouthDirections);
   // The optional notebook may request the same survey in the background;
   // never draw that section or apply its aperture to the physical view.
   const surveyCut=camera.interior&&camera.notebook?(camera.cutaway??0):cut;
   const surveyHeight=surveyCut<.03?430:Math.max(26,(depth+60)*(1-surveyCut)+26*surveyCut);
   const sectionView=volumeSectionViewDecision(surveyCut,camera.interior&&!camera.notebook?0:(camera.cutTarget??surveyCut),depth);
   if(sectionView.preparing){
    if(sectionReady){const data=sectionReady;sectionReady=null;if(data.epoch===epoch&&vlength(vsub(data.position,position))<96){release(section);section=upload(data.mesh);sectionPosition=data.position;sectionHeight=data.height;sectionEpoch=data.epoch;sectionSlope=data.slope;sectionRear=data.rear??[0,0,0];sectionPreferWalk=Boolean(data.preferWalk);}}
    const needs=!section||sectionEpoch!==epoch||vlength(vsub(sectionPosition,position))>24||(!section.aperture?.roof&&(Math.abs(surveyHeight-sectionHeight)>7||(sectionView.preferWalk&&!sectionPreferWalk)||vlength(vsub(sectionSlope,camera.cutSlope??[0,0,0]))>.075||vlength(vsub(sectionRear??[0,0,0],camera.cutRear??[0,0,0]))>.23));
    if(needs&&!sectionPending){
     if(!sectionWorker&&typeof Worker!=='undefined')try{
      sectionWorker=new Worker(new URL('./volume-section-worker.js',import.meta.url),{type:'module'});
      sectionWorker.onmessage=({data})=>{if(data.token!==sectionPending)return;sectionPending=null;if(data.mesh)sectionReady=data;else if(data.error)sectionWorkerEpoch=-1;};
      sectionWorker.onerror=()=>{sectionWorker?.terminate();sectionWorker=null;sectionPending=null;sectionWorkerEpoch=-1;};
     }catch{}
     if(sectionWorker){sectionPending=++sectionToken;sectionWorker.postMessage({token:sectionPending,epoch,seed:world.seed,position:[...position],height:surveyHeight,preferWalk:sectionView.preferWalk,slope:camera.cutSlope??[0,0,0],rear:camera.cutRear??[0,0,0],...terrainSync.payload(sectionWorkerEpoch)});sectionWorkerEpoch=epoch;}
     else{release(section);section=upload(meshVolumeSection(world,position,surveyHeight,{radius:512,step:16,preferWalk:sectionView.preferWalk,slope:camera.cutSlope??[0,0,0],rear:camera.cutRear??[0,0,0]}));sectionPosition=[...position];sectionHeight=surveyHeight;sectionEpoch=epoch;sectionSlope=[...(camera.cutSlope??[0,0,0])];sectionRear=[...(camera.cutRear??[0,0,0])];sectionPreferWalk=sectionView.preferWalk;}
    }
   }else {if(section){release(section);section=null;}sectionReady=null;sectionPreferWalk=false;}
   const activeSection=!camera.interior&&section&&sectionView.active;activeCut={ready:Boolean(activeSection),aperture:activeSection?section.aperture:null,center:[...(activeSection?sectionPosition:position)],height:activeSection?sectionHeight:desiredHeight,slope:[...(activeSection?sectionSlope:(camera.cutSlope??[0,0,0]))],rear:[...(activeSection?(sectionRear??[0,0,0]):(camera.cutRear??[0,0,0]))]};gl.uniform3fv(u.SectionCenter,activeSection?sectionPosition:position);gl.uniform1f(u.Roof,activeSection?sectionHeight:desiredHeight);gl.uniform3fv(u.CutSlope,activeSection?sectionSlope:(camera.cutSlope??[0,0,0]));gl.uniform3fv(u.CutRear,activeSection?(sectionRear??[0,0,0]):(camera.cutRear??[0,0,0]));
   const aperture=activeSection?section.aperture:null,walk=Boolean(aperture?.roof),sectionPreparing=caveSectionPreparing(cut,depth,aperture,Boolean(activeSection));sectionVisualPending=sectionPreparing;
   gl.uniform1f(u.WalkSection,walk?1:0);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,roofTexture);gl.uniform1i(u.SectionRoof,2);
   if(walk){if(roofSource!==aperture){const rgba=new Uint8Array(aperture.roof.length*4);for(let i=0;i<aperture.roof.length;i++){rgba[i*4]=aperture.roof[i];rgba[i*4+2]=aperture.mask[i]?255:0;rgba[i*4+3]=255;
     if(aperture.mask[i])rgba[i*4+1]=255;else{const x=i%aperture.side,y=Math.floor(i/aperture.side);for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const nx=x+dx,ny=y+dy;if(nx>=0&&ny>=0&&nx<aperture.side&&ny<aperture.side&&aperture.mask[ny*aperture.side+nx])rgba[i*4+1]=Math.max(rgba[i*4+1],Math.hypot(dx,dy)<=1.5?220:70);}}
    }gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,aperture.side,aperture.side,0,gl.RGBA,gl.UNSIGNED_BYTE,rgba);roofSource=aperture;roofPixels=rgba;}
    gl.uniform1f(u.SectionBase,aperture.base);gl.uniform1f(u.SectionSide,aperture.side);gl.uniform1f(u.SectionStep,aperture.step);gl.uniform3fv(u.SectionRadial,aperture.radial);gl.uniform3fv(u.SectionRight,aperture.right);gl.uniform3fv(u.SectionForward,aperture.forward);}
   gl.activeTexture(gl.TEXTURE0);
   const mouthNow=performance.now();mouthCuts.fill(0);for(let i=0;i<mouthPatches.length;i++){const m=mouthPatches[i];let readiness=mouthReadiness.get(m);if(!readiness){readiness=createVolumeReadinessCut(readyMouthCut);mouthReadiness.set(m,readiness);}const cut=readiness(m.center,mesh,shadowRevision,mouthNow);m.cut=cut;mouthCuts.set([...m.center,cut],i*4);}gl.uniform4fv(mouthCutLoc,mouthCuts);const editedChunks=editedMask(world,mesh,position,epoch+':'+shadowRevision,8,editPatch);gl.uniform4fv(editedChunkLoc,editedChunks);const cameraAperture=volumeLocalCameraApertureUniforms(camera);gl.uniform4fv(cameraApertureLoc,cameraAperture.center);gl.uniform4fv(cameraApertureAxisLoc,cameraAperture.axis);
   const localCut=cameraAperture.center[3]>0;
   if(localCut&&(!cameraMask||!cameraMaskPosition||vlength(vsub(cameraMaskPosition,position))>32||cameraMaskRevision!==epoch)){cameraMaskPosition=[...position];cameraMaskRevision=epoch;cameraMask=createVolumeCameraMask(world,camera.localAperture.center);}
   const activeCameraMask=localCut?cameraMask:null;cameraMaskTexture.bind(activeCameraMask,cameraMaskLoc,cameraMaskSampler);
   const actualFarCut=safeFarCut(position);if(depth<100||(camera.interior&&depth<145)||(!camera.interior&&(camera.cutaway??0)<.1)){gl.uniform1f(u.Mode,1);gl.uniform1f(u.Cut,actualFarCut);gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);
    // Coarse backdrop remains outside the proven near-mesh ball; both
    // color and depth discard its plug above excavated local terrain.
    gl.depthRange(...volumeBackdropDepthRange(camera));try{draw(far);}finally{gl.depthRange(0,1);}depthMeshes.push({positions:far.positions,mode:1,fade:1});gl.disable(gl.CULL_FACE);}
   if(orbitOnly){surfaceDepthGeometry=null;return;}
   gl.uniform1f(u.Mode,0);const now=performance.now(),showPreview=Boolean(cameraPatch.length&&!camera.interior&&camera.pitch<.48&&camera.cutaway<.06),neighborReady=id=>{const n=mesh.get(id)??(showPreview?previewMeshes.get(id):null);return n?Math.min(1,(now-n.installedAt)/400):0;};for(const [id,m] of [...mesh,...(showPreview?previewMeshes:[])]){
    if(!volumeTerrainMeshVisible(camera,m.center))continue;
    const fade=Math.min(1,(now-m.installedAt)/400),seam=volumeLodSeam(id,neighborReady);gl.uniform1f(u.MeshFade,fade);gl.uniform3fv(u.ChunkMin,seam.min);gl.uniform3fv(u.ChunkEdgeLow,seam.low);gl.uniform3fv(u.ChunkEdgeHigh,seam.high);draw(m);depthMeshes.push({positions:m.positions,mode:0,fade,seam});
   }gl.uniform1f(u.MeshFade,1);
   if(activeSection){gl.uniform1f(u.Mode,2);draw(section);depthMeshes.push({positions:section.positions,mode:2,fade:1});}
   const stellarFrame=starShadow.frame;
   if(!stellarFrame){if(shadowGeometry?.active!==false)shadowGeometry={revision:shadowRevision,meshes:[],casters:null,active:false,strength:0,frame:null};}
   else if(shadowGeometry?.frame!==stellarFrame){if(shadowMeshesRevision!==shadowRevision){shadowMeshesRevision=shadowRevision;shadowMeshes=[...mesh.values()].map(m=>({positions:m.positions,center:m.center}));}shadowGeometry={revision:shadowRevision,meshes:shadowMeshes,casters,active:true,strength:starShadow.strength,frame:stellarFrame};}else shadowGeometry.strength=starShadow.strength;
   surfaceDepthGeometry=camera.interior||cut<.35||activeSection&&cut>.48?{depth,renderCutaway:cut,cut:actualFarCut,roof:activeCut.height,center:activeCut.center,slope:activeCut.slope,rear:activeCut.rear,mouthCuts,editedChunks,cameraAperture,cameraMask:activeCameraMask,meshes:depthMeshes,ores:sectionPreparing?[]:ores,cave:Boolean(camera.interior)||cut>=.35,walk:walk?{aperture,pixels:roofPixels}:null}:null;
   if(orbit<.62)oreRenderer.render(camera,position,sectionPreparing?[]:activeCameraMask?ores.filter(p=>volumeCameraMaskContains(activeCameraMask,p.point??p.vertices.subarray(0,3))):ores,surfaceField,surfaceLightTexture,true,false,starShadow,headActive?lightSource:null,caveShadow);
   if(orbit<.62)billboards.render(camera,sectionPreparing?[]:activeCameraMask?decor.filter(p=>volumeCameraMaskContains(activeCameraMask,p.point)):cut>=.76&&depth>45?decor.filter(p=>p.sectionAperture===aperture&&p.sectionCamera===camera?p.sectionRootVisible:aperture?.mask?sectionApertureVisible(aperture,camera.eye,p.point,true):localSectionVisible(p.point)):decor,headActive?lightSource:null,caveShadow);
   if(orbit<.62)waterRenderer?.render(camera,position,sectionPreparing?[]:water,surfaceField,surfaceLightTexture,false,true,starShadow,headActive?lightSource:null,caveShadow);
   let shownParticles=particles;if(activeCameraMask&&particles?.count){const size=particles.count*VOLUME_PARTICLE_STRIDE;if(localParticles.length<size)localParticles=new Float32Array(size);let count=0;for(let i=0;i<particles.count;i++){const k=i*VOLUME_PARTICLE_STRIDE;if(volumeCameraMaskContains(activeCameraMask,particles.data.subarray(k,k+3))){localParticles.set(particles.data.subarray(k,k+VOLUME_PARTICLE_STRIDE),count*VOLUME_PARTICLE_STRIDE);count++;}}shownParticles={...particles,count,data:localParticles.subarray(0,count*VOLUME_PARTICLE_STRIDE)};}
   if(orbit<.62)particleRenderer.render(camera,position,sectionPreparing?null:shownParticles,canvas.height/camera.height,surfaceField,surfaceLightTexture,lights,headActive?lightSource:null,caveShadow);

  },
  get activeCut(){return activeCut;},get shadowGeometry(){return shadowGeometry;},get surfaceDepthGeometry(){return surfaceDepthGeometry;},isDepthMeshLive:data=>depthRegistry.has(data),
  get geometryRevision(){return shadowRevision;},get aperture(){return activeCut?.aperture??null;},get notebookAperture(){return section?.aperture??null;},get sectionReady(){return Boolean(activeCut?.ready);},
  isSectionVisible(point,camera,requireOpening=false){
   if(camera.interior)return mesh.has(volumeChunkKey(point));
   const cut=camera.cutaway??0,aperture=activeCut?.aperture,depth=viewPosition?volumeDepth(world,viewPosition):0;
   if(caveSectionMaskMissing(cut,depth,aperture))return (!requireOpening||Boolean(activeCut?.ready))&&localSectionVisible(point);
   return cut<(aperture?.roof ? .56 : .70)||!aperture||sectionApertureVisible(aperture,camera.eye,point,requireOpening);
  },
  get metrics(){return {terrainSync:terrainSync.metrics,sectionVisualPending,starShadow:starShadow.metrics,caveShadow:caveShadow?.metrics??null,chunks:mesh.size,foregroundChunks:cameraPatch.length,foregroundReady:cameraPatch.filter(id=>mesh.has(id)).length,foregroundPreview:previewMeshes.size,previewPrepared:previewPrepared.size,previewWarmHits,previewSyncCount,previewSyncPeak,previewMissIds:[...previewMissIds],scanCount,scanDiscarded,scanPeak,editedVisible:editPatch.length,editedVisibleReady:editPatch.filter(id=>mesh.has(id)&&mesh.get(id).revision===(world.revisions.get(id)??0)).length,requested,received,syncMeshes,uploadPeak,uploadFramePeak,uploadFrameBytesPeak,uploadDeferred,surfaceLightCount,surfaceLightUpload,sectionConnectivity:section?.connectivity??null,depthBillboards:billboards.metrics,ore:oreRenderer.metrics,particles:particleRenderer.metrics,water:waterRenderer?.metrics??{cells:0,triangles:0,drawCalls:0,bytes:0},mouthCuts:mouthPatches.map(p=>({distance:p.distance,cut:p.cut??0})),backdropCut:surfaceDepthGeometry?.cut??0,triangles:[...mesh.values()].reduce((n,m)=>n+m.count/3,0),bytes:[...mesh.values()].reduce((n,m)=>n+m.bytes,far.bytes),gl:gl.getError()};},
  destroy(){closed=true;starShadow.destroy();caveShadow?.destroy();billboards.destroy();cameraMaskTexture.destroy();oreRenderer.destroy();particleRenderer.destroy();waterRenderer?.destroy();worker?.terminate();previewWorker?.terminate();scanWorker?.terminate();sectionWorker?.terminate();for(const m of mesh.values())release(m);for(const m of previewMeshes.values())release(m);release(far);release(section);gl.deleteTexture(materialTexture);gl.deleteTexture(climateTexture);gl.deleteTexture(iceTexture);gl.deleteTexture(roofTexture);gl.deleteTexture(surfaceLightTexture);gl.deleteBuffer(skyBuffer);gl.deleteProgram(sky);gl.deleteProgram(program);}
 };
}
