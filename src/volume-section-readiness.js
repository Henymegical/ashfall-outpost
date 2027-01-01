// A deep camera cut can reach its final blend before the asynchronous
// physical section arrives. That is a presentation state, not solid air.
export const caveSectionMaskMissing=(cut,depth,aperture)=>cut>=.76&&depth>45&&!aperture?.mask;
export const caveSectionPreparing=(cut,depth,aperture,sectionReady=false)=>caveSectionMaskMissing(cut,depth,aperture)&&!sectionReady;
export function caveSectionLocalFallback(point,actor,{loaded=()=>false,visible=()=>false,range=110}={}){
 if(!point||!actor||Math.hypot(...point.map((v,i)=>v-actor[i]))>range)return false;
 return loaded(point)&&visible(actor,point);
}
