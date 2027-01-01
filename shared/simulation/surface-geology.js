import {mixSeed} from './geography.js';
import {MATERIALS} from './materials.js';
// The surface offers weathered outcrops and ordinary regolith. Graphite,
// cassiterite and sulfur remain meaningful reasons to enter the deep cave.
export const surfaceRawMaterials=Object.freeze(['ore','hematite','cuprite','crystal']);
export const surfaceOreKey=cell=>cell?.material==='stone'?'stone':cell?.material==='ice'?'ice':surfaceRawMaterials.includes(cell?.material)?cell.material:'ore';
export const surfaceOreName=cell=>MATERIALS[surfaceOreKey(cell)].name;
export function surfaceOreMaterial(seed,field,cell){
 const mineral=field?.mineral;
 if(!surfaceRawMaterials.includes(mineral)||mineral==='ore')return 'ore';
 const cols=Math.floor(field.w/32),rows=Math.floor(field.h/32),x=(cell.x-field.x)/32,y=(cell.y-field.y)/32;
 const hash=mixSeed(seed^Math.imul(field.x,73129)^Math.imul(field.y,15121)),horizontal=Boolean(hash&1);
 const length=horizontal?cols:rows,breadth=horizontal?rows:cols,t=horizontal?x:y,u=horizontal?y:x;
 // One connected mineral stripe, gently offset by a deterministic bend. A
 // wide regolith margin remains, so the cutting head's placement matters.
 const bend=((hash>>>3)&1?1:-1)*.43*Math.sin((t/Math.max(1,length-1))*Math.PI);
 const center=(breadth-1)*.5+bend+((hash>>>5)%3-1)*.17;
 return Math.abs(u-center)<=.76?mineral:'ore';
}
export const surfaceOrePalette=Object.freeze({
 stone:{side:0x454451,top:[0x777481,0x64636f,0x85818d],edge:0xa2a0a9},
 hematite:{side:0x5d4144,top:[0xa66059,0xb67565,0x80504d],edge:0xd19a84},
 cuprite:{side:0x6a483d,top:[0xad7455,0xc18a60,0x956447],edge:0xe6b184},
 ice:{side:0x496b7e,top:[0x91bccd,0xc0dbe4,0x77a4b9],edge:0xe1edf3},
 crystal:{side:0x506470,top:[0x91b6bd,0xadcbd0,0x779ca7],edge:0xd3e9e9},
});
