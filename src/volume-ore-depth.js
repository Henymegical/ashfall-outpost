// Expose the same immutable ore geometry to the shared depth prepass. A
// single cached position-only packet avoids adding one draw per deposit or
// uploading a duplicate interleaved buffer every frame.
export function createVolumeOreDepthPacket(){
 let prior=new Set(),positions=new Float32Array(0),revision=0;
 return ores=>{
  const opaque=new Set();let size=0;
  for(const ore of ores??[])if(ore.opacity>=.998&&ore.vertices?.length&&!opaque.has(ore.vertices)){opaque.add(ore.vertices);size+=ore.vertices.length/2;}
  if(opaque.size===prior.size&&[...opaque].every(v=>prior.has(v)))return {positions,revision};
  const next=new Float32Array(size);let offset=0;
  for(const v of opaque)for(let i=0;i<v.length;i+=6){next[offset++]=v[i];next[offset++]=v[i+1];next[offset++]=v[i+2];}
  prior=opaque;positions=next;revision++;
  return {positions,revision};
 };
}
