// One speculative CPU patch per scene. A versioned result is consumed only
// when the actual authoritative excavation removes this exact cell.
export function prepareCaveExcavation(scene,id){
 const g=scene.caveGroundMaterial;if(!g||!Number.isInteger(id)||typeof Worker==='undefined')return;
 const cols=g.map[0].length,x=id%cols,y=Math.floor(id/cols),version=g.version??0;
 if(g.map[y]?.[x]!=='#'||g.prepared?.id===id&&g.prepared.version===version||g.pendingPreparation?.id===id&&g.pendingPreparation.version===version)return;
 try{
  if(!scene.excavationWorker){
   scene.excavationWorker=new Worker(new URL('./cave-excavation-worker.js',import.meta.url),{type:'module'});
   scene.excavationWorker.onmessage=({data})=>{
    const current=scene.caveGroundMaterial,pending=current?.pendingPreparation;
    if(!pending||pending.token!==data.token||pending.version!==data.version||current.version!==undefined&&current.version!==data.version)return;
    current.pendingPreparation=null;
    if(data.result&&!data.error)current.prepared={id:data.id,version:data.version,result:data.result};
   };
   scene.excavationWorker.onerror=()=>{scene.excavationWorker?.terminate();scene.excavationWorker=null;if(scene.caveGroundMaterial)scene.caveGroundMaterial.pendingPreparation=null;};
   scene.events.once('shutdown',()=>{scene.excavationWorker?.terminate();scene.excavationWorker=null;});
  }
  const token=scene.excavationPreparationToken=(scene.excavationPreparationToken??0)+1;
  g.pendingPreparation={id,token,version};g.prepared=null;
  const map=g.map.map(row=>row.slice());map[y][x]='.';
  const pixels=g.pixels.slice(),{seed,x0,y0,step,c,s,tilt,baseWidth,baseHeight,sampleStep}=g.material;
  const config={params:g.params,material:{seed,x0,y0,step,c,s,tilt,baseWidth,baseHeight,sampleStep},bw:g.bw,bh:g.bh,tile:g.tile,w:g.w,h:g.h};
  scene.excavationWorker.postMessage({id,token,version,seed:scene.layout.seed,sector:scene.layout.sector,map,config,changed:[{x,y}],pixels},[pixels.buffer]);
 }catch{g.pendingPreparation=null;}
}
