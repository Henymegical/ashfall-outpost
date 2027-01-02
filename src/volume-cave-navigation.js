import {caveSectionPreparing} from './volume-section-readiness.js';
import {CAVE_NOTE_TYPES,CAVE_NOTE_LIMIT,caveNoteWrite,caveNoteRemove,caveNotesNearby,restoreCaveNotes} from './volume-cave-notebook.js';
import {industrialCaveHint} from './volume-industrial-guide.js';
import {volumeTestRequested,volumeTrailKey} from './volume-test-access.js';
import {lineClearVolume} from '../shared/simulation/volume-combat.js';
import {volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {vlength,vsub,vnorm,vscale,vadd,vdot,volumeDepth} from '../shared/simulation/planet-volume.js';
const distance=(a,b)=>vlength(vsub(a,b));
export const CAVE_TRAIL_STEP=24,CAVE_TRAIL_LIMIT=512;
export function recordCaveTrail(trail,position,depth,canConnect=()=>false){
 // The route is a local notebook of actual traversed positions. Never
 // substitute a straight line to a distant entrance through solid terrain.
 if(depth<12)return {surface:[...position],points:[],known:true};
 const points=trail.points??[],last=points.at(-1),surface=trail.surface;
 if(!last){if(surface&&distance(position,surface)<100)return {surface,points:[[...surface],[...position]],known:true};return {surface:null,points:[[...position]],known:false};}
 if(distance(position,last)<CAVE_TRAIL_STEP)return trail;
 if(distance(position,last)>180)return {surface:null,points:[[...position]],known:false}; // teleport/respawn/fresh session
 // Backtracking reduces the route rather than accumulating loops. Restrict
 // both physical depth and distance, so stacked passage floors never merge.
 for(let i=points.length-2;i>=Math.max(0,points.length-80);i--)if(distance(position,points[i])<CAVE_TRAIL_STEP*.72&&Math.abs(vlength(position)-vlength(points[i]))<12&&canConnect(position,points[i]))return {...trail,points:[...points.slice(0,i+1),[...position]]};
 const next=[...points,[...position]];
 return next.length>CAVE_TRAIL_LIMIT?{surface:null,points:next.slice(-CAVE_TRAIL_LIMIT),known:false}:{...trail,points:next};
}
export function routeLength(trail,position){const p=trail.points??[];if(!p.length)return 0;let d=distance(position,p.at(-1));for(let i=1;i<p.length;i++)d+=distance(p[i],p[i-1]);return d;}
export function planBasis(camera,actor){
 const normal=actor.frame.up,right=vnorm(vsub(camera.right,vscale(normal,vdot(camera.right,normal))));
 // The map follows horizontal heading, not optical pitch. Looking up
 // through the real ceiling must not flip the route by 180 degrees.
 const up=vnorm([normal[1]*right[2]-normal[2]*right[1],normal[2]*right[0]-normal[0]*right[2],normal[0]*right[1]-normal[1]*right[0]]);return {right,up};
}
export function apertureMapPoints(section){
 if(!section?.mask)return [];const {radial,right,forward,base,n,side,step,mask}=section,out=[];
 for(let y=0;y<side;y++)for(let x=0;x<side;x++){const i=y*side+x;if(!mask[i])continue;const dir=vnorm(vadd(vscale(radial,base),vadd(vscale(right,(x-n)*step),vscale(forward,(y-n)*step))));
  const p=vscale(dir,section.floor&&Number.isFinite(section.floor[i])?section.floor[i]:base),edge=x===0||y===0||x===side-1||y===side-1||!mask[i-1]||!mask[i+1]||!mask[i-side]||!mask[i+side];out.push({point:p,edge});}
 return out;
}
// Only the authoritative installed cable is displayed. Clip by the local
// radial stratum as well as range: stacked passages are not a flat shortcut.
const validPoint=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
// Route notebook and length remain complete. The view is only a local radial
// section: horizontal projections of old, stacked floors are not walkable
// instructions on the current floor. Subdivision keeps sloping transitions.
export function caveTrailNavigation(trail,position,{depthBand=36,range=530}={}){
 if(!validPoint(position)||!Array.isArray(trail?.points)||!trail.points.every(validPoint))return {segments:[],crossings:[],entrance:null};
 const route=[...trail.points,position],radial=vlength(position),local=p=>Math.abs(vlength(p)-radial)<=depthBand&&distance(p,position)<=range;
 const segments=[],crossings=[];
 for(let i=1;i<route.length;i++){const a=route[i-1],delta=vsub(route[i],a),len=vlength(delta);if(len<.001)continue;const n=Math.max(1,Math.ceil(len/12));
  for(let j=0;j<n;j++){const from=vadd(a,vscale(delta,j/n)),to=vadd(a,vscale(delta,(j+1)/n)),f=local(from),t=local(to);if(f&&t)segments.push([from,to]);else if(f!==t){const near=f?from:to,far=f?to:from,offset=vlength(far)-radial;if(Math.abs(offset)>depthBand&&distance(near,position)<=range)crossings.push({point:near,kind:offset>0?'up':'down'});}}
 }
 const entrance=trail.known&&validPoint(trail.surface)&&local(trail.surface)?trail.surface:null;
 return {segments,crossings,entrance};
}
// A return target is the preceding *walked* breadcrumb, never the nearest
// point in 3D space. A neighbouring corridor/floor may be closer but sealed.
// Mark an uncertain segment rather than promise that a historical path is
// still traversable. No route finding or world-space arrows are involved.
export function caveTrailReturnStep(trail,position,canSee=()=>false,{minimum=12,maximum=60,depthBand=36}={}){
 if(!validPoint(position)||!Array.isArray(trail?.points)||!trail.points.length)return null;
 const radial=vlength(position);let point=null;
 for(let i=trail.points.length-1;i>=0;i--){const candidate=trail.points[i];if(!validPoint(candidate))return null;if(distance(candidate,position)>=minimum){point=candidate;break;}}
 if(!point)return null;const length=distance(point,position),rise=vlength(point)-radial;
 if(length>maximum||Math.abs(rise)>depthBand)return null;
 return {point,distance:length,rise,kind:rise>6?'up':rise< -6?'down':'level',status:canSee(position,point)?'visible':'check',known:Boolean(trail.known)};
}
const raised=(p,h)=>vadd(p,vscale(vnorm(p),h));
export function caveTrailVisibleLink(world,a,b){
 // A short, bounded check at two body heights. Even a clear visual line is
 // not a promise of footing or safety; the map only highlights a waypoint.
 return lineClearVolume(world,raised(a,9),raised(b,9))&&lineClearVolume(world,raised(a,22),raised(b,22));
}
export function caveTrailCanPrune(world,a,b){
 // Pruning a loop discards history, so use the actual body collision rule,
 // not just a ray through a crack. Also used for the single nearby map
 // waypoint; callers bound the distance, never scan the whole trail.
 if(!caveTrailVisibleLink(world,a,b))return false;
 const delta=vsub(b,a),steps=Math.max(1,Math.ceil(vlength(delta)/5));
 for(let i=0;i<=steps;i++){const p=vadd(a,vscale(delta,i/steps));if(!volumeCanOccupy(world,raised(p,.7)))return false;}
 return true;
}
export function restoreCaveTrail(raw){
 if(!raw||!Array.isArray(raw.points)||raw.points.length>CAVE_TRAIL_LIMIT||!raw.points.every(validPoint))return {surface:null,points:[],known:false};
 const surface=validPoint(raw.surface)?[...raw.surface]:null;return {surface,points:raw.points.map(p=>[...p]),known:Boolean(raw.known&&surface)};
}
export function caveHaulNavigation(haul,position,{depthBand=64,range=530}={}){
 if(!validPoint(position)||!Array.isArray(haul?.points)||haul.points.length<2||!haul.points.every(validPoint))return null;
 const points=haul.points,radial=vlength(position),local=p=>Math.abs(vlength(p)-radial)<=depthBand&&distance(p,position)<=range;
 let pathLength=0,nearest=Infinity,along=0;const segments=[];
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],delta=vsub(b,a),len=vlength(delta);if(len<.001)continue;
  const t=Math.max(0,Math.min(1,vdot(vsub(position,a),delta)/(len*len))),d=distance(position,vadd(a,vscale(delta,t)));if(d<nearest){nearest=d;along=pathLength+t*len;}pathLength+=len;
  const n=Math.max(1,Math.ceil(len/24));for(let j=0;j<n;j++){const from=vadd(a,vscale(delta,j/n)),to=vadd(a,vscale(delta,(j+1)/n));if(local(from)&&local(to))segments.push([from,to]);}
 }
 const lower=haul.mode!=='trace'?points.at(-1):null,head=haul.head?.base;
 const markers=[];if(validPoint(lower)&&local(lower))markers.push({kind:'lower',point:lower});if(validPoint(head)&&local(head))markers.push({kind:'head',point:head});
 return {segments,markers,nearest,along,remaining:Math.max(0,pathLength-along),length:pathLength,nearLine:nearest<=48,trace:haul.mode==='trace',headReason:haul.head?.reason??null};
}
export function caveNotebookDisplay({depth,cut,covered=false,physicalMode,open,blocked=false}){
 const available=depth>=22&&(cut>=.30||covered)&&!blocked;
 return {available,panel:available&&(open||!physicalMode),opener:available&&!open&&physicalMode,notebook:available&&open};
}
export function attachVolumeCaveNavigation(scene,state){
 const panel=document.createElement('section');panel.id='volume-cave-map';panel.className='panel';panel.hidden=true;panel.setAttribute('aria-label','Карта исследованного прохода');
 const button=document.createElement('button');button.type='button';button.textContent='Карта недр · M';button.className='volume-cave-map-toggle';button.setAttribute('aria-expanded','true');
 const map=document.createElement('canvas');map.width=174;map.height=138;const ctx=map.getContext('2d');const description=document.createElement('div');description.className='volume-cave-map-caption';
 const noteControls=document.createElement('div');noteControls.className='volume-cave-note-controls';const noteType=document.createElement('select');noteType.setAttribute('aria-label','Тип полевой метки');for(const [kind,meta] of Object.entries(CAVE_NOTE_TYPES)){const option=document.createElement('option');option.value=kind;option.textContent=meta.label;noteType.append(option);}const noteAdd=document.createElement('button'),noteRemove=document.createElement('button');noteAdd.type=noteRemove.type='button';noteAdd.textContent='+';noteRemove.textContent='−';noteAdd.title='Записать своё текущее место';noteRemove.title='Удалить только ближайшую метку в этом проходе';noteAdd.setAttribute('aria-label','Поставить полевую метку');noteRemove.setAttribute('aria-label','Удалить ближайшую полевую метку');noteControls.append(noteType,noteAdd,noteRemove);noteControls.addEventListener('keydown',event=>event.stopPropagation());noteType.addEventListener('change',()=>noteType.blur());panel.append(button,map,description,noteControls);document.body.append(panel);
 const opener=document.createElement('button');opener.id='volume-cave-map-open';opener.type='button';opener.className='panel';opener.textContent='Карта · M';opener.title='Открыть необязательный журнал маршрута';opener.hidden=true;opener.setAttribute('aria-controls','volume-cave-map');(document.querySelector?.('#render-controls')??document.body).append(opener);
 let industrialGuide=false,open=!state.interiorEnabled,lastDraw=-Infinity,lastSave=-Infinity,trail={surface:null,points:[],known:false},notes=[],noteFeedback='',noteFeedbackUntil=0,aperture=null,points=[];const key=volumeTrailKey(state.world.seed,volumeTestRequested(location.search)),solo=!new URLSearchParams(location.search).has('coop');
 if(solo)try{const raw=JSON.parse(localStorage.getItem(key));trail=restoreCaveTrail(raw);notes=restoreCaveNotes(raw?.notes);}catch{}
 const saveTrail=()=>{if(solo&&!state.restarting&&state.session&&scene.snapshot?.worldMode==='volume')try{localStorage.setItem(key,JSON.stringify({...trail,notes}));}catch{}};window.addEventListener('pagehide',saveTrail);
 state.caveReturnTrail=()=>({known:trail.known,surface:trail.surface,length:routeLength(trail,state.actor.position)});
 state.setIndustrialGuide=value=>{industrialGuide=Boolean(value);lastDraw=-Infinity;};
 state.resetCaveNavigation=(discard=false)=>{if(discard)notes=[];trail={surface:null,points:[],known:false};aperture=null;points=[];lastDraw=-Infinity;lastSave=-Infinity;state.caveMapMetrics=null;panel.hidden=true;opener.hidden=true;state.caveNotebookVisible=false;state.interiorMapOpen=false;open=!state.interiorEnabled;if(discard&&solo)try{localStorage.removeItem(key);}catch{};};
 function toggle(){if(panel.hidden&&opener.hidden)return;open=!open;state.interiorMapOpen=open;lastDraw=-Infinity;button.setAttribute('aria-expanded',String(open));button.blur();}
 const changeNote=remove=>{if(panel.hidden||!open||!state.actor?.grounded||!state.session||scene.inBag||state.menuOpen)return;const result=remove?caveNoteRemove(notes,state.actor.position):caveNoteWrite(notes,state.actor.position,noteType.value);notes=result.notes;noteFeedback={added:'Метка записана',updated:'Метка обновлена',removed:'Метка удалена',missing:'Нет метки рядом',full:'Журнал заполнен · удалите старую метку'}[result.status]??'';noteFeedbackUntil=performance.now()+2400;lastDraw=-Infinity;saveTrail();};
 noteAdd.addEventListener('click',()=>{changeNote(false);noteAdd.blur();});noteRemove.addEventListener('click',()=>{changeNote(true);noteRemove.blur();});button.addEventListener('click',toggle);opener.addEventListener('click',()=>{toggle();opener.blur?.();});scene.input.keyboard.on('keydown-M',e=>{if((scene.keyActionGate?.(e)??!e.repeat)&&!scene.inBag&&!state.menuOpen)toggle();});
 state.drawCaveNavigation=time=>{
  if(!state.session||scene.snapshot?.worldMode!=='volume'||!scene.snapshot?.volumeActors?.[state.session.playerId])return;
  const actor=state.actor,position=actor.position,depth=volumeDepth(state.world,position);trail=recordCaveTrail(trail,position,depth,(a,b)=>caveTrailCanPrune(state.world,a,b));const interior=Boolean(state.camera?.interior),mapOpen=open;map.hidden=!mapOpen;description.hidden=!mapOpen;noteControls.hidden=!mapOpen;const display=caveNotebookDisplay({depth,cut:state.cutaway??0,covered:Boolean(state.caveLens?.covered),physicalMode:Boolean(state.interiorEnabled),open:mapOpen,blocked:scene.inBag||state.menuOpen});
  // One explicit map preference survives the cutaway/physical camera
  // handover. Never auto-open for one transition frame and then hide it.
  panel.hidden=!display.panel;opener.hidden=!display.opener;state.caveNotebookVisible=display.notebook;state.interiorMapOpen=display.notebook;button.setAttribute('aria-expanded',String(mapOpen));
  if(solo&&time-lastSave>2000){lastSave=time;saveTrail();}
  // The return route belongs to the notebook only; never paint arrows over natural rock.
  if(panel.hidden||!mapOpen||time-lastDraw<125||!ctx)return;lastDraw=time;
  const cut=interior?state.renderer.notebookAperture:state.renderer.aperture;if(cut!==aperture){aperture=cut;points=apertureMapPoints(cut);}
  const {right,up}=planBasis(state.camera,actor),cx=map.width/2,cy=map.height/2,scale=.24,xy=p=>{const d=vsub(p,position);return [cx+vdot(d,right)*scale,cy-vdot(d,up)*scale];};
  ctx.fillStyle='#141b24';ctx.fillRect(0,0,map.width,map.height);ctx.strokeStyle='#283544';ctx.lineWidth=1;for(let x=7;x<map.width;x+=16){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,map.height);ctx.stroke();}for(let y=5;y<map.height;y+=16){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(map.width,y);ctx.stroke();}
  const size=Math.max(2.5,(cut?.step??16)*scale*1.3);
  for(const p of points){const [x,y]=xy(p.point);if(x< -size||y< -size||x>map.width+size||y>map.height+size)continue;ctx.fillStyle=p.edge?'#50605e':'#78857a';ctx.fillRect(Math.floor(x-size/2),Math.floor(y-size/2),size,size);}
  const haul=caveHaulNavigation(scene.snapshot?.volumeHaul,position);let cableMarkers=0;
  if(haul){ctx.strokeStyle='#79b7c8';ctx.lineWidth=1.5;ctx.setLineDash(haul.trace?[2,3]:[5,3]);ctx.beginPath();for(const [a,b] of haul.segments){const [x,y]=xy(a),[u,v]=xy(b);ctx.moveTo(x,y);ctx.lineTo(u,v);}ctx.stroke();ctx.setLineDash([]);
   for(const marker of haul.markers){const [x,y]=xy(marker.point);if(x<5||x>map.width-5||y<5||y>map.height-5)continue;cableMarkers++;ctx.strokeStyle=marker.kind==='head'?'#d4ebf3':'#79b7c8';ctx.fillStyle='#192e38';ctx.lineWidth=1.5;ctx.fillRect(x-4,y-4,8,8);ctx.strokeRect(x-4,y-4,8,8);if(marker.kind==='head'){ctx.fillStyle='#d4ebf3';ctx.fillRect(x-1,y-1,2,2);}}
  }
  const route=caveTrailNavigation(trail,position);let routeCrossings=0;const crossingKinds=new Set();ctx.lineWidth=1.5;ctx.strokeStyle='#e6b781';ctx.setLineDash([3,3]);ctx.beginPath();let lastRoutePoint=null;for(const [a,b] of route.segments){const [x,y]=xy(a),[u,v]=xy(b);if(!lastRoutePoint||distance(a,lastRoutePoint)>.01)ctx.moveTo(x,y);ctx.lineTo(u,v);lastRoutePoint=b;}ctx.stroke();ctx.setLineDash([]);
  for(const crossing of route.crossings){const [x,y]=xy(crossing.point);if(x<6||x>map.width-6||y<6||y>map.height-6)continue;routeCrossings++;crossingKinds.add(crossing.kind);const dir=crossing.kind==='up'?-1:1;ctx.fillStyle='#141b24';ctx.fillRect(x-5,y-5,10,10);ctx.strokeStyle='#e6b781';ctx.beginPath();ctx.moveTo(x-3,y-2*dir);ctx.lineTo(x,y+3*dir);ctx.lineTo(x+3,y-2*dir);ctx.stroke();}
  const returnStep=caveTrailReturnStep(trail,position,(a,b)=>caveTrailCanPrune(state.world,a,b));
  if(returnStep){const [x,y]=xy(returnStep.point);if(x>=5&&x<=map.width-5&&y>=5&&y<=map.height-5){
   ctx.strokeStyle=returnStep.status==='visible'?'#f5cb91':'#df8a79';ctx.lineWidth=1.5;
   if(returnStep.status==='visible'){ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(x,y);ctx.stroke();}
   ctx.strokeRect(Math.round(x)-5,Math.round(y)-5,10,10);
   if(returnStep.status==='check'){ctx.beginPath();ctx.moveTo(x-3,y-3);ctx.lineTo(x+3,y+3);ctx.moveTo(x+3,y-3);ctx.lineTo(x-3,y+3);ctx.stroke();}
  }}
  if(route.entrance){const [x,y]=xy(route.entrance);if(x>=5&&x<=map.width-5&&y>=5&&y<=map.height-5){ctx.fillStyle='#eac098';ctx.fillRect(x-3,y-3,6,6);ctx.strokeStyle='#362721';ctx.strokeRect(x-3,y-3,6,6);}}
  const guide=industrialGuide?industrialCaveHint(state.world,position,scene.snapshot?.research?.volume,points):null;
  if(guide?.point){const [x,y]=xy(guide.point);if(x>=5&&x<=map.width-5&&y>=5&&y<=map.height-5){ctx.strokeStyle='#a5d6c6';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(x,y-5);ctx.lineTo(x+5,y);ctx.lineTo(x,y+5);ctx.lineTo(x-5,y);ctx.closePath();ctx.stroke();}}
  const localNotes=caveNotesNearby(notes,position);let visibleNotes=0;
  for(const note of localNotes){const [x,y]=xy(note.position);if(x<6||x>map.width-6||y<6||y>map.height-6)continue;visibleNotes++;const meta=CAVE_NOTE_TYPES[note.kind];ctx.fillStyle='#19232c';ctx.fillRect(Math.round(x)-5,Math.round(y)-5,10,10);ctx.strokeStyle=meta.color;ctx.lineWidth=1.5;ctx.beginPath();
   if(note.kind==='danger'){ctx.moveTo(x,y-4);ctx.lineTo(x+4,y+4);ctx.lineTo(x-4,y+4);ctx.closePath();}
   else if(note.kind==='ore'){ctx.moveTo(x,y-4);ctx.lineTo(x+4,y);ctx.lineTo(x,y+4);ctx.lineTo(x-4,y);ctx.closePath();}
   else if(note.kind==='fork'){ctx.moveTo(x,y+4);ctx.lineTo(x,y);ctx.lineTo(x-4,y-4);ctx.moveTo(x,y);ctx.lineTo(x+4,y-4);}
   else{ctx.rect(x-3,y-3,6,6);}ctx.stroke();
  }
  noteAdd.disabled=!actor.grounded;noteRemove.disabled=!actor.grounded||!localNotes.some(n=>n.distance<=24&&Math.abs(n.rise)<=8);
  // White actor marker rotates with its actual world facing.
  const facing=actor.facingWorld??actor.frame.forward,fx=vdot(facing,right),fy=-vdot(facing,up),a=Math.atan2(fy,fx);ctx.fillStyle='#e7eae1';ctx.beginPath();ctx.moveTo(cx+Math.cos(a)*7,cy+Math.sin(a)*7);ctx.lineTo(cx+Math.cos(a+2.35)*5,cy+Math.sin(a+2.35)*5);ctx.lineTo(cx+Math.cos(a-2.35)*5,cy+Math.sin(a-2.35)*5);ctx.closePath();ctx.fill();
  description.textContent=trail.known&&trail.surface?'Обратный путь · '+Math.round(routeLength(trail,position))+' м':'Обратный путь ещё не записан';
  if(!interior&&caveSectionPreparing(state.camera.cutaway??0,depth,cut,state.renderer.sectionReady))description.textContent+='\nСечение подгружается…';
  if(returnStep){description.textContent+='\n'+(returnStep.known?'След. отметка':'Старая отметка')+' · '+Math.round(returnStep.distance)+' м'+(returnStep.kind==='up'?' ↑':returnStep.kind==='down'?' ↓':'');if(returnStep.status==='check')description.textContent+='\n! Проверь изгиб или преграду';}
  if(routeCrossings)description.textContent+='\nПереход · '+[crossingKinds.has('up')?'↑ выше':null,crossingKinds.has('down')?'↓ ниже':null].filter(Boolean).join(' · ');
  if(haul?.nearLine){description.textContent+='\nКабель · '+(haul.trace?'прокладка':('верх '+Math.round(haul.along)+' м · низ '+Math.round(haul.remaining)+' м'));if(haul.headReason==='vein-exhausted-or-out-of-reach'||haul.headReason==='foundation-protected')description.textContent+=' · грань исчерпана';}
  else if(cableMarkers)description.textContent+='\nГолубая метка · шахтная линия';
  if(guide)description.textContent+='\n'+guide.label;if(localNotes.length){const n=localNotes[0];description.textContent+='\n'+CAVE_NOTE_TYPES[n.kind].label+' · '+Math.round(n.distance)+' м по прямой';}if(noteFeedback&&performance.now()<noteFeedbackUntil)description.textContent+='\n'+noteFeedback;description.style.whiteSpace=caveSectionPreparing(state.camera.cutaway??0,depth,cut,state.renderer.sectionReady)||localNotes.length||noteFeedback&&performance.now()<noteFeedbackUntil||guide||haul?.nearLine||cableMarkers||routeCrossings||returnStep?'pre-line':'';
  state.caveMapMetrics={notes:{total:notes.length,visible:visibleNotes,nearest:localNotes[0]?{kind:localNotes[0].kind,distance:Math.round(localNotes[0].distance),rise:Math.round(localNotes[0].rise)}:null,limit:CAVE_NOTE_LIMIT},guide:guide?.material??null,guideVisible:!!guide?.point,points:points.length,trail:trail.points.length,known:trail.known,length:routeLength(trail,position),routeSegments:route.segments.length,routeCrossings,returnStep:returnStep?{distance:Math.round(returnStep.distance),rise:Math.round(returnStep.rise),kind:returnStep.kind,status:returnStep.status,known:returnStep.known}:null,depth,haul:haul?{segments:haul.segments.length,markers:cableMarkers,nearLine:haul.nearLine,along:Math.round(haul.along),remaining:Math.round(haul.remaining)}:null};
 };
 scene.events.once('shutdown',()=>{saveTrail();window.removeEventListener('pagehide',saveTrail);panel.remove();opener.remove();});
}
