import {MATERIALS} from '../shared/simulation/materials.js';

// Physical exposed rock already carries the canonical material RGB in its
// triangles. Do not invent a deposit, a resource decal, or a new pickup.
// Saturation is intentionally restrained: the strongest color is in narrow
// world-anchored grains, cracks and strata, not in an entire bright triangle.
export const CAVE_MINERAL_ART=Object.freeze({
 resonite:{body:[.145,.192,.225],edge:[.34,.40,.45],pattern:'laminated',weight:.39},
 hematite:{body:[.365,.174,.155],edge:[.62,.35,.27],pattern:'granular',weight:.30},
 cuprite:{body:[.365,.213,.137],edge:[.68,.41,.22],pattern:'fracture',weight:.32},
 cassiterite:{body:[.30,.275,.245],edge:[.67,.59,.44],pattern:'plates',weight:.38},
 sulfur:{body:[.48,.43,.14],edge:[.78,.71,.30],pattern:'porous',weight:.39},
 crystal:{body:[.225,.355,.32],edge:[.52,.68,.59],pattern:'seam',weight:.25}
});
const ids=Object.keys(CAVE_MINERAL_ART);
export function mineralSourceColor(material){
 const c=MATERIALS[material]?.color;if(!Number.isInteger(c))return null;
 return [c>>16&255,c>>8&255,c&255].map(v=>v/255);
}
export function identifyCaveMineral(rgb){
 return ids.find(id=>{const c=mineralSourceColor(id);return c.every((v,i)=>Math.abs(v-rgb[i])<.003);})??null;
}
const vec=a=>'vec3('+a.map(v=>v.toFixed(6)).join(',')+')';
const families=['laminated','granular','fracture','plates','porous','seam'];
export function caveMineralGLSL(){
 const branches=ids.map((id,i)=>{const a=CAVE_MINERAL_ART[id];return (i?'else ':'')+'if(caveMat(source,'+vec(mineralSourceColor(id))+')){body='+vec(a.body)+';edge='+vec(a.edge)+';family='+families.indexOf(a.pattern)+'.;strength='+a.weight.toFixed(4)+';}';}).join('\n ');
 return `
bool caveMat(vec3 source,vec3 exact){vec3 d=abs(source-exact);return max(max(d.x,d.y),d.z)<.003;}
vec3 caveMineralTint(vec3 base,vec3 source,vec3 world,float exposure,float detail,float strata,float speckle){
 if(exposure<.015)return base;
 vec3 body,edge;float family,strength;
 ${branches}
 else return base;
 vec3 p=floor(world/2.4)*2.4;
 // Quantized XYZ mineral seams are fixed to natural rock, not the camera.
 float grain=fract(dot(p,vec3(.067,.041,.093)));
 float lamina=fract(dot(p,vec3(.023,.017,.089))+detail*.21);
 float crossVein=fract(dot(p,vec3(.051,-.047,.031))+detail*.27);
 float chip=clamp(speckle*(.65+.35*smoothstep(.42,.68,detail)),0.,1.);
 float pattern;
 if(family<.5)pattern=smoothstep(.72,.93,lamina)*(.64+.36*chip);
 else if(family<1.5)pattern=smoothstep(.37,.84,chip)*(.55+.45*strata);
 else if(family<2.5)pattern=smoothstep(.79,.94,crossVein)*(.55+.45*chip);
 else if(family<3.5)pattern=smoothstep(.58,.88,grain)*smoothstep(.42,.68,detail);
 else if(family<4.5)pattern=smoothstep(.52,.81,chip)*(.50+.50*smoothstep(.34,.65,detail));
 else pattern=smoothstep(.78,.93,lamina)*smoothstep(.24,.70,crossVein)*(.56+.44*chip);
 vec3 tinted=mix(base,body,strength*exposure);
 return mix(tinted,edge,pattern*exposure*.38);
}
`;
}
