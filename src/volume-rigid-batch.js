import {volumeClipDepthGLSL} from './volume-projection-depth.js';
import {localSurfaceLightGLSL,localLampFacingGLSL,bindLocalSurfaceLight} from './volume-surface-light-field.js';
import {starShadowGLSL,bindStarShadowUniforms} from './volume-star-shadow-map.js';
import {volumeBodyNormals,starBodyNormalGLSL} from './volume-star-normals.js';
import {volumeStarGLSL} from './volume-star-visual.js';
import {VOLUME_STAR_INITIAL} from '../shared/simulation/volume-star-light.js';
import {buildingMeshModel,buildingMechanismModel} from './building-mesh-models.js';
import {createVolumePixelDepthLayer,volumePixelStep} from './volume-pixel-depth-layer.js';

const STRIDE=15;
// Static machinery keeps identical world transforms, fade and fog even while
// the view turns. Do not resubmit those instance records to the driver.
export function volumeRigidUploadChanged(previous,count,data,nextCount){
 if(count!==nextCount||!previous||previous.length<nextCount*STRIDE)return true;
 const n=nextCount*STRIDE;for(let i=0;i<n;i++)if(previous[i]!==data[i])return true;
 return false;
}
const vertex=`precision highp float;
attribute vec3 aPosition,aNormal,aOrigin,aX,aY,aZ;attribute vec4 aColor;attribute vec3 aFadeFog;
uniform vec3 uEye,uView,uRight,uUp,uStar;uniform vec2 uSize;uniform float uScale,uNear,uFar,uDistance,uPerspective,uBias,uShadowActive;
varying vec4 vColor;varying float vFog,vDay,vLampFacing;varying vec3 vWorld,vNormal,vMaterialColor;
${volumeStarGLSL()}
${starBodyNormalGLSL}
${localLampFacingGLSL()}
${volumeClipDepthGLSL}
void main(){vec3 p=aOrigin+aX*aPosition.x+aY*aPosition.y+aZ*aPosition.z;vec3 r=p-uEye;float z=dot(r,uView),w=mix(uDistance,z,uPerspective);
 gl_Position=vec4(dot(r,uRight)*2.*uScale/uSize.x,dot(r,uUp)*2.*uScale/uSize.y,volumeBiasedClipZ(z,w,uNear,uFar,uDistance,uPerspective,-uBias),w);
 vWorld=p;vMaterialColor=aColor.rgb;vNormal=length(aNormal)>.5?worldBodyNormal(aNormal,aX,aY,aZ):normalize(aOrigin);vDay=starDay(normalize(aOrigin),uStar);vLampFacing=localLampFacing(p,vNormal);
 float shade=length(aNormal)>.5?starBodyShade(aOrigin,vNormal,uStar):1.;
 vColor=vec4(aColor.rgb*starObjectTint(normalize(aOrigin),uStar,0.)*shade*mix(1.,.77+.23*aFadeFog.z,vDay*(1.-uShadowActive)),aColor.a*aFadeFog.x);vFog=aFadeFog.y;}`;
const fragment=`precision highp float;uniform vec3 uAir;varying vec4 vColor;varying float vFog,vDay,vLampFacing;varying vec3 vWorld,vNormal,vMaterialColor;
${starShadowGLSL()}
${localSurfaceLightGLSL()}
void main(){if(vColor.a<.004)discard;float visibility=starShadowVisibility(vWorld,normalize(vNormal));vec3 reflected=vColor.rgb*mix(1.,.73+.27*visibility,vDay);
 reflected+=localSurfaceLight(vWorld)*(.20+.65*vMaterialColor)*vLampFacing;vec3 color=mix(clamp(reflected,0.,1.),uAir,vFog);gl_FragColor=vec4(color*vColor.a,vColor.a);}`;
export function volumeRigidShaderSources(){return {vertex,fragment};}
function compile(gl,type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
function makeProgram(gl){const p=gl.createProgram(),v=compile(gl,gl.VERTEX_SHADER,vertex),f=compile(gl,gl.FRAGMENT_SHADER,fragment);gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);gl.deleteShader(v);gl.deleteShader(f);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p;}

