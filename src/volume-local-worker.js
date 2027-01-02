import {connectLocal} from './session/local-session.js';
let session=null,lastRevision=-1,lastSave=-Infinity,lastTime=0,lastText=null;
const send=(kind,data)=>self.postMessage({kind,data});
const encode=()=>JSON.stringify(session.save());
function save(force=false){if(!session?.save)return;if(force||lastTime-lastSave>=400){lastSave=lastTime;const text=encode();if(text!==lastText){lastText=text;send('save',text);}}}
self.onmessage=({data})=>{
 try{
  if(data.kind==='init'){
   session?.close();lastRevision=-1;lastSave=-Infinity;lastTime=0;lastText=null;
   session=connectLocal({volume:true,seed:data.seed,raw:data.raw,volumeTestAccess:data.volumeTestAccess===true,
    onSnapshot:s=>{lastTime=s.time;const changed=s.volumeRevision!==lastRevision;lastRevision=s.volumeRevision;save(changed);send('snapshot',s);},
    // The complete new save precedes the UI acknowledgement. A reload after
    // observing a mining/industry result cannot mix its bag with old rock.
    onResult:r=>{save(true);send('result',r);},onVolumeReset:r=>send('reset',r),onVolumeChunk:r=>send('chunk',r)});
   send('ready',{playerId:session.playerId,roomId:null});save(true);
  }else if(data.kind==='command')session?.send(data.payload);
  else if(data.kind==='pause'){session?.setPaused?.(Boolean(data.value));save(true);}
  else if(data.kind==='save-confirm'&&session?.save){const saveText=encode();lastText=saveText;send('save-confirm',{id:data.id,saveText});}
  else if(data.kind==='save')save(true);
  else if(data.kind==='close'){save(true);session?.close();self.close();}
 }catch(error){send('error',String(error?.stack??error));}
};
