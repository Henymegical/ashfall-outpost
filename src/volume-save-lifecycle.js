// A restart retires this page's entire save writer, including a worker
// response already in flight and pagehide/shutdown callbacks during reload.
// A new page creates a new lifecycle for the same seed.
export function createVolumeSaveLifecycle(storage,key,getSession){
 let retired=false;
 const writeText=text=>{if(retired||typeof text!=='string'||!text)return false;storage().setItem(key,text);return true;};
 const write=data=>!retired&&data?writeText(JSON.stringify(data)):false;
 return {
  save(){if(retired)return false;const session=getSession();return session?.saveText?writeText(session.saveText()):session?.save?write(session.save()):false;},
  async saveAsync(){if(retired)return false;const session=getSession();if(session?.saveTextAsync)return writeText(await session.saveTextAsync());if(!session?.save)return false;return write(session.saveAsync?await session.saveAsync():session.save());},
  discard(){if(retired)return false;retired=true;try{storage().removeItem(key);return true;}catch(error){retired=false;throw error;}},
  retire(){retired=true;},
  get retired(){return retired;},
 };
}
