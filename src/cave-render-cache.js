// Retain only recently visited immutable material textures. A physical floor
// may survive an adjacent stream boundary; reference counts keep its texture
// alive. Any excavation dirties the entry so a later exact-key query cannot
// accidentally reuse older pixels. Both count and estimated canvas/GPU bytes
// are bounded, and active entries are never reclaimed.
export class CaveRenderCache{
 constructor(remove,{maxEntries=3,maxBytes=176*1024*1024}={}){this.remove=remove;this.maxEntries=maxEntries;this.maxBytes=maxBytes;this.entries=new Map();this.clock=0;this.serial=0;}
 key(logical){return logical+'-'+ ++this.serial;}
 canReuse(logical){return [...this.entries.values()].some(e=>e.logical===logical&&!e.dirty&&e.refs===0);}
 take(logical){const e=[...this.entries.values()].filter(e=>e.logical===logical&&!e.dirty&&e.refs===0).sort((a,b)=>b.last-a.last)[0];if(!e)return null;e.refs++;e.last=++this.clock;return e;}
 store(logical,key,data,bytes){const entry={logical,key,data,bytes,refs:1,dirty:false,last:++this.clock};this.entries.set(key,entry);this.prune();return entry;}
 dirty(e){if(e)e.dirty=true;}
 release(e){if(!e||!this.entries.has(e.key))return;e.refs=Math.max(0,e.refs-1);e.last=++this.clock;this.prune();}
 prune(){
  const evict=e=>{this.entries.delete(e.key);this.remove(e.key);};
  for(const e of [...this.entries.values()])if(e.dirty&&!e.refs)evict(e);
  let bytes=[...this.entries.values()].reduce((n,e)=>n+e.bytes,0);
  for(const e of [...this.entries.values()].filter(e=>!e.refs).sort((a,b)=>a.last-b.last)){
   if(this.entries.size<=this.maxEntries&&bytes<=this.maxBytes)break;
   bytes-=e.bytes;evict(e);
  }
 }
 get info(){return {count:this.entries.size,bytes:[...this.entries.values()].reduce((n,e)=>n+e.bytes,0)};}
}
const owner=new WeakMap();
export function caveRenderCache(textures){let cache=owner.get(textures);if(!cache){cache=new CaveRenderCache(key=>{if(textures.exists(key))textures.remove(key);});owner.set(textures,cache);}return cache;}
