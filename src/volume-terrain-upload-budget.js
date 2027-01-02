// Externally prepared mesh uploads are deferrable: the far globe stays
// continuous until full chunks qualify for the existing readiness masks.
// Mandatory occupied-cell and edit uploads are not deferred.
export const VOLUME_TERRAIN_FRAME_UPLOAD_BYTES=768*1024;
export const VOLUME_TERRAIN_FRAME_UPLOAD_MS=2;
export const volumeMeshUploadBytes=m=>(m.positions?.byteLength??0)+(m.normals?.byteLength??0)+(m.colors?.byteLength??0);
export function createVolumeTerrainUploadBudget(clock=()=>performance.now()){
 const started=clock();let full=0,preview=0,bytes=0;
 return {
  // At most one asynchronous full chunk and one preview; a large first
  // upload is always permitted so it cannot starve on slow hardware.
  permits(kind,m){const count=full+preview;if(kind==='full'&&full>=1||kind==='preview'&&preview>=1)return false;return !count||(bytes+volumeMeshUploadBytes(m)<=VOLUME_TERRAIN_FRAME_UPLOAD_BYTES&&clock()-started<VOLUME_TERRAIN_FRAME_UPLOAD_MS);},
  record(kind,m){if(kind==='full')full++;else preview++;bytes+=volumeMeshUploadBytes(m);},
  get metrics(){return {full,preview,bytes,count:full+preview,elapsed:clock()-started};}
 };
}
// Preserve occupied-cell priority, then existing worker FIFO. Ready data
// outside the current desired set is not installed merely because it arrived.
export function nextVolumeTerrainReady(ready,desired,center){
 if(ready.has(center)&&desired.has(center))return [center,ready.get(center)];
 for(const entry of ready)if(desired.has(entry[0]))return entry;
 return null;
}
