// Pack the exact existing sprite bounds without reserving a 126x104 block
// for every wall. One transparent gutter prevents sampling adjacent art.
export function packWallFrames(frames,columns=8,gutter=1){
 const packed=[];let y=0,width=0;
 for(let start=0;start<frames.length;start+=columns){
   const row=frames.slice(start,start+columns);let x=0,rowHeight=0;
   for(const f of row){packed.push({...f,sx:x,sy:y});x+=f.width+gutter;rowHeight=Math.max(rowHeight,f.height);}
   width=Math.max(width,x);y+=rowHeight+gutter;
 }
 return {frames:packed,width:Math.max(1,width),height:Math.max(1,y)};
}
export const wallAngleKey=yaw=>((Math.round(yaw*1e6)/1e6)%360+360)%360;
