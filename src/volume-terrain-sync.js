import {createPlanetVolume,serializePlanetVolume,volumeChunkEdits,applyVolumeEdits} from '../shared/simulation/planet-volume.js';
// Geometry workers are read-only mirrors. A small epoch journal lets them
// retain immutable geology and cached untouched lattice cells after editing.
// A restart, expired history or unknown mirror always receives a full save.
export function createVolumeTerrainSyncPublisher(world,{history=32,maxChunks=256}={}){
 let epoch=0,lastSize=world.edits.size,lastSequence=world.editSequence??0,raw=null;const journal=new Map(),packets=new Map();let snapshots=0,patches=0,fullRequests=0,patchRequests=0,fullNodes=0,patchNodes=0;
 function full(){if(!raw){raw=serializePlanetVolume(world);snapshots++;}fullRequests++;fullNodes+=raw.edits.length;return {raw};}
 return {note(next,ids,{reset=false}={}){if(next!==epoch+1)throw Error('Terrain sync epoch gap');const dirty=new Set(ids),barrier=reset||world.edits.size<lastSize||(world.editSequence??0)<lastSequence||dirty.size>maxChunks;if(barrier)journal.clear();epoch=next;lastSize=world.edits.size;lastSequence=world.editSequence??0;raw=null;packets.clear();journal.set(epoch,{reset:barrier,ids:barrier?new Set():dirty});while(journal.size>history)journal.delete(journal.keys().next().value);},
  payload(from){if(from===epoch)return {};if(!Number.isSafeInteger(from)||from<0||from>epoch)return full();let cached=packets.get(from);if(cached){patchRequests++;patchNodes+=cached.edits.length;return {patch:cached};}
   const chunks=new Set();for(let n=from+1;n<=epoch;n++){const item=journal.get(n);if(!item||item.reset)return full();for(const id of item.ids){chunks.add(id);if(chunks.size>maxChunks)return full();}}
   const edits=new Map();for(const id of chunks)for(const e of volumeChunkEdits(world,id))edits.set(e[0],e);
   // Filled-cell metadata affects the true geological surface colour. It
   // must match the source, not linger in an individual worker after a cut.
   cached={from,edits:[...edits.values()],mined:[...world.mined],filled:[...world.filled]};packets.set(from,cached);patches++;patchRequests++;patchNodes+=cached.edits.length;return {patch:cached};
  },get metrics(){return {epoch,snapshots,patches,fullRequests,patchRequests,fullNodes,patchNodes,history:journal.size};}
 };
}
export function syncVolumeTerrainWorker(state,data){
 if(!Number.isSafeInteger(data.epoch)||data.epoch<0||state.world&&state.world.seed===data.seed&&data.epoch<state.epoch)throw Error('terrain-sync-required');
 if(data.raw){state.world=createPlanetVolume(data.seed,data.raw);state.epoch=data.epoch;return state.world;}
 if(!state.world||state.world.seed!==data.seed)throw Error('terrain-sync-required');if(state.epoch===data.epoch)return state.world;
 const p=data.patch;if(!p||p.from!==state.epoch||!Array.isArray(p.edits)||!Array.isArray(p.mined)||!Array.isArray(p.filled))throw Error('terrain-sync-required');
 applyVolumeEdits(state.world,p.edits);state.world.mined=new Set(p.mined);state.world.filled=new Set(p.filled);state.epoch=data.epoch;return state.world;
}
