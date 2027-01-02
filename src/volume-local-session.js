export async function connectVolumeLocalWorker({seed,raw,volumeTestAccess=false,onSnapshot,onResult,onVolumeReset,onVolumeChunk}){
 if(typeof Worker==='undefined')throw Error('Worker unavailable');
 const worker=new Worker(new URL('./volume-local-worker.js',import.meta.url),{type:'module'});
 // A single complete authoritative save travels as immutable text. Do not
 // overwrite its bag/actor from a later lightweight render snapshot: the
 // terrain, production and evidence in that earlier save may not match.
 let closed=false,cacheText=raw?JSON.stringify(raw):null,resolveReady,rejectReady,saveSerial=0;const pendingSaves=new Map();
 const ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;});
 const timeout=setTimeout(()=>rejectReady(Error('Volume simulation worker timeout')),15000);
 worker.onmessage=({data})=>{
  const {kind,data:value}=data;
  if(kind==='ready'){clearTimeout(timeout);resolveReady(value);}
  else if(kind==='snapshot')onSnapshot(value);
  else if(kind==='result')onResult(value);
  else if(kind==='reset')onVolumeReset?.(value);
  else if(kind==='chunk')onVolumeChunk?.(value);
  else if(kind==='save'&&typeof value==='string')cacheText=value;
  else if(kind==='save-confirm'){if(typeof value.saveText==='string')cacheText=value.saveText;const p=pendingSaves.get(value.id);if(p){pendingSaves.delete(value.id);clearTimeout(p.timer);p.resolve(typeof value.saveText==='string'?value.saveText:null);}}
  else if(kind==='error'){console.warn('Volume simulation worker',value);rejectReady(Error(value));}
 };
 worker.onerror=e=>rejectReady(Error(e.message||'Volume simulation worker error'));
 worker.postMessage({kind:'init',seed,raw,volumeTestAccess:volumeTestAccess===true});
 let result;try{result=await ready;}catch(e){worker.terminate();clearTimeout(timeout);throw e;}
 const saveText=()=>{if(!closed)worker.postMessage({kind:'save'});return cacheText;};
 const saveTextAsync=()=>{if(closed)return Promise.resolve(cacheText);return new Promise(resolve=>{const id=++saveSerial,timer=setTimeout(()=>{if(pendingSaves.delete(id))resolve(null);},4000);pendingSaves.set(id,{resolve,timer});worker.postMessage({kind:'save-confirm',id});});};
 const decode=text=>text?JSON.parse(text):null;
 return {...result,worker:true,send(payload){if(!closed)worker.postMessage({kind:'command',payload});},
  setPaused(value){if(!closed)worker.postMessage({kind:'pause',value:Boolean(value)});},
  saveText,saveTextAsync,
  saveAsync:async()=>decode(await saveTextAsync()),
  save:()=>decode(saveText()),
  close(){if(closed)return;closed=true;for(const p of pendingSaves.values()){clearTimeout(p.timer);p.resolve(null);}pendingSaves.clear();worker.postMessage({kind:'close'});setTimeout(()=>worker.terminate(),150);}
 };
}