// Direct opaque machinery pass. The original shared art,
// local physical chart basis and live mechanism are unchanged. Keep the
// authored FBO path for fading structures until compositing is validated.
export function createVolumeRigidBatch(scene,state){
 const renderer=scene.game.renderer,gl=renderer.gl,params=new URLSearchParams(location.search);
 if(!gl||params.get('rigidBatch')==='0'||params.get('render')==='2d')return null;
 const rawPixels=params.get('rigidPixel')==='0',pixels=rawPixels?null:createVolumePixelDepthLayer(renderer);if(!rawPixels&&!pixels)return null;
 const ext=gl.getExtension('ANGLE_instanced_arrays'),instanced=gl.drawArraysInstanced?.bind(gl)??ext?.drawArraysInstancedANGLE.bind(ext),divisor=gl.vertexAttribDivisor?.bind(gl)??ext?.vertexAttribDivisorANGLE.bind(ext);if(!instanced||!divisor){pixels?.destroy();return null;}
 let program,attrs,u,frame=0,available=true;
 const groups=new Map();
 let metrics={instances:0,bodyGroups:0,detailGroups:0,drawCalls:0,bytes:0,submissionMs:0};
 const init=()=>{program=makeProgram(gl);attrs=Object.fromEntries(['Position','Normal','Color','Origin','X','Y','Z','FadeFog'].map(k=>[k,gl.getAttribLocation(program,'a'+k)]));u=Object.fromEntries(['Eye','View','Right','Up','Size','Scale','Near','Far','Distance','Perspective','Bias','Star','Air','StarShadow','ShadowCenter','ShadowRight','ShadowUp','ShadowStar','ShadowActive','ShadowObserver','LocalField','LocalActive','LocalRadius','LocalSpan','LocalRadial','LocalRight','LocalForward','LampSources','LampCount'].map(k=>[k,gl.getUniformLocation(program,k==='LampSources'?'uLampSources[0]':'u'+k)]));};
 try{init();}catch(e){console.warn('Direct rigid fallback',e.message);pixels?.destroy();return null;}
 const upload=data=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);return b;};
 const group=(key,detail,make)=>{let g=groups.get(key);if(!g){const model=make();if(!model)return null;g={model,detail,frame,count:0,capacity:16,data:new Float32Array(16*STRIDE),uploaded:null,uploadedCount:0,instances:gl.createBuffer(),body:upload(model.vertices),normals:upload(volumeBodyNormals(model.vertices)),ink:upload(model.lines)};groups.set(key,g);}g.frame=frame;return g;};
 const add=(g,point,axes,opacity,fog,exposure=1)=>{if(!g)return;if(g.count>=g.capacity){g.capacity*=2;const data=new Float32Array(g.capacity*STRIDE);data.set(g.data);g.data=data;}const i=g.count++*STRIDE;g.data.set(point,i);g.data.set(axes.chartX,i+3);g.data.set(axes.chartY,i+6);for(let j=0;j<3;j++)g.data[i+9+j]=axes.up[j]*Math.SQRT2;g.data[i+12]=opacity;g.data[i+13]=fog;g.data[i+14]=exposure;};
 const api={get enabled(){return available&&!renderer.contextLost&&(!pixels||pixels.enabled);},get metrics(){return metrics;},
  begin(){frame++;for(const g of groups.values())g.count=0;},
  get reference(){return params.get('rigidReference')==='1';},
  prepare(unit,mechanism){
   const dir=unit.dir??2,key=[unit.kind,unit.w,unit.h,dir].join(':');
   const bodyGroup=group('body:'+key,false,()=>buildingMeshModel(unit.kind,unit.w,unit.h,{bodyDir:dir}));
   if(!bodyGroup)return null;
   const detailGroup=group('detail:'+key+':'+JSON.stringify(mechanism??{}),true,()=>buildingMechanismModel(unit.kind,unit.w,unit.h,dir,mechanism??{}));
   return {bodyGroup,detailGroup,model:bodyGroup.model,mechanismVertices:detailGroup?.model.vertices};
  },
  add(prepared,point,axes,opacity,fog,exposure=1){
   if(!api.enabled||opacity<.998||!prepared)return false;
   add(prepared.bodyGroup,point,axes,opacity,fog,exposure);add(prepared.detailGroup,point,axes,opacity,fog,exposure);
   return true;
  }};
 const pass=scene.add.graphics().setName('volume-instanced-rigid-pass').setDepth(9500);
 const remove=g=>{for(const b of [g.instances,g.body,g.ink,g.normals])if(b)gl.deleteBuffer(b);};
 pass.renderWebGL=r=>{
  const c=state.camera,m={instances:0,bodyGroups:0,detailGroups:0,drawCalls:0,bytes:0,uploadedBytes:0,uploadedGroups:0,reusedGroups:0,submissionMs:0};metrics=m;
  if(!api.enabled||!c||!state.surfaceDepthReady)return;let any=false;for(const g of groups.values())if(g.count){any=true;break;}if(!any)return;const start=performance.now();r.pipelines.clear();let pixelContext=null;
  try{
   if(pixels&&volumePixelStep(c)>1){pixelContext=pixels.begin(c);if(!pixelContext)return;Object.assign(m,{pixelWidth:pixelContext.pixelWidth,pixelHeight:pixelContext.pixelHeight,pixelStep:pixelContext.step,pixelAllocations:pixelContext.pool.allocations,pixelReuses:pixelContext.pool.reuses,pixelTargets:pixelContext.pool.targets,pixelRetainedPixels:pixelContext.pool.retainedPixels});}else m.pixelStep=1;
   gl.useProgram(program);gl.colorMask(true,true,true,true);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
   gl.uniform3fv(u.Eye,c.eye);gl.uniform3fv(u.View,c.view);gl.uniform3fv(u.Right,c.right);gl.uniform3fv(u.Up,c.up);gl.uniform2f(u.Size,c.width,c.height);gl.uniform1f(u.Scale,c.scale);gl.uniform1f(u.Near,c.near);gl.uniform1f(u.Far,c.far);gl.uniform1f(u.Distance,c.distance);gl.uniform1f(u.Perspective,c.perspective??1);gl.uniform3fv(u.Star,c.starDirection??VOLUME_STAR_INITIAL);gl.uniform3fv(u.Air,c.starAir??[.223,.271,.314]);bindStarShadowUniforms(gl,u,state.phaserStarShadow,0);bindLocalSurfaceLight(gl,u,state.phaserSurfaceLight,1,state.localLampDirections??[]);
   const base=(b,mode,count,n,normals=null)=>{if(!count)return;gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.enableVertexAttribArray(attrs.Position);gl.vertexAttribPointer(attrs.Position,3,gl.FLOAT,false,28,0);gl.enableVertexAttribArray(attrs.Color);gl.vertexAttribPointer(attrs.Color,4,gl.FLOAT,false,28,12);if(normals){gl.bindBuffer(gl.ARRAY_BUFFER,normals);gl.enableVertexAttribArray(attrs.Normal);gl.vertexAttribPointer(attrs.Normal,3,gl.FLOAT,false,0,0);}else{gl.disableVertexAttribArray(attrs.Normal);gl.vertexAttrib3f(attrs.Normal,0,0,0);}instanced(mode,0,count/7,n);m.drawCalls++;};
   for(const g of groups.values())if(g.count){if(g.detail)m.detailGroups++;else {m.instances+=g.count;m.bodyGroups++;}m.bytes+=g.count*STRIDE*4;
    if(volumeRigidUploadChanged(g.uploaded,g.uploadedCount,g.data,g.count)){
     const payload=g.data.subarray(0,g.count*STRIDE);gl.bindBuffer(gl.ARRAY_BUFFER,g.instances);gl.bufferData(gl.ARRAY_BUFFER,payload,gl.DYNAMIC_DRAW);
     if(!g.uploaded||g.uploaded.length<g.capacity*STRIDE)g.uploaded=new Float32Array(g.capacity*STRIDE);g.uploaded.set(payload);g.uploadedCount=g.count;m.uploadedBytes+=payload.byteLength;m.uploadedGroups++;
    }else m.reusedGroups++;
   }
   // Submit every solid triangle before any ink, so an outline behind
   // another building cannot draw over the nearer opaque structure.
   for(const ink of [false,true]){gl.depthMask(Boolean(pixelContext)||!ink);gl.uniform1f(u.Bias,ink?.12:0);if(ink)gl.lineWidth(1);
    for(const g of groups.values())if(g.count){
     gl.bindBuffer(gl.ARRAY_BUFFER,g.instances);for(const [name,n,offset] of [['Origin',3,0],['X',3,12],['Y',3,24],['Z',3,36],['FadeFog',3,48]]){const a=attrs[name];gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,n,gl.FLOAT,false,STRIDE*4,offset);divisor(a,1);}
     base(ink?g.ink:g.body,ink?gl.LINES:gl.TRIANGLES,ink?g.model.lines.length:g.model.vertices.length,g.count,ink?null:g.normals);
    }
   }
   // Dynamic turret poses can be unique per frame. Never retain an
   // unbounded history of now-inactive mechanism GPU buffers.
   for(const [key,g] of groups)if(!g.count&&(frame-g.frame>(g.detail?16:180)||groups.size>384)){remove(g);groups.delete(key);}
   if(pixelContext){for(const a of Object.values(attrs)){divisor(a,0);gl.disableVertexAttribArray(a);}pixels.composite(pixelContext);m.compositeDraws=1;}
  }finally{if(pixelContext)pixels.restore(pixelContext);for(const a of Object.values(attrs)){divisor(a,0);gl.disableVertexAttribArray(a);}gl.depthMask(false);gl.disable(gl.DEPTH_TEST);gl.enable(gl.BLEND);r.pipelines.rebind();if(pixelContext){gl.viewport(0,0,pixelContext.width,pixelContext.height);r.resetScissor?.();}gl.depthMask(true);m.submissionMs=performance.now()-start;}
 };
 const reset=()=>{groups.clear();try{init();pixels?.reset();available=true;}catch{available=false;}};
 renderer.on('restorewebgl',reset);scene.events.once('shutdown',()=>{renderer.off('restorewebgl',reset);for(const g of groups.values())remove(g);groups.clear();gl.deleteProgram(program);pixels?.destroy();});
 return api;
}
