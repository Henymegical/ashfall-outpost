// Shared optional aesthetic finish. It runs in the terrain lens's existing
// full-screen pass, or in one standalone pass for scenes without a lens.
export const finishUniforms=`
uniform vec2 uTexel;
uniform float uBloom;
uniform float uGrade;
uniform float uGrain;
`;
export const finishFunctions=`
float finishLuminance(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
vec3 finishHighlight(vec3 c){return c*smoothstep(.48,.78,max(c.r,max(c.g,c.b)))*smoothstep(.26,.64,finishLuminance(c));}
vec3 finishPixel(vec3 c,vec2 uv){
 // The world image already contains individually shaped source glows. This
 // subtle, local bloom extends bright edges rather than washing the floor.
 if(uBloom>.5){
   vec2 r=uTexel*2.45;
   vec3 a=texture2D(uMainSampler,clamp(uv+vec2(r.x,0.),vec2(0.),vec2(1.))).rgb;
   vec3 b=texture2D(uMainSampler,clamp(uv-vec2(r.x,0.),vec2(0.),vec2(1.))).rgb;
   vec3 d=texture2D(uMainSampler,clamp(uv+vec2(0.,r.y),vec2(0.),vec2(1.))).rgb;
   vec3 e=texture2D(uMainSampler,clamp(uv-vec2(0.,r.y),vec2(0.),vec2(1.))).rgb;
   if(uBloom>.5)c+=(finishHighlight(a)+finishHighlight(b)+finishHighlight(d)+finishHighlight(e))*.095*(1.-c*.48);
 }
 if(uGrade>.5){
   float l=finishLuminance(c);
   vec3 saturated=mix(vec3(l),c,1.08);
   vec3 shadow=vec3(-.012,.013,.024)*(1.-smoothstep(.12,.52,l));
   vec3 highlight=vec3(.026,.010,-.014)*smoothstep(.32,.75,l);
   c=mix(c,saturated+shadow+highlight,.85);
 }
 if(uGrain>.5){
   vec2 p=floor(gl_FragCoord.xy*.5);float n=fract(sin(dot(mod(p,vec2(127.,127.)),vec2(12.9898,78.233)))*43758.5453)-.5;
   c+=n*.022*(.6+.4*(1.-finishLuminance(c)));
 }
 return clamp(c,0.,1.);
}
`;
export function bindFinishUniforms(pipeline,target,state){
 pipeline.set2f('uTexel',1/Math.max(1,target.width),1/Math.max(1,target.height));
 pipeline.set1f('uBloom',+state.bloom);pipeline.set1f('uGrade',+state.grade);pipeline.set1f('uGrain',+state.grain);
}
