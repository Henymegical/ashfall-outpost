// The two WebGL contexts own different GPU buffers but share the immutable
// CPU position packets. Keep the receiver's buffer for as long as that
// packet is installed in the bounded terrain renderer, not just visible.
export function createVolumeDepthMeshRegistry(){
 const counts=new WeakMap(),records=new WeakSet();
 return {add(mesh){if(mesh&&!records.has(mesh)){records.add(mesh);const data=mesh.positions;counts.set(data,(counts.get(data)??0)+1);}return mesh;},remove(mesh){if(!mesh||!records.delete(mesh))return;const data=mesh.positions,n=(counts.get(data)??1)-1;if(n>0)counts.set(data,n);else counts.delete(data);},has(data){return counts.has(data);}};
}
export const VOLUME_DEPTH_RETIRED_GRACE=45,VOLUME_DEPTH_BUFFER_BUDGET=16*1024*1024;
export function createVolumeDepthBufferCache(gl,{budget=VOLUME_DEPTH_BUFFER_BUDGET}={}){
 const cache=new Map();let bytes=0,budgetEvictions=0;
 function drop(data,record){gl.deleteBuffer(record.buffer);cache.delete(data);bytes-=data.byteLength;}
 return {use(data,frame){let b=cache.get(data);if(b){b.frame=frame;b.uploaded=false;return b;}b={buffer:gl.createBuffer(),frame,uploaded:true};gl.bindBuffer(gl.ARRAY_BUFFER,b.buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);cache.set(data,b);bytes+=data.byteLength;return b;},
  prune(frame,isLive){for(const [data,b] of cache){const age=frame-b.frame;if(isLive?age>VOLUME_DEPTH_RETIRED_GRACE&&!isLive(data):age>180)drop(data,b);}
   // A large base or unusually dense terrain must not hold an unlimited
   // second copy of positions. Only evict off-frame buffers, oldest first.
   if(bytes>budget){const stale=[...cache].filter(([,b])=>b.frame<frame).sort((a,b)=>a[1].frame-b[1].frame);for(const [data,b] of stale){if(bytes<=budget)break;drop(data,b);budgetEvictions++;}}
  },
  destroy(){for(const [data,b] of cache)drop(data,b);},get size(){return cache.size;},get bytes(){return bytes;},get budgetEvictions(){return budgetEvictions;}
 };
}
