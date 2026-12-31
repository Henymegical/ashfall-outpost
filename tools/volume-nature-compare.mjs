// Compare actual browser RGBA exports without conflating transparent RGB
// bytes with visible colours or changing the alpha coverage threshold.
import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const [base,candidate]=process.argv.slice(2);
assert.ok(base&&candidate,'Usage: node tools/volume-nature-compare.mjs BASE_DIR CPU_DIR');
const files=async dir=>new Set((await readdir(dir)).filter(n=>n.endsWith('.rgba')));
const a=await files(base),b=await files(candidate),common=[...a].filter(k=>b.has(k)).sort();
assert.ok(common.length,'No common captured textures');
let n=0,visible=0,maskMismatch=0,alphaMax=0,alphaSum=0,premulMax=0,premulSum=0,premulOver3=0,changed=0;
for(const k of common){
 const x=await readFile(join(base,k)),y=await readFile(join(candidate,k));assert.equal(x.length,y.length,k);assert.equal(x.length%4,0,k);
 for(let i=0;i<x.length;i+=4){
  const aa=x[i+3],ab=y[i+3],ad=Math.abs(aa-ab);n++;alphaMax=Math.max(alphaMax,ad);alphaSum+=ad;
  if((aa>175)!==(ab>175))maskMismatch++;
  if(aa||ab)visible++;
  let max=0;
  for(let c=0;c<3;c++){const d=Math.abs(x[i+c]*aa-y[i+c]*ab)/255;max=Math.max(max,d);premulSum+=d;premulMax=Math.max(premulMax,d);}
  if(max>3)premulOver3++;
  if(ad||x[i]!==y[i]||x[i+1]!==y[i+1]||x[i+2]!==y[i+2])changed++;
 }
}
console.log(JSON.stringify({baseTextures:a.size,candidateTextures:b.size,commonTextures:common.length,pixels:n,visiblePixels:visible,changedPixels:changed,maskMismatch,alphaMax,alphaMean:alphaSum/n,premulMax,premulVisibleMean:premulSum/(visible*3),premulOver3},null,2));
