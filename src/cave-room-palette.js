import {annexProfile} from '../shared/simulation/cave-annexes.js';
// A small world-space palette field, baked once alongside the existing cave
// material. Modest chromatic shifts distinguish habitats without overpainting
// the height shading or drawing hard square room boundaries.
const colors=Object.freeze({gallery:[-6,9,7],rift:[12,3,-6],vault:[5,-2,11],nest:[7,-6,5],pocket:[9,5,-4]});
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
export function caveRoomPalette(layout,step=12){
 const {width,heightUnits}=layout.relief,cols=Math.ceil(width/step),rows=Math.ceil(heightUnits/step),field=new Float32Array(cols*rows*3);
 if(layout.sector>1){
  const forms=[...layout.rooms.filter(r=>colors[r.kind]).map(r=>({x:(r.x+.5)*64,y:(r.y+.5)*64,rx:(r.rx+.3)*64,ry:(r.ry+.3)*64,col:colors[r.kind]})),
   ...(layout.pockets??[]).map(p=>({x:p.x,y:p.y,rx:110,ry:110,col:colors.pocket})),
   ...(layout.annexes??[]).map(a=>({x:a.center.x,y:a.center.y,rx:(a.room.rx+.55)*64,ry:(a.room.ry+.55)*64,col:annexProfile(a.kind).tint}))];
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
   const x=(i+.5)*step,y=(j+.5)*step,out=[0,0,0];let total=0;
   for(const f of forms){const d=Math.hypot((x-f.x)/f.rx,(y-f.y)/f.ry),weight=1-smooth((d-.18)/.97);if(weight<=0)continue;total+=weight;for(let k=0;k<3;k++)out[k]+=f.col[k]*weight;}
   for(let k=0;k<3;k++)field[(j*cols+i)*3+k]=out[k]/Math.max(1,total);
  }
 }
 return {field,cols,rows,step};
}
export function caveRoomTint(palette,x,y){const {field,step,cols,rows}=palette,i=Math.floor(x/step),j=Math.floor(y/step);if(i<0||j<0||i>=cols||j>=rows)return [0,0,0];const k=(j*cols+i)*3;return [field[k],field[k+1],field[k+2]];}
