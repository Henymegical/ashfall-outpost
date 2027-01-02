import {volumeClipDepthGLSL} from './volume-projection-depth.js';
import {caveHeadShadowGLSL,bindCaveHeadLighting,CAVE_HEAD_LIGHT_UNIFORMS} from './volume-cave-head-shadow.js';
import {starShadowGLSL,bindStarShadowUniforms} from './volume-star-shadow-map.js';
import {volumeStarGLSL,volumeLocalStarCut} from './volume-star-visual.js';
import {VOLUME_STAR_INITIAL} from '../shared/simulation/volume-star-light.js';
import {volumeFogGLSL} from './volume-distance-fog.js';
const vertex=`
attribute vec3 aPosition;attribute vec3 aColor;attribute float aOpacity,aLocalCut;
uniform vec3 uEye,uView,uRight,uUp;
uniform vec2 uSize;uniform float uScale,uNear,uFar,uDistance,uPerspective;
varying vec3 vWorld,vColor;varying float vOpacity,vLocalCut;
${volumeClipDepthGLSL}
void main(){
 vec3 r=aPosition-uEye;float z=dot(r,uView),w=mix(uDistance,z,uPerspective);
 gl_Position=vec4(dot(r,uRight)*2.*uScale/uSize.x,dot(r,uUp)*2.*uScale/uSize.y,volumeClipZ(z,w,uNear,uFar,uDistance,uPerspective,0.),w);
 vWorld=aPosition;vColor=aColor;vOpacity=aOpacity;vLocalCut=aLocalCut;
}`;
const fragment=`
precision highp float;varying vec3 vWorld,vColor;varying float vOpacity,vLocalCut;
uniform vec3 uStar,uAir,uPlayer,uFieldRadial,uFieldRight,uFieldForward;uniform float uCut,uFog,uTime,uFieldActive,uFieldRadius,uFieldSpan,uWater;
uniform sampler2D uField;
${volumeFogGLSL()}
${volumeStarGLSL()}
${starShadowGLSL()}
${caveHeadShadowGLSL()}
void main(){
 if(vOpacity<.004)discard;
 vec3 radial=normalize(vWorld);vec3 c=vColor*starObjectTint(radial,uStar,vLocalCut);c*=mix(1.,.76+.24*starShadowVisibility(vWorld,radial),starDay(radial,uStar)*(1.-smoothstep(.05,.65,vLocalCut)));
 if(uWater>.5){
   vec3 p=floor(vWorld/2.5)*2.5;
   float t=uTime*.16;
   float ripples=sin(dot(p,vec3(.21,.08,.13))+t)+sin(dot(p,vec3(-.12,.24,.05))-t*.65);
   float glint=smoothstep(1.48,1.87,ripples);
   c+=vec3(.016,.043,.049)*(ripples*.22+.25)+vec3(.065,.115,.118)*glint;
 }
 if(uFieldActive>.5){vec3 n=normalize(vWorld);float f=dot(n,uFieldRadial);
 if(f>.01){vec2 uv=vec2(dot(n,uFieldRight),dot(n,uFieldForward))*uFieldRadius/(f*uFieldSpan)+.5;
 if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.)c+=texture2D(uField,uv).rgb*.8;}}
 if(uHeadActive>.5){float light=caveHeadIrradiance(vWorld,radial,uWater>.5?1.:.25).x;
  // Baked pixel facets retain real mineral color; the helmet's warm light
  // changes reflected luminance, not the mineral's inherent emission.
  c+=light*(uWater>.5?vec3(.09,.069,.047):c*vec3(.26,.19,.12)+vec3(.058,.038,.019));}
 c=mix(c,uAir,worldAtmosphere(uPlayer,vWorld,uCut,uTime)*uFog);
 gl_FragColor=vec4(floor(clamp(c,0.,1.)*96.)/96.,vOpacity);
}`;
function compile(gl,type,source){const sh=gl.createShader(type);gl.shaderSource(sh,source);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));return sh;}
export function createVolumeOreRenderer(gl,world){
 const program=gl.createProgram(),vs=compile(gl,gl.VERTEX_SHADER,vertex),fs=compile(gl,gl.FRAGMENT_SHADER,fragment);gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);gl.deleteShader(vs);gl.deleteShader(fs);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 const a=['Position','Color','Opacity','LocalCut'].map(k=>gl.getAttribLocation(program,'a'+k)),u=Object.fromEntries([...CAVE_HEAD_LIGHT_UNIFORMS,'Eye','View','Right','Up','Size','Scale','Near','Far','Distance','Perspective','Player','Cut','Fog','Time','Star','Air','Field','FieldActive','FieldRadius','FieldSpan','FieldRadial','FieldRight','FieldForward','Water','StarShadow','ShadowCenter','ShadowRight','ShadowUp','ShadowStar','ShadowActive','ShadowObserver'].map(k=>[k,gl.getUniformLocation(program,'u'+k)]));
 const buffer=gl.createBuffer();let data=new Float32Array(512*256*8),retained=null,metrics={cells:0,triangles:0,drawCalls:0,bytes:0};
 return {
  render(camera,position,ores=[],field=null,fieldTexture=null,depthWrite=true,water=false,shadow=null,headSource=null,caveShadow=null){
   const editRevision=world?.editSequence??0,cut=camera.cutaway??0;
   const reuse=water&&retained&&retained.editRevision===editRevision&&(world||retained.cut===cut)&&retained.ores.length===ores.length&&retained.ores.every((m,i)=>m.vertices===ores[i].vertices&&m.opacity===ores[i].opacity&&m.point===ores[i].point);
   let count=reuse?retained.count:0,cells=reuse?retained.cells:0;
   if(!reuse)for(const ore of ores){if(ore.opacity<.004)continue;const v=ore.vertices,cut=world?volumeLocalStarCut(world,ore.point??[v[0],v[1],v[2]]):camera.cutaway??0;for(let i=0;i<v.length;i+=6){if(count*8+8>data.length){const grown=new Float32Array(data.length*2);grown.set(data);data=grown;}const k=count++*8;data[k]=v[i];data[k+1]=v[i+1];data[k+2]=v[i+2];data[k+3]=v[i+3];data[k+4]=v[i+4];data[k+5]=v[i+5];data[k+6]=ore.opacity;data[k+7]=cut;}cells++;}
   if(!reuse)retained=water?{editRevision,cut,count,cells,ores:ores.map(m=>({vertices:m.vertices,opacity:m.opacity,point:m.point}))}:null;
   metrics={cells,triangles:count/3,drawCalls:0,bytes:count*32,uploads:0};if(!count)return;
   gl.useProgram(program);gl.uniform3fv(u.Eye,camera.eye);gl.uniform3fv(u.View,camera.view);gl.uniform3fv(u.Right,camera.right);gl.uniform3fv(u.Up,camera.up);gl.uniform2f(u.Size,camera.width,camera.height);gl.uniform1f(u.Scale,camera.scale);gl.uniform1f(u.Near,camera.near);gl.uniform1f(u.Far,camera.far);gl.uniform1f(u.Distance,camera.distance);gl.uniform1f(u.Perspective,camera.perspective??1);
   gl.uniform3fv(u.Player,position);gl.uniform1f(u.Cut,camera.cutaway??0);gl.uniform1f(u.Fog,camera.fog===false?0:1);gl.uniform1f(u.Time,camera.atmosphereTime??0);gl.uniform3fv(u.Star,camera.starDirection??VOLUME_STAR_INITIAL);gl.uniform3fv(u.Air,camera.starAir??[.223,.271,.314]);
   bindStarShadowUniforms(gl,u,shadow);bindCaveHeadLighting(gl,u,caveShadow,headSource,camera.headForward);
   gl.uniform1f(u.Water,water?1:0);gl.uniform1i(u.Field,3);gl.uniform1f(u.FieldActive,field?.count&&fieldTexture?1:0);
   if(field?.count&&fieldTexture){const f=field.frame;gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,fieldTexture);gl.uniform1f(u.FieldRadius,f.radius);gl.uniform1f(u.FieldSpan,f.span);gl.uniform3fv(u.FieldRadial,f.radial);gl.uniform3fv(u.FieldRight,f.right);gl.uniform3fv(u.FieldForward,f.forward);gl.activeTexture(gl.TEXTURE0);}
   gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(depthWrite);gl.disable(gl.CULL_FACE);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
   gl.bindBuffer(gl.ARRAY_BUFFER,buffer);if(!reuse){gl.bufferData(gl.ARRAY_BUFFER,data.subarray(0,count*8),gl.DYNAMIC_DRAW);metrics.uploads=1;}
   for(let i=0;i<4;i++){gl.enableVertexAttribArray(a[i]);gl.vertexAttribPointer(a[i],i>=2?1:3,gl.FLOAT,false,32,i===3?28:i*12);}
   gl.drawArrays(gl.TRIANGLES,0,count);metrics.drawCalls=1;
   for(const i of a)gl.disableVertexAttribArray(i);gl.disable(gl.BLEND);gl.depthMask(true);
  },get metrics(){return metrics;},destroy(){gl.deleteBuffer(buffer);gl.deleteProgram(program);}
 };
}
