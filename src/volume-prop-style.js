export function volumePropStyle(prop,variation){
 const b=prop.biome,v=variation;
 if(prop.kind==='tree'){
  if(b==='garden')return ['standard','sail','lantern','standard','reed'][v%5];
  if(b==='salts')return ['standard','reed','lantern','standard'][v%4];
  return ['standard','standard','lantern','sail'][v%4];
 }
 if(prop.kind==='rock')return b==='basalt'?'basalt':v%3===0?'basalt':'standard';
 if(prop.kind==='crystal')return ['standard','talus-crystal','glass','amethyst','talus-crystal','needle-crystal'][v%6];
 return 'standard';
}
