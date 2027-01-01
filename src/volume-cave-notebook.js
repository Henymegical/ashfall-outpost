import {vlength,vsub} from '../shared/simulation/planet-volume.js';
export const CAVE_NOTE_LIMIT=48;
export const CAVE_NOTE_TYPES=Object.freeze({
 fork:{label:'Развилка',color:'#e4c990'},
 ore:{label:'Рудная жила',color:'#92d3c3'},
 danger:{label:'Опасность',color:'#e08983'},
 camp:{label:'Ориентир',color:'#b8b7ef'}
});
const point=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)&&vlength(p)>100&&vlength(p)<10000;
const type=k=>Object.prototype.hasOwnProperty.call(CAVE_NOTE_TYPES,k);
const distance=(a,b)=>vlength(vsub(a,b));
const local=(a,b,range,band)=>distance(a,b)<=range&&Math.abs(vlength(a)-vlength(b))<=band;
// Notes are a personal record of a place the player actually stood at, not
// a deposit scanner, body path, construction or authoritative resource.
export function restoreCaveNotes(raw){
 if(!Array.isArray(raw))return [];
 const marks=[];
 for(const a of raw.slice(0,CAVE_NOTE_LIMIT)){
  if(!a||!type(a.kind)||!point(a.position))continue;
  if(marks.some(m=>local(m.position,a.position,18,8)))continue;
  marks.push({kind:a.kind,position:[...a.position]});
 }
 return marks;
}
export function caveNoteWrite(notes,position,kind){
 if(!type(kind)||!point(position))return {notes,status:'invalid'};
 const near=notes.findIndex(m=>local(m.position,position,18,8));
 if(near>=0){const next=notes.slice();next[near]={kind,position:[...position]};return {notes:next,status:'updated'};}
 if(notes.length>=CAVE_NOTE_LIMIT)return {notes,status:'full'};
 return {notes:[...notes,{kind,position:[...position]}],status:'added'};
}
export function caveNoteRemove(notes,position){
 if(!point(position))return {notes,status:'invalid'};
 let index=-1,best=Infinity;
 for(let i=0;i<notes.length;i++)if(local(notes[i].position,position,24,8)){const d=distance(notes[i].position,position);if(d<best){best=d;index=i;}}
 return index<0?{notes,status:'missing'}:{notes:notes.filter((_,i)=>i!==index),status:'removed'};
}
export function caveNotesNearby(notes,position,{range=530,depthBand=36}={}){
 if(!point(position))return [];
 return notes.filter(m=>local(m.position,position,range,depthBand)).map(m=>({...m,distance:distance(m.position,position),rise:vlength(m.position)-vlength(position)})).sort((a,b)=>a.distance-b.distance);
}
