// Fixed world-coordinate broad phase for explicitly registered, static AABBs.
// Authoritative/solo/replica owners invalidate on geometry changes, not on
// health, process, reserve or lighting updates. Unregistered arrays retain
// their original linear behaviour (small fixtures and transient obstacle sets).
const BUCKET=192;
const indexes=new WeakMap();
const cell=v=>Math.floor(v/BUCKET);
const key=(x,y)=>x+':'+y;
const valid=p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.w)&&Number.isFinite(p.h)&&p.w>=0&&p.h>=0;
function build(props){
 const buckets=new Map(),extra=[];
 for(let i=0;i<props.length;i++){
  const p=props[i],entry={p,i};
  if(!valid(p)||p.w>8192||p.h>8192){extra.push(entry);continue;}
  const minX=cell(p.x),maxX=cell(p.x+p.w),minY=cell(p.y),maxY=cell(p.y+p.h);
  for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
   const k=key(x,y);let list=buckets.get(k);if(!list)buckets.set(k,list=[]);list.push(entry);
  }
 }
 return {length:props.length,buckets,extra};
}
export function registerPropIndex(props){indexes.set(props,build(props));return props;}
export function invalidatePropIndex(props){if(indexes.has(props))indexes.set(props,null);}
function indexFor(props){
 if(!indexes.has(props))return null;
 let index=indexes.get(props);
 if(!index||index.length!==props.length){index=build(props);indexes.set(props,index);}
 return index;
}
function safeBox(minX,minY,maxX,maxY){
 return Number.isFinite(minX)&&Number.isFinite(minY)&&Number.isFinite(maxX)&&Number.isFinite(maxY)&&
  minX<=maxX&&minY<=maxY&&maxX-minX<=32768&&maxY-minY<=32768;
}
// Returns true on the first exact collision. Candidate ordering is immaterial
// for a boolean query, so no allocation, sorting or deduplication is needed.
export function somePropNear(props,minX,minY,maxX,maxY,predicate){
 const index=indexFor(props);if(!index||!safeBox(minX,minY,maxX,maxY))return props.some(predicate);
 for(let y=cell(minY);y<=cell(maxY);y++)for(let x=cell(minX);x<=cell(maxX);x++){
  const list=index.buckets.get(key(x,y));if(list&&list.some(e=>predicate(e.p)))return true;
 }
 return index.extra.some(e=>predicate(e.p));
}
// Preserve the input order for target selection and path planning, including
// tie-breaking. The supplied strict predicate remains the narrow phase.
export function filterPropsNear(props,minX,minY,maxX,maxY,predicate){
 const index=indexFor(props);if(!index||!safeBox(minX,minY,maxX,maxY))return props.filter(predicate);
 const gathered=new Set(index.extra);
 for(let y=cell(minY);y<=cell(maxY);y++)for(let x=cell(minX);x<=cell(maxX);x++){
  for(const p of index.buckets.get(key(x,y))??[])gathered.add(p);
 }
 return [...gathered].filter(e=>predicate(e.p)).sort((a,b)=>a.i-b.i).map(e=>e.p);
}
