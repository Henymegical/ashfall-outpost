// Natural exposed basalt strata, open towards the real walkable mouth.
// The first two segments are level ground on the approach; the shoulders
// rise and widen only where the physical passage begins. No door frame,
// artificial hole, luminous ring or disconnected tile.
export function paintCutBanks(g,project,lit){
 const rows=[{y:44,w:34,h:0},{y:28,w:29,h:1},{y:10,w:27,h:4},{y:-6,w:27,h:9},{y:-20,w:31,h:15},{y:-36,w:35,h:19},{y:-52,w:39,h:15},{y:-70,w:43,h:5},{y:-91,w:48,h:0}];
 for(const sign of [-1,1]){
  let prev;
  for(const [i,row] of rows.entries()){
   const j=sign>0?[1,-2,2,1,-1,3,-2,2,0][i]:[0,2,-1,-2,2,-1,3,-1,0][i];
   const x=sign*(row.w+j),h=Math.max(0,row.h+(sign>0&&i>1&&i<7?3:0));
   const toe=project(x,row.y,0),crest=project(x+sign*(4+i%2),row.y+1,h),outer=project(x+sign*(i%2?14:10),row.y,0);
   if(prev){
    const wall=[prev.toe,toe,crest,prev.crest],cap=[prev.crest,crest,outer,prev.outer];
    g.fillStyle(i%2?0x35323d:0x403944,.96).fillPoints(wall,true);
    g.fillStyle(i%2?0x64545b:0x716268,.94).fillPoints(cap,true);
    g.lineStyle(1.6,0x423a46,.8).lineBetween(prev.toe.x,prev.toe.y,toe.x,toe.y);
    g.lineStyle(1.6,lit&&i===4?0x9ca99a:0x91817b,.70).lineBetween(prev.crest.x,prev.crest.y,crest.x,crest.y);
    if(h>8){const lo=project(x+sign*2,row.y,h*.35),old=project(prev.x+sign*2,prev.y,prev.h*.35);g.lineStyle(1.6,0x69616a,.72).lineBetween(old.x,old.y,lo.x,lo.y);}
   }
   if(i>0&&i<4){const q=project(x+sign*8,row.y+7,1);g.fillStyle(0x69606a,.75).fillRect(q.x-1.6,q.y,3.2,1.6);}
   prev={toe,crest,outer,x,y:row.y,h};
  }
 }
 // The world-locked path has scattered mineral chips only along its sides,
 // restrained directional contrast, not an arrow pasted on the ground.
 for(const sign of [-1,1])for(let i=0;i<5;i++){
  const y=34-i*13,x=sign*(15+(i%2)*3),p=project(x,y,.2);
  g.fillStyle(lit?0xb5aa91:0x8b7b76,.35+i*.035).fillRect(p.x,p.y,3.2,1.6);
 }
}
