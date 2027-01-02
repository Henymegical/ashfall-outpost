import {volumeClipDepthGLSL} from './volume-projection-depth.js';
import {caveHeadShadowGLSL,bindCaveHeadLighting,CAVE_HEAD_LIGHT_UNIFORMS} from './volume-cave-head-shadow.js';
import {volumeStarGLSL} from './volume-star-visual.js';
import {VOLUME_STAR_INITIAL} from '../shared/simulation/volume-star-light.js';
import {volumeFogGLSL} from './volume-distance-fog.js';
import {VOLUME_PARTICLE_LIMIT,VOLUME_PARTICLE_STRIDE} from './volume-particle-pool.js';
const vertex=`
attribute vec3 aPosition,aColor;attribute vec4 aMaterial;attribute float aSeed,aLayer;
uniform vec3 uEye,uView,uRight,uUp;
uniform vec2 uSize;uniform float uScale,uNear,uFar,uDistance,uPerspective,uPixelRatio,uPointMax,uInterior;
varying vec3 vWorld,vColor;varying vec4 vMaterial;varying float vSeed,vLayer;
${volumeClipDepthGLSL}
void main(){
 vec3 r=aPosition-uEye;float z=dot(r,uView),w=mix(uDistance,z,uPerspective);
 gl_Position=vec4(dot(r,uRight)*2.*uScale/uSize.x,dot(r,uUp)*2.*uScale/uSize.y,volumeClipZ(z,w,uNear,uFar,uDistance,uPerspective,0.),w);
 // The seed needs a resolvable core in the reduced-resolution world buffer.
 float minimum=aMaterial.z>6.5?2.1:1.;
 // The interior lens can pass close to real floating spores. Their screen
 // footprint stays restrained rather than becoming large luminous squares.
 float kind=aMaterial.z,quietSeed=step(.5,kind)*(1.-step(1.5,kind))+step(5.5,kind);
 float interiorLimit=mix(13.,6.5,clamp(quietSeed,0.,1.))*uPixelRatio;
 gl_PointSize=clamp(aMaterial.x*uScale/max(1.,w)*uPixelRatio,minimum,mix(uPointMax,max(minimum,min(uPointMax,interiorLimit)),uInterior));
 vWorld=aPosition;vColor=aColor;vMaterial=aMaterial;vSeed=aSeed;vLayer=aLayer;
}`;
const fragment=`
precision highp float;varying vec3 vWorld,vColor;varying vec4 vMaterial;varying float vSeed,vLayer;
uniform vec3 uStar,uAir,uPlayer,uFieldRadial,uFieldRight,uFieldForward;uniform float uCut,uTime,uFog,uFieldActive,uFieldRadius,uFieldSpan;
uniform sampler2D uField; uniform vec3 uLights[8],uLightColor[8];uniform float uLightRadius[8],uLightStrength[8];uniform int uLightCount;
${volumeFogGLSL()}
${volumeStarGLSL()}
${caveHeadShadowGLSL()}
void main(){
 // A distinct silhouette for each physical effect, not a circular texture
 // tiled over the screen. All shapes have zero coverage at their borders.
 float kind=vMaterial.z,age=vMaterial.w;vec2 p=(gl_PointCoord-.5)*2.;
 float angle=vSeed*6.283+age*1.7,c=cos(angle),s=sin(angle);vec2 q=mat2(c,-s,s,c)*p;
 float d=length(p),alpha=0.;vec3 color=vColor;
 if(kind<.5){ // airborne dust: broken, soft wisp
  alpha=(1.-smoothstep(.26,.97,d))*(.75+.25*sin(q.x*4.+q.y*3.+vSeed));
 }else if(kind<1.5){ // drifting alien spore: tiny bright seed and faint shell
  alpha=.47*(1.-smoothstep(.15,.92,d))+.53*(1.-smoothstep(.10,.43,abs(q.x)+abs(q.y)));
  color*=1.08+.08*sin(age*12.+vSeed);
 }else if(kind<2.5){ // spark: narrow golden shard
  alpha=(1.-smoothstep(.12,.95,abs(q.x)*2.5+abs(q.y)*.8));
  color*=1.25;
 }else if(kind<3.5){ // hot exhaust: soft irregular pixel-dithered cloud
  float edge=d+.09*sin(q.x*10.+vSeed)*cos(q.y*7.-vSeed);
  alpha=(1.-smoothstep(.04,.91,edge))*(.72+.28*cos(q.x*4.+q.y*2.+vSeed));
  color*=.85+.22*(1.-age);
 }else if(kind<4.5){ // actual ore chip: planar faceted silhouette
  alpha=1.-smoothstep(.74,.97,abs(q.x)*.9+abs(q.y));
  color*=q.x+q.y>.0?1.19:.76;
 }else if(kind<5.5){ // ember: fading bright glint
  alpha=.38*(1.-smoothstep(.1,.94,d))+.62*(1.-smoothstep(.08,.38,abs(q.x)+abs(q.y)));
  color*=1.3-.35*age;
 }else if(kind<6.5){ // ionized crystal dust: small quiet glimmer
  alpha=(1.-smoothstep(.10,.93,abs(q.x)+abs(q.y)))*(.65+.35*sin(age*15.+vSeed));
  color*=1.13;
 }else{ // local pollen: distinct solid pixel core, softly fading seed edge
  float seed=1.-smoothstep(.42,.84,abs(q.x)*.82+abs(q.y));
  float shell=1.-smoothstep(.25,.97,d);
  alpha=.78*seed+.22*shell;
  color=mix(color,vec3(.86,.91,.79),.28*seed);
 }
 float transition=smoothstep(.08,.94,uCut),visibility=mix((1.-transition)*(1.-smoothstep(.25,.75,uCut)),transition,vLayer);float opacity=alpha*vMaterial.y*(1.-smoothstep(.88,1.,d))*visibility;if(opacity<.004)discard;
 // Dust and condensate pick up the same physical light field as the rock.
 vec3 localLight=vec3(0.);
 if(uFieldActive>.5){vec3 n=normalize(vWorld);float f=dot(n,uFieldRadial);
  if(f>.01){vec2 uv=vec2(dot(n,uFieldRight),dot(n,uFieldForward))*uFieldRadius/(f*uFieldSpan)+.5;
   if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.)localLight+=texture2D(uField,uv).rgb;}}
 for(int i=0;i<8;i++){if(i>=uLightCount)break;float d=distance(vWorld,uLights[i])/max(1.,uLightRadius[i]);localLight+=exp(-d*d*2.35)*uLightStrength[i]*uLightColor[i];}
 if(vLayer<.5&&(kind<.5||(kind>3.5&&kind<4.5)||kind>6.5))color*=starObjectTint(normalize(vWorld),uStar,uCut);
 // Dust, pollen and mineral chips scatter only existing direct light.
 // Sparks and glowing spores keep their own emissions; no new emitters.
 if(vLayer>.5&&uHeadActive>.5&&(kind<.5||(kind>3.5&&kind<4.5)||kind>6.5)){
  float head=caveHeadIrradiance(vWorld,normalize(vWorld),0.).x;
  localLight+=vec3(.14,.098,.053)*head;
 }
 color+=localLight*1.15;opacity=min(1.,opacity*(1.+max(localLight.r,max(localLight.g,localLight.b))*.6));
 float fog=worldAtmosphere(uPlayer,vWorld,uCut,uTime)*uFog;
 color=mix(color,uAir,fog);opacity*=1.-fog*.5;
 gl_FragColor=vec4(floor(clamp(color,0.,1.)*96.)/96.,opacity);
}`;
function compile(gl,type,source){const sh=gl.createShader(type);gl.shaderSource(sh,source);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));return sh;}
export function createVolumeParticleRenderer(gl){
 const program=gl.createProgram(),vs=compile(gl,gl.VERTEX_SHADER,vertex),fs=compile(gl,gl.FRAGMENT_SHADER,fragment);gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);gl.deleteShader(vs);gl.deleteShader(fs);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 const attrs=['Position','Color','Material','Seed','Layer'].map(k=>gl.getAttribLocation(program,'a'+k)),uniform=Object.fromEntries([...CAVE_HEAD_LIGHT_UNIFORMS,'Eye','View','Right','Up','Size','Scale','Near','Far','Distance','Perspective','Player','Cut','Fog','Time','Star','Air','PixelRatio','PointMax','Interior','Field','FieldActive','FieldRadius','FieldSpan','FieldRadial','FieldRight','FieldForward','LightCount'].map(k=>[k,gl.getUniformLocation(program,'u'+k)]));
 const lightU=Object.fromEntries(['Lights','LightColor','LightRadius','LightStrength'].map(k=>[k,gl.getUniformLocation(program,'u'+k+'[0]')])),lightPositions=new Float32Array(24),lightColors=new Float32Array(24),lightRadii=new Float32Array(8),lightStrengths=new Float32Array(8);
 const buffer=gl.createBuffer(),pointMax=Math.min(48,gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1]);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,VOLUME_PARTICLE_LIMIT*VOLUME_PARTICLE_STRIDE*4,gl.DYNAMIC_DRAW);
 let metrics={drawn:0,drawCalls:0,bytes:0,submissionMs:0};
 return {
  render(camera,position,batch,pixelRatio=1,field=null,fieldTexture=null,lights=[],headSource=null,caveShadow=null){
   const started=performance.now(),count=Math.min(VOLUME_PARTICLE_LIMIT,batch?.count??0);metrics={drawn:count,caveCount:batch?.caveCount??0,surfaceCount:batch?.surfaceCount??0,drawCalls:0,bytes:count*VOLUME_PARTICLE_STRIDE*4,submissionMs:0};if(!count)return;
   const u=uniform;gl.useProgram(program);bindCaveHeadLighting(gl,u,caveShadow,headSource,camera.headForward);gl.uniform3fv(u.Eye,camera.eye);gl.uniform3fv(u.View,camera.view);gl.uniform3fv(u.Right,camera.right);gl.uniform3fv(u.Up,camera.up);gl.uniform2f(u.Size,camera.width,camera.height);gl.uniform1f(u.Scale,camera.scale);gl.uniform1f(u.Near,camera.near);gl.uniform1f(u.Far,camera.far);gl.uniform1f(u.Distance,camera.distance);gl.uniform1f(u.Perspective,camera.perspective??1);gl.uniform3fv(u.Player,position);gl.uniform1f(u.Cut,camera.cutaway??0);gl.uniform1f(u.Fog,camera.fog===false?0:1);gl.uniform1f(u.Time,camera.atmosphereTime??0);gl.uniform3fv(u.Star,camera.starDirection??VOLUME_STAR_INITIAL);gl.uniform3fv(u.Air,camera.starAir??[.223,.271,.314]);gl.uniform1f(u.PixelRatio,pixelRatio);gl.uniform1f(u.PointMax,pointMax);gl.uniform1f(u.Interior,camera.interior?1:0);
   gl.uniform1i(u.Field,3);gl.uniform1f(u.FieldActive,field?.count&&fieldTexture?1:0);
   if(field?.count&&fieldTexture){const f=field.frame;gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,fieldTexture);gl.uniform1f(u.FieldRadius,f.radius);gl.uniform1f(u.FieldSpan,f.span);gl.uniform3fv(u.FieldRadial,f.radial);gl.uniform3fv(u.FieldRight,f.right);gl.uniform3fv(u.FieldForward,f.forward);gl.activeTexture(gl.TEXTURE0);}
   const lc=Math.min(8,lights.length);for(let i=0;i<lc;i++){const l=lights[i];lightPositions.set(l.position,i*3);lightColors.set(l.color??[.14,.11,.08],i*3);lightRadii[i]=l.radius??45;lightStrengths[i]=l.strength??0;}
   gl.uniform1i(u.LightCount,lc);gl.uniform3fv(lightU.Lights,lightPositions);gl.uniform3fv(lightU.LightColor,lightColors);gl.uniform1fv(lightU.LightRadius,lightRadii);gl.uniform1fv(lightU.LightStrength,lightStrengths);
   gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferSubData(gl.ARRAY_BUFFER,0,batch.data);
   const widths=[3,3,4,1,1],offsets=[0,12,24,40,44];for(let i=0;i<attrs.length;i++){gl.enableVertexAttribArray(attrs[i]);gl.vertexAttribPointer(attrs[i],widths[i],gl.FLOAT,false,VOLUME_PARTICLE_STRIDE*4,offsets[i]);}
   gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(false);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.drawArrays(gl.POINTS,0,count);
   for(const a of attrs)gl.disableVertexAttribArray(a);gl.disable(gl.BLEND);gl.depthMask(true);metrics.drawCalls=1;metrics.submissionMs=performance.now()-started;
  },get metrics(){return metrics;},destroy(){gl.deleteBuffer(buffer);gl.deleteProgram(program);}
 };
}
