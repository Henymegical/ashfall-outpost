import {connectLocal} from '../coop-build/src/coop/local-session.js';
let session=null,lastRevision=-1,lastSave=-Infinity,lastTime=0;
const send=(kind,data)=>self.postMessage({kind,data});
function save(force=false){if(!session?.save)return;if(force||lastTime-lastSave>=400){lastSave=lastTime;send('save',session.save());}}
self.onmessage=({data})=>{
 try{
  if(data.kind==='init'){
   session?.close();
   session=connectLocal({volume:true,seed:data.seed,raw:data.raw,volumeTestAccess:data.volumeTestAccess===true,
    onSnapshot:s=>{lastTime=s.time;send('snapshot',s);const changed=s.volumeRevision!==lastRevision;lastRevision=s.volumeRevision;save(changed);},
    onResult:r=>{send('result',r);save(true);},onVolumeReset:r=>send('reset',r),onVolumeChunk:r=>send('chunk',r)});
   send('ready',{playerId:session.playerId,roomId:null});save(true);
  }else if(data.kind==='command')session?.send(data.payload);
  else if(data.kind==='pause'){session?.setPaused?.(Boolean(data.value));save(true);}
  else if(data.kind==='save-confirm'&&session?.save)send('save-confirm',{id:data.id,save:session.save()});
  else if(data.kind==='save')save(true);
  else if(data.kind==='close'){save(true);session?.close();self.close();}
 }catch(error){send('error',String(error?.stack??error));}
};
