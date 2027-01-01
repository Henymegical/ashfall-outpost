export async function connectVolumeLocalWorker({seed,raw,volumeTestAccess=false,onSnapshot,onResult,onVolumeReset,onVolumeChunk}){
 if(typeof Worker==='undefined')throw Error('Worker unavailable');
 const worker=new Worker(new URL('./volume-local-worker.js',import.meta.url),{type:'module'});
 let closed=false,cache=raw??null,latest=null,resolveReady,rejectReady,saveSerial=0;const pendingSaves=new Map();
 const ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;});
 const timeout=setTimeout(()=>rejectReady(Error('Volume simulation worker timeout')),15000);
 worker.onmessage=({data})=>{
  const {kind,data:value}=data;
  if(kind==='ready'){clearTimeout(timeout);resolveReady(value);}
  else if(kind==='snapshot'){latest=value;onSnapshot(value);}
  else if(kind==='result')onResult(value);
  else if(kind==='reset')onVolumeReset?.(value);
  else if(kind==='chunk')onVolumeChunk?.(value);
  else if(kind==='save')cache=value;
  else if(kind==='save-confirm'){cache=value.save;const p=pendingSaves.get(value.id);if(p){pendingSaves.delete(value.id);p(cache);}}
  else if(kind==='error'){console.warn('Volume simulation worker',value);rejectReady(Error(value));}
 };
 worker.onerror=e=>rejectReady(Error(e.message||'Volume simulation worker error'));
 worker.postMessage({kind:'init',seed,raw,volumeTestAccess:volumeTestAccess===true});
 let result;try{result=await ready;}catch(e){worker.terminate();clearTimeout(timeout);throw e;}
 return {...result,worker:true,send(payload){if(!closed)worker.postMessage({kind:'command',payload});},
  setPaused(value){if(!closed)worker.postMessage({kind:'pause',value:Boolean(value)});},
  saveAsync(){if(closed)return Promise.resolve(cache);return new Promise(resolve=>{const id=++saveSerial;pendingSaves.set(id,resolve);worker.postMessage({kind:'save-confirm',id});setTimeout(()=>{if(pendingSaves.delete(id))resolve(null);},4000);});},
  save(){
   if(closed)return cache;worker.postMessage({kind:'save'});
   if(!cache||!latest)return cache;
   const player=latest.volumeActors?.local,personal=latest.players?.local;
   if(!player)return cache;
   const old=cache.players?.local??{};
   return {...cache,players:{...cache.players,local:{...old,actor:{position:player.position,forward:player.forward,facingWorld:player.facingWorld,health:player.health,travel:player.travel},bag:latest.bag??old.bag,stock:latest.stock??old.stock,gear:{suit:personal?.suitLevel??0,cutter:personal?.cutterLevel??0},equipped:personal?.equipped!==false}}};
  },
  close(){if(closed)return;closed=true;for(const resolve of pendingSaves.values())resolve(null);pendingSaves.clear();worker.postMessage({kind:'close'});setTimeout(()=>worker.terminate(),150);}
 };
}
