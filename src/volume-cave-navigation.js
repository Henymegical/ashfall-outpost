import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {lineClearVolume} from '../shared/simulation/volume-combat.js';
import {vlength,vsub,vnorm,vscale,vadd,vdot,volumeDepth} from '../shared/simulation/planet-volume.js';
const distance=(a,b)=>vlength(vsub(a,b));
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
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
export function planBasis(camera,actor){const normal=actor.frame.up,right=vnorm(vsub(camera.right,vscale(normal,vdot(camera.right,normal)))),up=vnorm(vsub(camera.up,vscale(normal,vdot(camera.up,normal))));return {right,up};}
export function apertureMapPoints(section){
 if(!section?.mask)return [];const {radial,right,forward,base,n,side,step,mask}=section,out=[];
 for(let y=0;y<side;y++)for(let x=0;x<side;x++){const i=y*side+x;if(!mask[i])continue;const dir=vnorm(vadd(vscale(radial,base),vadd(vscale(right,(x-n)*step),vscale(forward,(y-n)*step))));
  const p=vscale(dir,section.floor&&Number.isFinite(section.floor[i])?section.floor[i]:base),edge=x===0||y===0||x===side-1||y===side-1||!mask[i-1]||!mask[i+1]||!mask[i-side]||!mask[i+side];out.push({point:p,edge});}
 return out;
}
// Small return marks follow only walked, connected floor. Never point to an
// entrance through a wall, draw on adjacent vertically stacked chambers,
// or invent a route when the explorer has not recorded an actual way back.
export function caveReturnMarks(trail,position,{floor=p=>p,clear=()=>true,max=4}={}){
 if(!trail.known||!trail.surface)return [];
 const route=trail.points??[],out=[];let along=0,last=position,previousMark=-Infinity;
 for(let i=route.length-1;i>0&&out.length<max;i--){
  const at=route[i],toward=route[i-1];along+=distance(at,last);last=at;
  if(along>240||distance(at,position)>205)break;
  if(along<25||along-previousMark<42)continue;
  const up=vnorm(at),delta=vsub(toward,at),heading=vnorm(vsub(delta,vscale(up,vdot(delta,up))));
  if(vlength(heading)<.5||!clear(position,at)||!clear(at,toward))continue;
  const side=vnorm([heading[1]*up[2]-heading[2]*up[1],heading[2]*up[0]-heading[0]*up[2],heading[0]*up[1]-heading[1]*up[0]]);
  const points=[vadd(vadd(at,vscale(heading,-7.5)),vscale(side,-8)),vadd(at,vscale(heading,7.5)),vadd(vadd(at,vscale(heading,-7.5)),vscale(side,8))].map(floor);
  if(points.some(p=>!p))continue;
  out.push({at,points,alpha:clamp(1-along/250,.15,.9)});previousMark=along;
 }
 return out;
}
export function attachVolumeCaveNavigation(scene,state){
 const panel=document.createElement('section');panel.id='volume-cave-map';panel.className='panel';panel.hidden=true;panel.setAttribute('aria-label','Карта исследованного прохода');
 const button=document.createElement('button');button.type='button';button.textContent='Карта недр · M';button.className='volume-cave-map-toggle';button.setAttribute('aria-expanded','true');
 const map=document.createElement('canvas');map.width=174;map.height=138;const ctx=map.getContext('2d');const description=document.createElement('div');description.className='volume-cave-map-caption';panel.append(button,map,description);document.body.append(panel);
 let open=true,lastDraw=-Infinity,lastSave=-Infinity,trail={surface:null,points:[],known:false},aperture=null,points=[];const floorGuide=scene.add.graphics().setDepth(9410).setName('volume-cave-return-guide');let guide=[],guideAt=-Infinity,guidePosition=null,guideRevision=-1;const key='ashfall.cave-trail.v1.'+state.world.seed,solo=!new URLSearchParams(location.search).has('coop');
 if(solo)try{const raw=JSON.parse(localStorage.getItem(key));if(raw&&Array.isArray(raw.points)&&raw.points.length<=CAVE_TRAIL_LIMIT&&raw.points.every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)))trail=raw;}catch{}
 const saveTrail=()=>{if(solo&&state.session&&scene.snapshot?.worldMode==='volume')try{localStorage.setItem(key,JSON.stringify(trail));}catch{}};window.addEventListener('pagehide',saveTrail);
 function toggle(){if(panel.hidden)return;open=!open;map.hidden=!open;description.hidden=!open;button.setAttribute('aria-expanded',String(open));button.blur();}
 button.addEventListener('click',toggle);scene.input.keyboard.on('keydown-M',e=>{if(!e.repeat&&!scene.inBag&&!state.menuOpen)toggle();});
 state.drawCaveNavigation=time=>{
  if(!state.session||scene.snapshot?.worldMode!=='volume'||!scene.snapshot?.volumeActors?.[state.session.playerId])return;
  const actor=state.actor,position=actor.position,depth=volumeDepth(state.world,position);trail=recordCaveTrail(trail,position,depth,(a,b)=>lineClearVolume(state.world,vadd(a,vscale(vnorm(a),14)),vadd(b,vscale(vnorm(b),14))));panel.hidden=depth<22||scene.inBag||state.menuOpen;
  if(solo&&time-lastSave>2000){lastSave=time;saveTrail();}
  floorGuide.clear();
  if(!panel.hidden&&state.cutaway>.78&&trail.known){
   const rev=state.worldEditRevision??0;
   if(!guidePosition||time-guideAt>220||distance(position,guidePosition)>12||rev!==guideRevision){
    guideAt=time;guidePosition=[...position];guideRevision=rev;
    const raised=p=>vadd(p,vscale(vnorm(p),10));
    guide=caveReturnMarks(trail,position,{floor:p=>{const up=vnorm(p),hit=raycastVolume(state.world,vadd(p,vscale(up,8)),vscale(up,-1),26);return hit&&vdot(hit.normal,up)>.55?vadd(hit.point,vscale(hit.normal,1.1)):null;},clear:(a,b)=>lineClearVolume(state.world,raised(a),raised(b))});
   }
   let drawn=0;
   for(const g of guide){if(!state.renderer.isSectionVisible(g.at,state.camera,true)||g.points.some(p=>!state.renderer.isSectionVisible(p,state.camera,true)))continue;
    const projected=g.points.map(p=>projectPlanetPoint(state.camera,p));if(projected.some(p=>!p))continue;
    const alpha=g.alpha*clamp((state.cutaway-.78)/.22,0,1)*.80;
    // Ground strokes are subdued, below sprites, with a tiny dark backing
    // for legibility on mineral deposits. They move with physical projection.
    floorGuide.lineStyle(4,0x211c21,alpha*.8).strokePoints(projected,false,false);
    floorGuide.lineStyle(2,0xe3bd83,alpha).strokePoints(projected,false,false);drawn++;
   }
   state.caveGuideMetrics={prepared:guide.length,drawn};
  }else{guide=[];guidePosition=null;state.caveGuideMetrics={prepared:0,drawn:0};}
  if(panel.hidden||!open||time-lastDraw<125||!ctx)return;lastDraw=time;
  const cut=state.renderer.aperture;if(cut!==aperture){aperture=cut;points=apertureMapPoints(cut);}
  const {right,up}=planBasis(state.camera,actor),cx=map.width/2,cy=map.height/2,scale=.24,xy=p=>{const d=vsub(p,position);return [cx+vdot(d,right)*scale,cy-vdot(d,up)*scale];};
  ctx.fillStyle='#141b24';ctx.fillRect(0,0,map.width,map.height);ctx.strokeStyle='#283544';ctx.lineWidth=1;for(let x=7;x<map.width;x+=16){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,map.height);ctx.stroke();}for(let y=5;y<map.height;y+=16){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(map.width,y);ctx.stroke();}
  const size=Math.max(2.5,(cut?.step??16)*scale*1.3);
  for(const p of points){const [x,y]=xy(p.point);if(x< -size||y< -size||x>map.width+size||y>map.height+size)continue;ctx.fillStyle=p.edge?'#50605e':'#78857a';ctx.fillRect(Math.floor(x-size/2),Math.floor(y-size/2),size,size);}
  ctx.lineWidth=1.5;ctx.strokeStyle='#e6b781';ctx.setLineDash([3,3]);ctx.beginPath();const route=[...trail.points,position];for(let i=0;i<route.length;i++){const [x,y]=xy(route[i]);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.stroke();ctx.setLineDash([]);
  if(trail.known&&trail.surface){const [x,y]=xy(trail.surface);if(x>=5&&x<=map.width-5&&y>=5&&y<=map.height-5){ctx.fillStyle='#eac098';ctx.fillRect(x-3,y-3,6,6);ctx.strokeStyle='#362721';ctx.strokeRect(x-3,y-3,6,6);}}
  // White actor marker rotates with its actual world facing.
  const facing=actor.facingWorld??actor.frame.forward,fx=vdot(facing,right),fy=-vdot(facing,up),a=Math.atan2(fy,fx);ctx.fillStyle='#e7eae1';ctx.beginPath();ctx.moveTo(cx+Math.cos(a)*7,cy+Math.sin(a)*7);ctx.lineTo(cx+Math.cos(a+2.35)*5,cy+Math.sin(a+2.35)*5);ctx.lineTo(cx+Math.cos(a-2.35)*5,cy+Math.sin(a-2.35)*5);ctx.closePath();ctx.fill();
  description.textContent=trail.known&&trail.surface?'Обратный путь · '+Math.round(routeLength(trail,position))+' м':'Обратный путь ещё не записан';
  state.caveMapMetrics={points:points.length,trail:trail.points.length,known:trail.known,length:routeLength(trail,position),depth};
 };
 scene.events.once('shutdown',()=>{saveTrail();window.removeEventListener('pagehide',saveTrail);floorGuide.destroy();panel.remove();});
}
