import {sampleVolumeDensity,vnorm,vscale,vadd,vsub,vlength} from '../shared/simulation/planet-volume.js';
import {surveyRiftBasins,riftCoordinates} from '../shared/simulation/volume-rift-facility.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {floodSurfacePatches} from '../shared/simulation/volume-hydrology.js';
// Each rendered triangle occupies the same surveyed radial water column as
// the authoritative pool; no screen-aligned rectangle or terrain-independent fill.
export function riftWaterMesh(f,columns,level,visible=()=>true){
 const out=[];
 for(const patch of floodSurfacePatches(columns,level,f.point)){
  const [a,b,c,d]=patch.corners,center=a.map((v,i)=>(v+b[i]+c[i]+d[i])*.25);if(!visible(center))continue;const deep=Math.min(1,patch.depth/25),color=[.086-.036*deep,.26-.075*deep,.30-.065*deep];
  for(const p of [a,b,c,a,c,d])out.push(...p,...color);
 }
 return {vertices:new Float32Array(out),opacity:.70};
}

export function riftPanelMesh(point,enabled=false){
 const frame=planetTangentBasis(point),out=[];
 const pointAt=(x,y,z)=>vadd(point,vadd(vscale(frame.right,x),vadd(vscale(frame.forward,y),vscale(frame.up,z))));
 function box(x0,y0,z0,x1,y1,z1,c){
  const v=[[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]].map(p=>pointAt(...p));
  const faces=[[0,1,2,3],[4,7,6,5],[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0]];
  for(let k=0;k<faces.length;k++){const [a,b,d,e]=faces[k],t=k===1?1.18:k===4?.66:.84;for(const i of [a,b,d,a,d,e])out.push(...v[i],...c.map(n=>n*t));}
 }
 box(-7,-3,-8,7,3,7,[.16,.19,.22]);box(-8,-4,-8,8,4,-5,[.25,.25,.23]);box(-5,-4,1,5,-3.3,5,[.085,.11,.13]);box(-3,-4.5,2,3,-4,4,enabled?[.30,.72,.56]:[.67,.43,.22]);
 return {vertices:new Float32Array(out),opacity:1};
}

