import {bodyQuarterTurn,volumeChartAxes} from './volume-chart-art.js';
import {volumeModelPoint} from './volume-building-projection.js';
import {gridFaceAt,volumeGridToRadial} from '../shared/simulation/volume-grid.js';
import {planetSurfaceRadius,vadd,vscale,vnorm,vlength} from '../shared/simulation/planet-volume.js';
export function emitterOffset(p,s){const turn=bodyQuarterTurn(p.dir)*Math.PI/180,swap=p.kind==='crate'&&(p.dir??2)%2===1,w=swap?p.h:p.w,h=swap?p.w:p.h;return {x:s.x*w,y:s.y*h,rx:s.x*w*Math.cos(turn)-s.y*h*Math.sin(turn),ry:s.x*w*Math.sin(turn)+s.y*h*Math.cos(turn)};}
export function volumeEmitterVertex(p,s){const off=emitterOffset(p,s);return [off.rx,off.ry,s.z??0];}
// The mounted lens follows the same physical body rotation and height as its
// mesh. Natural art uses its exact original chart offset on the procedural skin.
export function volumeEmitterWorld(w,p,s,ground){
 if(p.view?.gpuMesh&&s.layer==='source'){const axes=p.volumeArtAxes??volumeChartAxes(w,p,ground);if(axes)return volumeModelPoint(ground,axes,volumeEmitterVertex(p,s));}
 const off=emitterOffset(p,s),face=gridFaceAt(p.x,p.y)?.face,n=face&&volumeGridToRadial(p.x+p.w/2+off.rx,p.y+p.h/2+off.ry,face);
 return n?vscale(n,planetSurfaceRadius(w,n)+(vlength(ground)-planetSurfaceRadius(w,ground))+(s.z??0)):vadd(ground,vscale(vnorm(ground),s.z??0));
}
// Position only: no cached intensity, facing, haze, shadow or camera projection.
// A moved/rotated unit, changed sprite spec, ground revision or rebuilt axes
// all replace the exact physical mount. Weak keys do not retain retired props.
const sameAxes=(a,b)=>!a?!b:Boolean(b&&a.chartX[0]===b[0]&&a.chartX[1]===b[1]&&a.chartX[2]===b[2]&&a.chartY[0]===b[3]&&a.chartY[1]===b[4]&&a.chartY[2]===b[5]&&a.up[0]===b[6]&&a.up[1]===b[7]&&a.up[2]===b[8]);
export function createVolumeEmitterWorldCache(world){
 const cache=new WeakMap();return (p,s,ground)=>{
  let entries=cache.get(p);if(!entries){entries=new Map();cache.set(p,entries);}const id=s.id??s,old=entries.get(id),gpu=Boolean(p.view?.gpuMesh&&s.layer==='source'),axes=gpu?p.volumeArtAxes:null,revision=p.volumeGroundRevision??0;
  if(old&&old.kind===p.kind&&old.x===p.x&&old.y===p.y&&old.w===p.w&&old.h===p.h&&old.dir===p.dir&&old.sx===s.x&&old.sy===s.y&&old.sz===(s.z??0)&&old.gpu===gpu&&old.axes===axes&&sameAxes(axes,old.basis)&&old.revision===revision&&old.gx===ground[0]&&old.gy===ground[1]&&old.gz===ground[2])return old.point;
  const point=volumeEmitterWorld(world,p,s,ground);if(entries.size>=12&&!entries.has(id))entries.clear();entries.set(id,{kind:p.kind,x:p.x,y:p.y,w:p.w,h:p.h,dir:p.dir,sx:s.x,sy:s.y,sz:s.z??0,gpu,axes,basis:axes?[...axes.chartX,...axes.chartY,...axes.up]:null,revision,gx:ground[0],gy:ground[1],gz:ground[2],point});return point;
 };
}
