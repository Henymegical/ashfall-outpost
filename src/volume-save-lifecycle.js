// A restart retires this page's entire save writer, including a worker
// response already in flight and pagehide/shutdown callbacks during reload.
// A new page creates a new lifecycle for the same seed.
export function createVolumeSaveLifecycle(storage,key,getSession){
 let retired=false;
 const write=data=>{if(retired||!data)return false;storage().setItem(key,JSON.stringify(data));return true;};
 return {
  save(){if(retired)return false;const session=getSession();return session?.save?write(session.save()):false;},
  async saveAsync(){if(retired)return false;const session=getSession();if(!session?.save)return false;return write(session.saveAsync?await session.saveAsync():session.save());},
  discard(){if(retired)return false;retired=true;try{storage().removeItem(key);return true;}catch(error){retired=false;throw error;}},
  retire(){retired=true;},
  get retired(){return retired;},
 };
}