export function riftPipeMesh(f,density){
 const out=[],c=[.23,.25,.24],band=[.34,.26,.17],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 for(let i=1;i<f.pipePath.length;i++){const a=f.pipePath[i-1],b=f.pipePath[i],delta=vsub(b,a),length=vlength(delta),axis=vnorm(delta),r=vnorm(cross(axis,vnorm(a))),u=vnorm(cross(r,axis)),segments=Math.ceil(length/10);
  for(let k=0;k<segments;k++){const start=vadd(a,vscale(delta,k/segments)),end=vadd(a,vscale(delta,(k+1)/segments)),mid=vscale(vadd(start,end),.5);if(density(mid)>-2)continue;
   const radius=k%5===0?2.75:1.9,color=k%5===0?band:c;
   const ring=(p,j)=>vadd(p,vadd(vscale(r,Math.cos(j*Math.PI/3)*radius),vscale(u,Math.sin(j*Math.PI/3)*radius)));
   for(let j=0;j<6;j++){const v=[ring(start,j),ring(start,j+1),ring(end,j+1),ring(end,j)],shade=.68+.32*(j===0||j===1);for(const n of [0,1,2,0,2,3])out.push(...v[n],...color.map(x=>x*shade));}
  }
 }
 return {vertices:new Float32Array(out),opacity:1};
}
export function attachVolumeRiftVisual(scene,state){
 const f=state.world.riftFacility;if(!f)return;
 const survey=surveyRiftBasins(f,p=>sampleVolumeDensity(state.world,p)),grids=new Map();
 for(const [id,cols] of survey.columns){const b=f.basinSurveys[id];grids.set(id,{...b,cells:new Map(cols.map(c=>[`${Math.floor((c.x-b.x0)/8)}:${Math.floor((c.y-b.y0)/8)}`,c]))});}
 const localWaterDepth=(position,snapshot)=>{if(!snapshot)return 0;const q=riftCoordinates(f.radius,position);if(!q)return 0;
  for(const [id,b] of grids){if(q.x<b.x0||q.x>=b.x1||q.y<b.y0||q.y>=b.y1)continue;const c=b.cells.get(`${Math.floor((q.x-b.x0)/8)}:${Math.floor((q.y-b.y0)/8)}`),level=snapshot.levels?.[id];
   if(c&&q.h>=c.floor-6&&q.h<=c.roof+3&&level>c.floor&&q.h<level)return level-q.h;
  }return 0;
 };
 state.riftWaterInput=(input,position,snapshot=scene.snapshot?.volumeRift)=>{
  if(!snapshot)return input;const d=localWaterDepth(position,snapshot);return {...input,...(d>0?{jump:false,speedScale:Math.max(.15,1-d/22)}:{}),waterDepthAt:p=>localWaterDepth(p,snapshot)};
 };
 const panel=document.createElement('section');panel.id='volume-rift-panel';panel.className='volume-haul-panel';panel.hidden=true;
 panel.innerHTML='<header>ВОДОСБОР РАЗЛОМА <span data-rift-power></span></header><div data-rift-routes></div><div class="haul-actions"><button type="button" data-rift-toggle>Запустить насос</button></div>';
 document.getElementById('game')?.append(panel);if(!panel.isConnected)document.body.append(panel);
 const guide=document.createElement('span');guide.className='panel';guide.style.cssText='position:absolute;top:104px;right:12px;padding:8px;pointer-events:none;z-index:6;color:#adc9c6;font-size:11px';guide.hidden=true;document.getElementById('game')?.append(guide);
 const button=panel.querySelector('button');button.onclick=()=>{const r=scene.snapshot?.volumeRift;if(r)state.dispatch?.('volume-rift-pump',{enabled:!r.enabled});button.blur();};
 const cache=new Map(),hardware=[riftPanelMesh(f.pumpPanel,false),riftPanelMesh(f.pumpPanel,true)],pipes=riftPipeMesh(f,p=>sampleVolumeDensity(state.world,p));
 state.collectRiftHardware=()=>vlength(vsub(state.actor.position,f.pumpPanel))<600?[hardware[scene.snapshot?.volumeRift?.enabled?1:0],pipes]:[];
 state.collectRiftWater=()=>{
  const r=scene.snapshot?.volumeRift,p=state.actor.position,near=vlength(vsub(p,f.pumpPanel))<=48;panel.hidden=!r||!near||scene.inBag||state.menuOpen;
  const entry=f.archiveEntry,distance=vlength(vsub(p,entry));guide.hidden=!r||scene.inBag||state.menuOpen||(state.camera?.cutaway??0)>.30;
  if(!guide.hidden){const delta=vsub(entry,p),heading=state.camera&&Math.atan2(delta.reduce((n,v,i)=>n+v*state.camera.right[i],0),delta.reduce((n,v,i)=>n+v*state.camera.up[i],0)),arrows=['↑','↗','→','↘','↓','↙','←','↖'];guide.textContent='ВОДОСБОР '+arrows[((Math.round((heading||0)/(Math.PI/4))%8)+8)%8]+' '+Math.round(distance)+' м';}
  if(!panel.hidden){panel.querySelector('[data-rift-power]').textContent=Math.round(r.energyKJ/2400*100)+'% · '+(r.status==='flowing'?'● ПЕРЕКАЧКА':r.enabled?'○ ОЖИДАНИЕ':'○ ВЫКЛ');panel.querySelector('[data-rift-routes]').textContent=r.routes.map(x=>(x.basin==='archive'?'Архив':'Галерея')+': '+x.depth.toFixed(1)+' м'+(x.unsafe?' · опасно':' · доступно')).join(' / ');button.textContent=r.enabled?'Остановить насос':'Запустить насос';}
  if(!r||(state.camera?.cutaway??0)<.30)return [];
  const meshes=[],aperture=state.renderer.aperture,yawKey=state.camera.view.map(n=>Math.round(n*16)).join(':');if(!aperture||state.camera.cutaway<.56)return [];
  for(const [id,cols] of survey.columns){const level=Math.round(r.levels[id]*4)/4;if(!Number.isFinite(level))continue;const old=cache.get(id);if(!old||old.level!==level||old.aperture!==aperture||old.yawKey!==yawKey)cache.set(id,{level,aperture,yawKey,mesh:riftWaterMesh(f,cols,level,point=>state.renderer.isSectionVisible(point,state.camera))});const m=cache.get(id).mesh;if(m.vertices.length)meshes.push(m);}
  return meshes;
 };
 scene.events.once('shutdown',()=>{panel.remove();guide.remove();});
}
